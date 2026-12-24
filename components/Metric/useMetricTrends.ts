import { computed, onActivated, onDeactivated, onScopeDispose, ref, shallowRef, watch, type InjectionKey, type Ref } from 'vue'
import { isEqual } from 'lodash-es'
import { Observable } from 'rxjs'
import { bufferOnFrame } from '@jetlinks-web-core/utils/streamFrame'
import { metricApi } from './api'
import { errorText, metricDataTarget, metricResultKey, newerMetricValue } from './service'
import { cardTrendInput, cardTrendOutput } from './extensions/cardTrend'
import { primaryMetricOutput } from './extensions/presentationSettings'
import { metricRecordingOutputIds } from './outputStorage'
import { tracksStateIntervals } from './stateIntervals'
import { historyIntervals } from './history/projection'
import type { MetricReadApi, MetricConfig, MetricHistoryRequest, MetricReference, MetricResultFrame, MetricValue, MetricContext, MetricTemplate } from './types'

// 只恢复单项已建立的实时流。平台连接断线由 WebSocket 客户端自行重放。
const recoveryDelays = [1000, 2000, 4000, 8000, 16000, 30000]

export interface MetricTrendTarget { id: string; configId?: string; key: string; outputs: string[]; recordingOutputs?:string[]; intervalOutputs?: string[]; targetType?: string; targetId?: string }
export function metricTrendTarget(config: MetricConfig, template: MetricTemplate, context: MetricContext): MetricTrendTarget {
  // 只收窄概览历史。副读数仍从同一订阅的完整最新值取得，属性趋势另有历史来源。
  const primary = primaryMetricOutput(template, config)
  const outputs = primary && !cardTrendInput(template, primary) ? [cardTrendOutput(template, primary).metricId] : []
  const recordingOutputs = metricRecordingOutputIds(template.outputs, config.outputStorage || {})
  const intervalOutputs = template.outputs.map(output => output.metricId).filter(id => tracksStateIntervals(template, id))
  const target = metricDataTarget(config, context)
  return { id: config.id!, key: metricResultKey(config, '') + JSON.stringify([recordingOutputs, intervalOutputs, target]),
    outputs, recordingOutputs, intervalOutputs, ...target }
}

export interface MetricHistoryState {
  values: MetricValue[]
  bounds: [number, number]
  loading: boolean
  error: string
  latestLoading?: boolean
  retrying?: boolean
  paging?: boolean
}
export interface MetricHistoryScope {
  configurations: Ref<MetricConfig[]>
  entries: Ref<Record<string, MetricHistoryState>>
  range: Ref<number>
  customRange: Ref<[number, number] | undefined>
  refresh: (id?: string) => void
  refreshLatest: () => Promise<void>
}
export const metricHistoryKey: InjectionKey<MetricHistoryScope> = Symbol('metric-history')

/** 概览按需分页取样，详情只流式读取所选输出在指定时段的历史。 */
export function metricHistoryRequest(outputs: string[], bounds: [number, number], intervalsOnly = false, paging = true): MetricHistoryRequest {
  return { outputs, ...(intervalsOnly ? { intervalsOnly: true } : {}), query: { paging, pageSize: 200, pageIndex: 0,
    sorts: [{ name: 'timestamp', order: 'desc' }], terms: intervalsOnly
      ? [{ column: 'intervalStart', termType: 'lt', value: bounds[1] }, { column: 'intervalEnd', termType: 'gt', value: bounds[0] }]
      : [{ column: 'timestamp', termType: 'btw', value: bounds }] } }
}

