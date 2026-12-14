import { onActivated, onDeactivated, onScopeDispose, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Subscription } from 'rxjs'
import { observeRuleNodes } from '../../../api/nodeObservation'
import { nodeObservationLabels } from './nodeObservationMessages'
import { hasCommandService } from '@jetlinks-web-core/api/commandSupports'
import { useValueUnits } from '@jetlinks-web-core/hooks/useValueUnit'
import { createMetricUuid } from '../../../components/Metric/metricId'
import type { NodeMetricSnapshot, NodeRuntimeFrame } from '../../../api/nodeObservation'

const CHANNEL = 'jetlinks-rule-node-observation'

/** Only owns this editor's observation subscription; AI tools and the shared socket keep their own lifetimes. */
export function useRuleNodeObservation(options: { ruleId: Ref<string>; open: Ref<boolean>; iframe: Ref<HTMLIFrameElement | undefined> }) {
  const { locale } = useI18n()
  const units = useValueUnits()
  let unitLookupStarted = false
  let subscription: Subscription | undefined
  let connectionId = ''
  let scope = ''
  let active = true
  const visible = () => active && options.open.value && document.visibilityState !== 'hidden'
  const origin = () => {
    const source = options.iframe.value?.src
    return source ? new URL(source, window.location.href).origin : ''
  }
  const post = (type: string, payload?: unknown) => {
    const target = origin()
    if (target && connectionId) options.iframe.value?.contentWindow?.postMessage(
      { channel: CHANNEL, type, connectionId, ruleId: options.ruleId.value, payload }, target)
  }
  const stop = () => {
    subscription?.unsubscribe()
    subscription = undefined
    scope = ''
  }
  const postFrame = (frame: NodeRuntimeFrame) => {
    const unitSymbols: Record<string, string> = Object.create(null)
    const collectMetadata = (metadata?: NodeMetricSnapshot['metadata']) => {
      for (const property of metadata?.properties ?? []) {
        const unit = property.valueType?.unit
        if (typeof unit === 'string' && unit) unitSymbols[unit] = units.format(unit)
      }
    }
    const collect = (snapshot?: NodeMetricSnapshot) => {
      collectMetadata(snapshot?.metadata)
      for (const child of Object.values(snapshot?.observations ?? {})) collect(child)
    }
    collectMetadata(frame.metricMetadata)
    for (const node of frame.nodes) {
      collect(node.metrics)
      for (const replica of node.replicas) { collect(replica.metrics); collect(replica.observations) }
    }
    // 每个编辑器只在首次出现单位 ID 时确认协议服务，监控帧无需等待字典。
    if (!unitLookupStarted && Object.keys(unitSymbols).length) {
      unitLookupStarted = true
      void hasCommandService('deviceService:protocol')
        .then(supported => { if (supported) return units.load() })
        .catch(() => { /* 能力目录不可用时保留元数据中的原始单位。 */ })
    }
    post('frame', { ...frame, unitSymbols })
  }
  const connect = () => {
    stop()
    connectionId = createMetricUuid()
    if (visible()) post('connect', { labels: nodeObservationLabels(locale.value), locale: locale.value })
    else post('state', 'inactive')
  }
  const receive = (event: MessageEvent) => {
    const data = event.data
    if (!data || data.channel !== CHANNEL || event.source !== options.iframe.value?.contentWindow
      || event.origin !== origin() || !visible() || data.ruleId !== options.ruleId.value) return
    if (data.type === 'ready') { connect(); return }
    if (data.connectionId !== connectionId || data.type !== 'scope') return
    const ids: unknown = data.payload?.nodeIds
    if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !id || id.length > 64)) return
    const next = [...new Set(ids as string[])].sort()
    const key = JSON.stringify(next)
    if (!data.payload.paused && scope === key && subscription && !subscription.closed) return
    stop()
    if (data.payload.paused || !next.length) { post('state', data.payload.paused ? 'inactive' : 'stopped'); return }
    scope = key
    post('state', 'loading')
    const connection = connectionId
    subscription = observeRuleNodes(options.ruleId.value, next, locale.value).subscribe({
      next: frame => {
        if (connection === connectionId) postFrame(frame)
      },
      error: () => {
        if (connection === connectionId) post('state', 'unavailable')
      },
      complete: () => {
        if (connection === connectionId) post('state', 'unavailable')
      },
    })
  }
  const visibility = () => {
    if (visible()) connect()
    else { stop(); post('state', 'inactive') }
  }
  window.addEventListener('message', receive)
  document.addEventListener('visibilitychange', visibility)
  watch([options.open, options.ruleId, options.iframe, locale], connect, { flush: 'post' })
  onActivated(() => { active = true; connect() })
  onDeactivated(() => { active = false; visibility() })
  onScopeDispose(() => {
    stop()
    window.removeEventListener('message', receive)
    document.removeEventListener('visibilitychange', visibility)
  })
  return { connect }
}
