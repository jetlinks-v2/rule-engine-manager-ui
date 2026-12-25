import { onActivated, onMounted, onScopeDispose, reactive, watch, type Ref } from 'vue'
import { useObjectPresentationRegistry } from '@jetlinks-web-core/object-capability/useObjectPresentationRegistry'
import { accessChanged } from './goalAccess'
import { goalsApi } from '../../api/business-goals'
import type { EvidencePage, Obligation, Goal, ObjectId, PageRequest, Progress, Rate, SubjectPage, Verdict } from './model'

type Step = 'first' | 'next' | 'previous'

function empty() {
  return {
    previous: undefined as Rate | null | undefined,
    priorResult: undefined as Progress | null | undefined,
    explanation: undefined as string | undefined,
    rechecked: undefined as Obligation | null | undefined,
    dueBefore: undefined as number | undefined,
    page: undefined as SubjectPage | undefined,
    evidence: undefined as EvidencePage | undefined,
    active: undefined as ObjectId | undefined,
    filter: undefined as Verdict | undefined,
    names: new Map<string, string>(),
    namesError: false, busy: false,
    prior: [] as (string | undefined)[],
    records: [] as (string | undefined)[],
  }
}

export function useGoalResults(current: Ref<Progress | undefined>, selected: Ref<Goal | undefined>, stale: (denied: boolean) => void,
                               reload?: (id: string) => Promise<void>) {
  const state = reactive(empty())
  let pending: AbortController | undefined
  let away = false
  function clear() {
    pending?.abort()
    away = false
    Object.assign(state, empty())
  }
  // 试查只解析服务端挑选的可见样例。名称沿用对象查询，切换草稿后丢弃迟到响应。
  watch(current, value => {
    clear()
    const examples = value?.outlook?.examples
    if (!examples?.length || value?.resultVersion || value?.problem) return
    const controller = pending = new AbortController()
    void names(examples.map(example => example.subject), controller.signal).catch(error => {
      if (controller.signal.aborted) return
      clear()
      stale(accessChanged(error))
    })
  }, { flush: 'sync' })
  onScopeDispose(clear)

  async function names(objects: ObjectId[], signal: AbortSignal) {
    if (!objects.length) return
    try {
      const labels = await goalsApi.names(objects.map(subject => ({ subject })))
      if (!signal.aborted) labels.forEach((name, key) => state.names.set(key, name))
    } catch (failure) {
      if (accessChanged(failure)) throw failure
      if (!signal.aborted) state.namesError = true
    }
  }

  async function fetchPage(step: Step, filter?: Verdict, subject?: ObjectId, dueBefore?: number) {
    const goal = selected.value
    const value = current.value
    if (!goal || !value?.resultVersion || goal.progress !== value) return
    if (dueBefore != null) {
      if (!value.outlook?.pendingReady || !value.outlook.notDue || !Number.isFinite(dueBefore) || dueBefore <= value.checkedAt) return
      if (step !== 'first' && state.dueBefore !== dueBefore) return
    } else if (value.subjects == null && !subject) return
    const prior = subject ? state.records : state.prior
    const next = subject ? state.evidence?.next : state.page?.next
    if ((step === 'next' && !next) || (step === 'previous' && prior.length <= 1)) return
    const history = step === 'first' ? [undefined] : step === 'next' ? [...prior, next] : prior.slice(0, -1)
    pending?.abort()
    const controller = pending = new AbortController()
    const { signal } = controller
    const query: PageRequest = { resultVersion: value.resultVersion, size: 20, cursor: history.at(-1),
      periodStart: value.periodStart, periodEnd: value.periodEnd, filter, subject }
    if (!subject) Object.assign(state, empty(), { filter, dueBefore })
    state.busy = true
    state.evidence = undefined
    state.active = subject
    try {
      let objects: ObjectId[]
      if (subject) {
        const data = await goalsApi.evidence(goal.id, query, signal)
        if (signal.aborted) return
        state.records = history
        state.evidence = data
        objects = [...(!state.page && data.obligation ? [subject] : []), data.witness, ...data.handling || [], ...data.items.map(item => item.witness)].filter((v): v is ObjectId => !!v)
      } else if (dueBefore != null) {
        const data = await goalsApi.pending(goal.id, { resultVersion: value.resultVersion, dueBefore,
          size: query.size, cursor: query.cursor }, signal)
        if (signal.aborted) return
        state.prior = history
        state.page = { next: data.next, items: data.items.map(item => ({ ...item, status: 'pending', checkedAt: value.checkedAt })) }
        objects = data.items.map(item => item.subject)
      } else {
        const data = await goalsApi.subjects(goal.id, query, signal)
        if (signal.aborted) return
        state.prior = history
        state.page = data
        objects = data.items.map(item => item.subject)
      }
      await names(objects, signal)
    } catch (failure) {
      if (!signal.aborted) {
        clear()
        stale(accessChanged(failure))
      }
    } finally {
      if (!signal.aborted) state.busy = false
    }
  }

  async function inspect(kind: 'previous' | 'explanation') {
    const value = current.value
    const goal = selected.value
    if (!goal || !value?.resultVersion || goal.progress !== value) return
    pending?.abort()
    const controller = pending = new AbortController()
    state.busy = true
    try {
      const query = { resultVersion: value.resultVersion, size: 1, periodStart: value.periodStart, periodEnd: value.periodEnd }
      if (kind === 'previous') {
        const { window, result } = await goalsApi.previous(goal.id, query, controller.signal)
        if (!controller.signal.aborted) {
          state.previous = window || null
          state.priorResult = result || null
        }
      } else {
        const { text } = await goalsApi.explanation(goal.id, query, controller.signal)
        if (!controller.signal.aborted) state.explanation = text || ''
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        clear()
        stale(accessChanged(failure))
      }
    } finally {
      if (!controller.signal.aborted) state.busy = false
    }
  }

  function showSubjects(filter?: Verdict, step: Step = 'first') {
    return fetchPage(step, filter, undefined, step === 'first' ? undefined : state.dueBefore)
  }
  function showPending(dueBefore: number) {
    return fetchPage('first', undefined, undefined, dueBefore)
  }
  function showEvidence(subject: ObjectId, step: Step = 'first') {
    if (step === 'first' && state.active?.type === subject.type && state.active.id === subject.id) {
      pending?.abort()
      state.busy = false
      state.active = state.evidence = undefined
      return
    }
    return fetchPage(step, undefined, subject)
  }
  const { canOpen, openReference } = useGoalObjectLinks(() => state.names)
  async function open(object: ObjectId) {
    if (!canOpen(object)) return
    const goal = selected.value
    const version = current.value
    if (!goal || !version?.resultVersion || goal.progress !== version) return
    try {
      const latest = await goalsApi.get(goal.id)
      if (selected.value !== goal || current.value !== version) return
      if (latest.progress?.resultVersion !== version.resultVersion ||
        (state.dueBefore != null && !latest.progress.outlook?.pendingReady)) {
        clear()
        stale(false)
        return
      }
      const active = state.active
      const evidence = state.evidence
      if (active && evidence && (evidence.handling || []).some(id => id.type === object.type && id.id === object.id)) {
        const fresh = await goalsApi.evidence(goal.id, { resultVersion: version.resultVersion, subject: active,
          periodStart: version.periodStart, periodEnd: version.periodEnd, size: 20, cursor: state.records.at(-1) },
          new AbortController().signal)
        if (state.evidence !== evidence || state.active !== active) return
        if (!fresh.handling?.some(id => id.type === object.type && id.id === object.id)) {
          clear()
          stale(false)
          return
        }
      }
      await openReference(object, () => {
        if (selected.value !== goal || current.value !== version || state.evidence !== evidence) return false
        away = true
        return true
      })
    } catch (error) {
      if (selected.value === goal && current.value === version) {
        clear()
        stale(accessChanged(error))
      }
    }
  }
  // 返回时先刷新页面授权。只保留定位，不展示上次打开时的事实或链接。
  async function recheck(manual = false) {
    const goal = selected.value
    if ((!away && !manual) || !reload || !goal || goal.progress !== current.value || state.busy) return
    away = false
    const previous = state.evidence?.obligation?.key
    const subject = state.active
    await reload(goal.id)
    const next = selected.value
    if (!previous || !subject || !next || next.id !== goal.id || next.progress !== current.value) return
    if (next.revision !== goal.revision || next.progress?.periodStart !== goal.progress?.periodStart ||
      next.progress?.periodEnd !== goal.progress?.periodEnd || !next.progress?.resultVersion) {
      state.rechecked = null
      return
    }
    await fetchPage('first', undefined, subject)
    if (selected.value !== next || state.page || state.active?.type !== subject.type || state.active.id !== subject.id) return
    const fact = state.evidence?.obligation
    state.rechecked = fact?.key === previous ? fact : null
    if (!state.rechecked) state.evidence = state.active = undefined
  }
  return { state, showSubjects, showPending, showEvidence, inspect, open, canOpen, recheck }
}

export type GoalDrilldown = ReturnType<typeof useGoalResults>

export function onGoalReturn(returned: () => void) {
  onActivated(returned)
  onMounted(() => window.addEventListener('focus', returned))
  onScopeDispose(() => window.removeEventListener('focus', returned))
}

// 宿主先重新核验本次结果的可见性，再使用授权名称和原对象入口。
export function useGoalObjectLinks(labels: () => Map<string, string>) {
  const registry = useObjectPresentationRegistry()
  function canOpen(object: ObjectId) {
    return labels().has(object.type + ':' + object.id) && !!registry.value.get(object.type)?.open
  }
  async function openReference(object: ObjectId, valid: () => boolean) {
    const names = await goalsApi.names([{ subject: object }])
    const name = names.get(object.type + ':' + object.id)
    if (!name || !canOpen(object) || !valid()) return false
    await registry.value.get(object.type)!.open!({ ...object, name })
    return true
  }
  return { canOpen, openReference }
}