/** 一个对象共享历史快照。只读取可见卡片与打开的详情，旧请求不写入新的对象、范围或数据版本。 */
export function useMetricTrends(targets: Ref<MetricTrendTarget[]>, selected: Ref<MetricReference | undefined>, api: MetricReadApi = metricApi, timeRange?: Pick<MetricHistoryScope,'range'|'customRange'>, stream?: { interval: Ref<number>; onFrame: (id: string, frame: MetricResultFrame) => void }) {
  const entries = shallowRef<Record<string, MetricHistoryState>>({})
  const range = timeRange?.range || ref(3600000)
  const customRange = timeRange?.customRange || ref<[number, number]>()
  const visible = ref(new Set<string>())
  const elements = new Map<string, Element>()
  const owners = new WeakMap<Element, string>()
  const intersections = new Set<Element>()
  const queued = new Map<string, { target: MetricTrendTarget; state: MetricHistoryState; recovery?: number }>()
  let previousTargets = new Map<string, MetricTrendTarget>()
  const streams = new Map<string, { stop: () => void; release: () => void }>()
  let active = true
  let running = 0
  const initialEnd = Date.now()
  let bounds: [number, number] = customRange.value || [initialEnd - range.value, initialEnd]
  const admitted = computed(() => new Set([...visible.value, ...(selected.value ? [selected.value.configId] : [])]))
  const historyPaging = (id:string) => selected.value?.configId !== id
  const observer = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(changes => {
    for (const change of changes) {
      if (owners.has(change.target)) change.isIntersecting ? intersections.add(change.target) : intersections.delete(change.target)
    }
    updateVisible()
  }, { rootMargin: '80px' })

  function updateVisible() { visible.value = new Set([...intersections].flatMap(element => owners.get(element) || [])) }
  /** 多张输出卡片可共用一个历史目标，任一卡片可见即可读取。 */
  function observe(id: string, element: Element | null, slot = id) {
    const previous = elements.get(slot)
    if (previous === element) return
    if (previous) { observer?.unobserve(previous); owners.delete(previous); intersections.delete(previous) }
    elements.delete(slot)
    if (element) { elements.set(slot, element); owners.set(element, id); observer?.observe(element); if (!observer) intersections.add(element) }
    updateVisible()
  }
  function update(id: string, state: MetricHistoryState, patch: Partial<MetricHistoryState>) {
    if (!active || entries.value[id] !== state) return
    entries.value = { ...entries.value, [id]: { ...state, ...patch } }
  }
  /** 同一面板至多三个在途查询；切换范围时只替换队列，尚未结束的旧查询仍占并发额度。 */
  function drain() {
    if (!active) return
    for (const [id, job] of queued) {
      if (running >= 3) break
      if (!admitted.value.has(id)) continue
      queued.delete(id)
      if (entries.value[id] !== job.state) continue
      // 详情只读取当前输出的完整历史，避免把同一配置的其他输出一起下载。
      const output = selected.value?.configId === id ? selected.value.outputId : undefined
      const outputs = output ? [output] : job.target.outputs
      const target = { ...job.target, outputs, intervalOutputs: job.target.intervalOutputs?.filter(id => outputs.includes(id)) }
      running++
      if (api.watchResults) { readStream(target, job.state, job.recovery); continue }
      void readHistory(target, job.state)
        .then(values => update(id, job.state, { values, loading: false }))
        .catch(cause => update(id, job.state, { error: errorText(cause), values: [], loading: false }))
        .finally(() => { running--; drain() })
    }
  }
  function stopStream(id: string) { const current = streams.get(id); streams.delete(id); current?.stop(); current?.release() }
  function readStream(target: MetricTrendTarget, initial: MetricHistoryState, recovery?: number) {
    let pending: ReturnType<typeof setTimeout> | undefined
    let liveSince: number | undefined
    const id = target.id
    const capacity = initial.paging === false ? Infinity : 400
    let released = false
    let historyStarted = false
    let firstFrame = true, pendingReset = false
    const job = { stop: () => {}, release: () => { if (!released) { released = true; running--; queueMicrotask(drain) } } }
    streams.set(id, job)
    const scope = target.targetType && target.targetId ? { targetType: target.targetType, targetId: target.targetId } : {}
    const source = new Observable<MetricResultFrame>(subscriber => api.watchResults!(target.configId || id, { ...metricHistoryRequest(target.outputs, initial.bounds, false, initial.paging), ...scope,
      intervalOutputs: target.intervalOutputs, intervalQuery: metricHistoryRequest(target.intervalOutputs || [], initial.bounds, true, initial.paging).query,
      interval: stream?.interval.value ?? 1000 }, frame => subscriber.next(frame), cause => subscriber.error(cause)))
    const subscription = source.pipe(bufferOnFrame()).subscribe({ next(frames) {
      if (!active || streams.get(id) !== job) return
      let state = { ...entries.value[id], values: [...entries.value[id].values] }
      const patch = (value: Partial<MetricHistoryState>) => { state = { ...state, ...value } }
      for (const frame of frames) {
        if (!active || streams.get(id) !== job) return
        const initialReset = firstFrame && frame.kind === 'reset' && initial.latestLoading === false
        firstFrame = false
        if (initialReset) pendingReset = true
        if (frame.kind === 'reset') {
          historyStarted = false
          // Repeated range or frequency changes can restart again before latest arrives.
          patch({ values: initialReset && state.retrying ? state.values : [], loading: true, latestLoading: !initialReset, error: '' })
        }
        else if (frame.kind === 'inaccessible') { recovery = undefined; liveSince = undefined; patch({ values: [], loading: false, latestLoading: false, retrying: false }); job.release() }
        else if (frame.kind === 'history' && frame.value) {
          if (!historyStarted) state.values = []
          state.values.push(frame.value)
          if (state.values.length > capacity) state.values.splice(capacity)
          historyStarted = true
        }
        else if (frame.kind === 'ready') { patch({ loading: false, retrying: false, ...(!historyStarted ? { values: [] } : {}) }); job.release() }
        else if (frame.kind === 'latest' && frame.latest) {
          if (initial.paging !== false && !frame.latest.inaccessible) {
            liveSince ??= Date.now()
            recovery ??= 0
          } else {
            liveSince = recovery = undefined
          }
          const end = customRange.value ? state.bounds[1] : Date.now()
          const nextBounds: [number, number] = customRange.value ? state.bounds : [end - range.value, end]
          const retained = (historyStarted ? state.values : []).filter(value => {
            if (initial.paging !== false || customRange.value) return true
            if (target.intervalOutputs?.includes(value.metricId)) return historyIntervals([value], undefined, nextBounds).length > 0
            const time = value.evaluationTime || value.eventTime || 0
            return time >= nextBounds[0] && time <= nextBounds[1]
          })
          const values = new Map(retained.map(value => [value.resultId || JSON.stringify([value.metricId, value.evaluationTime, value.eventTime]), value]))
          for (const value of Object.values(frame.latest.outputs)) {
            if (!target.outputs.includes(value.metricId)) continue
            // 停录仍接收最新读数；不能把实时结果继续积累成页面内的历史记录。
            if (target.recordingOutputs && !target.recordingOutputs.includes(value.metricId)) continue
            const time = value.evaluationTime || value.eventTime || 0
            if (time < nextBounds[0] || time > nextBounds[1]) continue
            const key = value.resultId || JSON.stringify([value.metricId, value.evaluationTime, value.eventTime])
            values.set(key, newerMetricValue(values.get(key), value))
          }
          patch({ values: [...values.values()].sort((a,b) => (b.evaluationTime || b.eventTime || 0) - (a.evaluationTime || a.eventTime || 0)).slice(0,capacity), bounds: nextBounds, latestLoading: false })
          historyStarted = true
        }
        // 新订阅的首个 reset 与 latest 一起替换读数；后续授权重置仍立即清空。
        if (!initialReset) {
          if (pendingReset && (frame.kind === 'latest' || frame.kind === 'changed')) {
            stream?.onFrame(id, { kind:'reset' }); pendingReset = false
          }
          if (frame.kind === 'inaccessible' || frame.kind === 'reset') pendingReset = false
          stream?.onFrame(id, frame)
        }
      }
      if (active && streams.get(id) === job) entries.value = { ...entries.value, [id]: state }
    }, error(cause) {
      if (streams.get(id) !== job) return
      // 反复收到首帧后立即断流仍是同一轮故障。以最长退避间隔作为稳定期，不单独启动定时器。
      const attempt = liveSince !== undefined && Date.now() - liveSince >= recoveryDelays[recoveryDelays.length - 1] ? 0 : recovery
      const retrying = attempt !== undefined && attempt < recoveryDelays.length
      entries.value = { ...entries.value, [id]: { ...entries.value[id], error: errorText(cause), loading: false, latestLoading: false, retrying } }
      if (!retrying) {
        // 同一项仍在退避时保留已授权读数，后续授权重置与不可访问帧已在上面即时处理。
        if (pendingReset) stream?.onFrame(id, { kind:'reset' })
        stopStream(id); return
      }
      // 等待不占历史查询额度。沿用原刷新队列、可见性和对象切换时的取消逻辑。
      job.release()
      pending = setTimeout(() => refresh(id, false, true, attempt + 1), recoveryDelays[attempt])
    } })
    if (streams.get(id) === job) job.stop = () => { clearTimeout(pending); subscription.unsubscribe() }
    else subscription.unsubscribe()
  }
  async function readHistory(target: MetricTrendTarget, state: MetricHistoryState) {
    const intervalOutputs = target.intervalOutputs || []
    const normal = target.outputs.filter(output => !intervalOutputs.includes(output))
    const configId = target.configId || target.id
    const scope = target.targetType && target.targetId ? { targetType: target.targetType, targetId: target.targetId } : {}
    const values = normal.length ? await api.history(configId, { ...metricHistoryRequest(normal, state.bounds, false, state.paging), ...scope }) : []
    // Serial subqueries retain the panel's three-request limit and discard obsolete follow-ups.
    if (!active || entries.value[target.id] !== state || !intervalOutputs.length) return values
    return [...values, ...await api.history(configId, { ...metricHistoryRequest(intervalOutputs, state.bounds, true, state.paging), ...scope })]
  }
  function reconcile() {
    const current = new Map(targets.value.map(target => [target.id, target]))
    const retained: Record<string, MetricHistoryState> = {}
    for (const [id, state] of Object.entries(entries.value)) {
      const target = current.get(id), previous = previousTargets.get(id)
      // 完整详情由选中的输出决定。仅概览需要随主图变化重新取样。
      if (target && previous && target.key === previous.key && (state.paging === false || isEqual(target.outputs, previous.outputs))) {
        retained[id] = state
      } else { stopStream(id); queued.delete(id) }
    }
    previousTargets = current
    entries.value = retained
    for (const id of streams.keys()) if (!admitted.value.has(id)) { stopStream(id); delete entries.value[id] }
    if (!active) return
    for (const id of admitted.value) {
      const target = current.get(id)
      if (!target || entries.value[id]) continue
      const state: MetricHistoryState = { values: [], bounds: [...bounds], loading: true, latestLoading: Boolean(api.watchResults), error: '', paging:historyPaging(id) }
      entries.value = { ...entries.value, [id]: state }
      queued.set(id, { target, state })
    }
    drain()
  }
  function refresh(id?: string, restart = false, retrying = false, recovery?: number) {
    const end = Date.now()
    bounds = customRange.value || [end - range.value, end]
    const next = { ...entries.value }
    for (const target of targets.value) {
      const key = target.id, previous = next[key]
      if (restart && !admitted.value.has(key)) { delete next[key]; continue }
      if ((!id || id === key) && admitted.value.has(key) && previous && (restart || !previous.loading)) {
        stopStream(key)
        const state = { ...previous, bounds: [...bounds] as [number, number], loading: true, retrying, error: '', paging:historyPaging(key) }
        next[key] = state
        queued.set(key, { target, state, recovery })
      }
    }
    entries.value = next
    reconcile()
  }
  watch(targets, reconcile, { immediate: true })
  watch(admitted, reconcile)
  watch([() => selected.value?.configId, () => selected.value?.outputId], ([id,output],[previous,previousOutput]) => {
    for (const key of new Set([id,previous])) if (key && entries.value[key] && (entries.value[key].paging !== historyPaging(key) || key === id && output !== previousOutput)) refresh(key,true)
  })
  // 最新值变化由结果流更新；不能把一次快照赋值转换为整轮历史查询。
  if (stream) watch(stream.interval, () => refresh(undefined, true))
  // 同一对象切换查询时保留已显示的样本；新状态身份隔离旧请求，避免清空图表造成页面跳变。
  watch([range, customRange], () => { queued.clear(); refresh(undefined,true) })
  function pause() { active = false; queued.clear(); for (const id of streams.keys()) stopStream(id); entries.value = {} }
  function visibility() { if (document.hidden) pause(); else if (!active) { active = true; reconcile() } }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visibility)
  onDeactivated(pause)
  onActivated(() => { if (!active) { active = true; refresh() } })
  onScopeDispose(() => { pause(); observer?.disconnect(); elements.clear(); intersections.clear(); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visibility) })
  return { entries, range, customRange, observe, refresh, retry: (id: string) => refresh(id, false, true) }
}
