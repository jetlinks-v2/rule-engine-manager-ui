import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { goalsApi } from '../../api/business-goals'
import { accessChanged } from './goalAccess'
import { useGoalObjectLinks } from './useGoalResults'
import type { Goal, ObjectId, Occurrence } from './model'
import { originalPart, type OriginalPeriod, type ReviewReturn, type TracePage, reviewRequest, type Review, type ReviewRequest, type ReviewSubjects, type Changes, type Impact, type PeriodPage, type PeriodPart } from './reviews'

export function useGoalReviews(goal: Ref<Goal>, editable: Ref<boolean>, denied: () => void, refresh: (location?: ReviewReturn) => void) {
  const calendar = shallowRef<PeriodPage>()
  const selectedPart = shallowRef<PeriodPart>()
  const impact = shallowRef<Impact>()
  const changes = shallowRef<Changes>()
  const range = shallowRef<[number, number]>()
  const open = ref(false)
  const items = shallowRef<Review[]>([])
  const next = ref<string>()
  const selected = shallowRef<Review>()
  const previous = shallowRef<Review>()
  const subjects = shallowRef<ReviewSubjects>()
  const pages = shallowRef<(string | undefined)[]>([])
  const names = shallowRef(new Map<string, string>())
  const namesError = ref(false)
  const periods = shallowRef<Awaited<ReturnType<typeof goalsApi.pendingPeriods>>>()
  const events = shallowRef<{ items: Occurrence[]; next?: string }>()
  const originalEvent = shallowRef<Occurrence>()
  const eventQuery = shallowRef<{ resultVersion?: string; reviewId?: string; cursor?: string }>()
  const trace = shallowRef<{ id: string; page: TracePage }>()
  const eventNames = shallowRef(new Map<string, string>())
  const eventLinks = useGoalObjectLinks(() => eventNames.value)
  function clearEvents() {
    originalEvent.value = undefined
    trace.value = undefined
    events.value = eventQuery.value = undefined
    eventNames.value = new Map()
  }
  const { canOpen, openReference } = useGoalObjectLinks(() => names.value)
  let away: ReviewReturn | undefined
  let returnPending = false
  watch(selected, () => {
    if (!returnPending) away = undefined
    clearEvents()
    impact.value = selectedPart.value = undefined
    changes.value = subjects.value = undefined
    names.value = new Map()
    namesError.value = false
    pages.value = []
  }, { flush: 'sync' })
  const error = ref('')
  const busy = ref(false)
  const saving = ref(false)
  const correcting = ref(false)
  const reason = ref('')
  let reload = false
  let active: AbortController | undefined


  function reset() {
    away = undefined
    returnPending = false
    periods.value = calendar.value = range.value = impact.value = selectedPart.value = undefined
    clearEvents()
    active?.abort()
    open.value = busy.value = saving.value = correcting.value = reload = false
    items.value = []
    selected.value = previous.value = next.value = undefined
    error.value = reason.value = ''
  }
  watch(editable, () => {
    changes.value = impact.value = selectedPart.value = calendar.value = undefined
    correcting.value = false
    reason.value = ''
    if (busy.value) reset()
  }, { flush: 'sync' })
  watch(goal, reset, { flush: 'sync' })
  onScopeDispose(reset)

  function close() {
    if (saving.value) return
    const changed = reload
    reset()
    if (changed) refresh()
  }

  async function run(task: (signal: AbortSignal) => Promise<void>, write = false) {
    if (saving.value) return
    active?.abort()
    const { signal } = active = new AbortController()
    busy.value = true
    saving.value = write
    error.value = ''
    try {
      await task(signal)
    } catch (failure) {
      if (signal.aborted) return
      periods.value = calendar.value = impact.value = selectedPart.value = undefined
      // 事件所绑定的报告或结果可能已变，关闭后由上层按原选区重新核对。
      reload ||= !!eventQuery.value
      clearEvents()
      if (accessChanged(failure)) {
        reset()
        denied()
      } else {
        items.value = []
        selected.value = previous.value = next.value = undefined
        error.value = write ? 'saveError' : 'refreshResults'
      }
    } finally {
      if (!signal.aborted) {
        busy.value = saving.value = false
        if (returnPending) returned()
      }
    }
  }

  async function detail(item: Review, signal: AbortSignal, locate = false) {
    correcting.value = false
    reason.value = ''
    selectedPart.value = undefined
    selected.value = previous.value = undefined
    const value = (item.basis || item.definition).requirement?.assessedBy && !item.attribution
      ? await goalsApi.report(goal.value.id, item.id, signal) : item
    if (signal.aborted || value.id !== item.id) return
    selected.value = value
    const { periodStart, periodEnd } = value.progress
    if (locate && periodStart != null && periodEnd != null &&
        (value.definition.confirmation === 'automatic' || editable.value && goal.value.enabled &&
         (value.definition.metric || value.coverage || value.revision !== (goal.value.lifecycle?.activeRevision ?? goal.value.revision) || goal.value.definition?.requirementRef))) {
      const page = await goalsApi.periods(goal.value.id, periodStart, periodEnd, undefined, signal)
      if (signal.aborted || selected.value?.id !== value.id) return
      selectedPart.value = page.items.flatMap(row => row.parts).find(part => part.reviewId === value.id || part.confirmation === value.id)
    }
  }

  function select(id: string) {
    const item = items.value.find(row => row.id === id)
    if (item) return run(signal => detail(item, signal, true))
  }

  async function load(signal: AbortSignal, cursor?: string, saved?: Review) {
    const bounds = saved && calendar.value ? range.value : undefined
    const first = calendar.value?.items[0]?.start
    if (saved) periods.value = calendar.value = impact.value = selectedPart.value = undefined
    const page = await goalsApi.reviews(goal.value.id, cursor, signal)
    if (signal.aborted) return
    next.value = page.next
    items.value = cursor ? [...items.value, ...page.items.filter(row => !items.value.some(old => old.id === row.id))] : page.items
    const target = goal.value.attention?.recheck ?? goal.value.attention?.evidence ?? goal.value.attention?.confirmation
    const focus = saved ?? (!cursor && target ? page.items.find(row => row.id === target)
      ?? await goalsApi.report(goal.value.id, target, signal) : page.items[0])
    if (signal.aborted) return
    if (focus && !items.value.some(row => row.id === focus.id)) items.value.unshift(focus)
    if (!cursor && focus) await detail(focus, signal, !bounds)
    if (!signal.aborted && saved && bounds && saved.progress.periodStart != null) {
      // 写入会使原游标失效。从本页首期重新授权，继续保留刚操作的版本。
      const from = Math.max(bounds[0], first ?? saved.progress.periodStart)
      if (from >= bounds[1]) return
      const fresh = await goalsApi.periods(goal.value.id, from, bounds[1], undefined, signal)
      if (signal.aborted) return
      range.value = [from, bounds[1]]
      calendar.value = fresh
      selectedPart.value = fresh.items.flatMap(row => row.parts).find(part => part.reviewId === saved.id)
    }
  }

  function show(more = false) {
    if (more && !next.value) return
    open.value = true
    if (!more) {
      items.value = []
      selected.value = previous.value = undefined
      next.value = undefined
    }
    return run(signal => load(signal, more ? next.value : undefined))
  }

  const latest = computed(() => {
    const row = selected.value
    return row && items.value.find(other => other.revision === row.revision &&
      other.progress.periodStart === row.progress.periodStart)?.id === row.id
  })
  const writable = computed(() => !!(editable.value && goal.value.enabled && (selectedPart.value ? selectedPart.value.writable && selectedPart.value.reviewId === selected.value?.id : !selected.value?.coverage && latest.value && selected.value?.revision === (goal.value.lifecycle?.activeRevision ?? goal.value.revision))))
  function request(action: ReviewRequest['action'], current = false) {
    if (!editable.value || !current && !writable.value) return
    if (action === 'confirm' && selected.value?.id === goal.value.attention?.recheck) return
    return reviewRequest(goal.value, action, current ? undefined : selected.value, reason.value, current ? undefined : selectedPart.value, impact.value)
  }
  async function submitted(body: ReviewRequest, signal: AbortSignal) {
    const saved = await goalsApi.review(goal.value.id, body)
    if (signal.aborted) return
    try { await load(signal, undefined, saved) }
    catch (failure) {
      if (signal.aborted || accessChanged(failure)) throw failure
      reset()
      open.value = reload = true
      error.value = 'savedRefreshFailed'
    }
  }

  function save(action: ReviewRequest['action'], current = false) {
    const body = request(action, current)
    if (!body || busy.value) return
    reload = true
    return run(signal => submitted(body, signal), true)
  }

  function byPeriod(bounds: [number, number], cursor?: string) {
    const [from, until] = bounds
    if (!(from < until) || saving.value) return
    range.value = bounds
    periods.value = calendar.value = impact.value = selectedPart.value = undefined
    selected.value = previous.value = undefined
    clearEvents()
    return run(async signal => {
      const page = await goalsApi.periods(goal.value.id, from, until, cursor, signal)
      if (!signal.aborted) calendar.value = page
    })
  }

  function openOriginal(original: OriginalPeriod) {
    reset()
    open.value = true
    range.value = [original.start, original.end]
    return run(async signal => {
      const page = await goalsApi.periods(goal.value.id, original.start, original.end, undefined, signal)
      if (signal.aborted) return
      const part = originalPart(page, original)
      if (!part) {
        reload = true
        error.value = 'originalChanged'
        return
      }
      calendar.value = { ...page, items: page.items.filter(row => row.parts.includes(part)).map(row => ({ ...row, parts: [part] })) }
      if (!part.reviewId) return
      const report = await goalsApi.report(goal.value.id, part.reviewId, signal)
      if (signal.aborted || report.id !== part.reviewId) return
      items.value = [report]
      await detail(report, signal)
      if (!signal.aborted) selectedPart.value = part
    })
  }

  function openReport(id: string) {
    open.value = true
    return run(async signal => {
      const report = await goalsApi.report(goal.value.id, id, signal)
      if (signal.aborted || report.id !== id) return
      items.value = [report]
      await detail(report, signal)
    })
  }

  function openPart(part: PeriodPart, id?: string) {
    if (!id || !calendar.value?.items.some(row => row.parts.includes(part)) ||
        (id !== part.reviewId && id !== part.confirmation)) return
    return run(async signal => {
      const review = await goalsApi.report(goal.value.id, id, signal)
      if (signal.aborted || review.id !== id) return
      if (!items.value.some(item => item.id === id)) items.value = [...items.value, review]
      await detail(review, signal)
      if (!signal.aborted) selectedPart.value = part
    })
  }

  function fill(part: PeriodPart) {
    const row = calendar.value?.items.find(item => item.parts.includes(part))
    if (!row || !part.canCheck || !part.periodKey || part.reviewId || !editable.value || !goal.value.enabled || busy.value) return
    const body: ReviewRequest = { action: 'check', periodAt: row.start, periodKey: part.periodKey,
      expectedRevision: goal.value.scheduledRevision ?? goal.value.revision }
    reload = true
    return run(signal => submitted(body, signal), true)
  }

  const canPreview = computed(() => !!(writable.value && selected.value &&
    (selected.value.definition.metric ? selectedPart.value?.effectiveReviewId && selectedPart.value?.periodKey
      : selected.value.confirmed)))
  function previewChange() {
    const id = selected.value?.id
    if (!id || !canPreview.value || busy.value) return
    impact.value = undefined
    reason.value = ''
    return run(async signal => {
      const value = await goalsApi.impact(goal.value.id, id, signal)
      if (signal.aborted || value.reviewId !== id || selected.value?.id !== id) return
      impact.value = value
      correcting.value = true
    })
  }

  function pendingPeriods(cursor?: string) {
    periods.value = undefined
    return run(async signal => {
      const values = await goalsApi.pendingPeriods(goal.value.id, cursor, signal)
      if (!signal.aborted) periods.value = values
    })
  }

  function openPeriod(id: string) {
    if (!periods.value?.items.some(period => period.reviewId === id)) return
    return run(async signal => {
      const report = await goalsApi.report(goal.value.id, id, signal)
      if (signal.aborted || report.id !== id) return
      if (!items.value.some(item => item.id === id)) items.value = [...items.value, report]
      await detail(report, signal, true)
    })
  }

  function openDeviations() {
    open.value = true
    return occurrences()
  }

  function occurrences(history = false, cursor?: string) {
    const query = history ? { reviewId: selected.value?.id, cursor }
      : { resultVersion: goal.value.progress?.resultVersion, cursor }
    if (!query.resultVersion && !query.reviewId) return
    clearEvents()
    return run(async signal => {
      const page = await goalsApi.occurrences(goal.value.id, query, signal)
      if (signal.aborted) return
      eventQuery.value = query
      events.value = page
      try {
        const labels = await goalsApi.names(page.items.map(({ event }) => ({ subject: event.subject })))
        if (!signal.aborted) eventNames.value = labels
      } catch (failure) {
        if (accessChanged(failure)) throw failure
        if (!signal.aborted) namesError.value = true
      }
    })
  }

  function showTrace(item: Occurrence, assessed?: ObjectId, previousReviewId?: string) {
    const anchor = eventQuery.value
    if (!anchor || !events.value?.items.includes(item) || (assessed || previousReviewId) && !anchor.reviewId) return
    trace.value = undefined
    return run(async signal => {
      const page = await goalsApi.trace(goal.value.id, { subject: item.event.subject, assessed,
        resultVersion: anchor.resultVersion, reviewId: anchor.reviewId, previousReviewId }, signal)
      if (signal.aborted || eventQuery.value !== anchor) return
      if (!page.trace) error.value = 'refreshResults'
      else trace.value = { id: item.id, page }
    })
  }

  // 同一轮可有出现、变化和恢复多条记录。只记原观察位置，办理凭据随查询重新签发。
  function observation({ episode, event }: Occurrence) {
    return { subject: event.subject, episode, startedAt: event.fact?.startedAt, observedAt: event.observedAt, change: event.change }
  }

  function findEvent(rows: Occurrence[], at: Omit<ReviewReturn, 'goalId'>) {
    const matches = rows.filter(({ episode, event }) => episode === at.episode && event.subject.type === at.subject?.type &&
      event.subject.id === at.subject.id && event.observedAt === at.observedAt && event.change === at.change &&
      event.fact?.startedAt === at.startedAt)
    return matches.length === 1 ? matches[0] : undefined
  }

  function leave(report: Review | undefined, subject: ObjectId, event?: Occurrence) {
    away = { goalId: goal.value.id, report: report?.id, start: report?.progress.periodStart, end: report?.progress.periodEnd,
      ...(event ? observation(event) : { subject }) }
  }

  function returned() {
    if (!away) return
    if (saving.value) { returnPending = true; return }
    const location = away
    reset()
    refresh(location)
  }

  async function resume(location: ReviewReturn) {
    if (location.goalId !== goal.value.id) return
    const { start, end, report } = location
    if (!report || start == null || end == null) {
      if (report) await openReport(report)
      else await openDeviations()
      return restoreSubject(location)
    }
    open.value = true
    await byPeriod([start, end])
    if (!open.value || !calendar.value || location.goalId !== goal.value.id ||
        range.value?.[0] !== start || range.value[1] !== end) return
    const parts = calendar.value.items.filter(row => row.start === start && row.end === end)
      .flatMap(row => row.parts).filter(part => part.effectiveReviewId === report && part.reviewId === report)
    // 更正、换期或分段后留在原日历供重新选择，不能用最新轮次替代原事项。
    if (parts.length !== 1) error.value = 'originalChanged'
    else {
      await openPart(parts[0], report)
      await restoreSubject(location)
    }
  }

  async function restoreSubject(location: ReviewReturn) {
    const { subject, report, episode } = location
    const current = () => open.value && location.goalId === goal.value.id && !error.value && selected.value?.id === report
    if (!subject || !current()) return
    const matches = (value: ObjectId) => value.type === subject.type && value.id === subject.id
    if (episode != null) {
      if (report) await occurrences(true)
      if (current() && events.value) {
        originalEvent.value = findEvent(events.value.items, location)
        if (!originalEvent.value) error.value = 'originalChanged'
      }
    } else if (report) {
      await showSubjects('first')
      if (current() && subjects.value && subjects.value.items.filter(row => matches(row.subject)).length !== 1)
        error.value = 'originalChanged'
    }
  }

  function openEvent(item: Occurrence) {
    const query = eventQuery.value
    if (!query || !events.value?.items.includes(item) || !eventLinks.canOpen(item.event.subject)) return
    return run(async signal => {
      const page = await goalsApi.occurrences(goal.value.id, query, signal)
      const match = findEvent(page.items, observation(item))
      if (match && !signal.aborted) {
        if (await eventLinks.openReference(match.event.subject, () => !signal.aborted) && !signal.aborted)
          leave(query.reviewId ? selected.value : undefined, match.event.subject, match)
      } else if (!signal.aborted) clearEvents()
    })
  }

  function targeted(item: Occurrence) {
    if (!events.value?.items.includes(item) || item.event.change === 'ended') return
    const current = !eventQuery.value?.reviewId
    if (current && item.event.periodStart != null && item.event.periodStart !== goal.value.progress?.periodStart) return
    if (!current && selected.value?.progress.periodStart == null) return
    const action = !current && selected.value?.confirmed ? 'correct' : 'check'
    const body = request(action, current)
    if (body) return { ...body, occurrenceId: item.id }
  }

  function recheck(item: Occurrence) {
    const body = targeted(item)
    if (!body || busy.value) return
    reload = true
    return run(signal => submitted(body, signal), true)
  }

  function showSubjects(step: 'first' | 'next' | 'previous' = 'first') {
    const item = selected.value
    if (!item || step === 'next' && !subjects.value?.next || step === 'previous' && pages.value.length < 2) return
    const history = step === 'first' ? [undefined] : step === 'next' ? [...pages.value, subjects.value?.next] : pages.value.slice(0, -1)
    return run(async signal => {
      const page = await goalsApi.reviewSubjects(goal.value.id, item.id, history.at(-1), signal)
      if (signal.aborted) return
      pages.value = history
      subjects.value = page
      names.value = new Map()
      namesError.value = false
      try {
        const labels = await goalsApi.names(page.items)
        if (!signal.aborted) names.value = labels
      } catch (failure) {
        if (accessChanged(failure)) throw failure
        if (!signal.aborted) namesError.value = true
      }
    })
  }

  function openItem(object: ObjectId, subject: ObjectId) {
    const row = selected.value
    if (!row || !canOpen(object)) return
    return run(async signal => {
      const page = await goalsApi.reviewSubjects(goal.value.id, row.id, pages.value.at(-1), signal)
      if (!signal.aborted && page.items.some(item => item.subject.type === subject.type && item.subject.id === subject.id &&
        [item.subject, item.witness, item.assessed, ...item.handling || []]
        .some(ref => ref?.type === object.type && ref.id === object.id))) {
        if (await openReference(object, () => !signal.aborted) && !signal.aborted) leave(row, subject)
      } else if (!signal.aborted) throw new Error('Original report changed')
    })
  }

  function compareChanges(cursor?: string) {
    const row = selected.value
    const prior = previous.value
    if (!row || !prior || prior.id !== row.previousId || busy.value) return
    return run(async signal => {
      const value = await goalsApi.reviewDifferences(goal.value.id, row.id, prior.id, cursor, signal)
      if (!signal.aborted && row === selected.value && prior === previous.value) changes.value = value
    })
  }

  function compare() {
    changes.value = undefined
    const id = selected.value?.previousId
    if (!id) return
    if (previous.value) {
      previous.value = undefined
      return
    }
    return run(async signal => {
      const row = await goalsApi.report(goal.value.id, id, signal)
      if (!signal.aborted && row.id === id) previous.value = row
    })
  }

  // 仅导出本次重新授权取得的指定版本，不能用页面上可能已过期的报告。
  function download(write: (value: Review) => void) {
    const item = selected.value
    if (!item?.confirmed) return
    return run(async signal => {
      const fresh = await goalsApi.report(goal.value.id, item.id, signal)
      if (!signal.aborted && fresh.confirmed && fresh.id === item.id) write(fresh)
    })
  }

  return { returned, resume, canPreview, openDeviations, openOriginal, openReport, calendar, range, byPeriod, selectedPart, openPart, fill, impact, previewChange, open, show, close, periods, pendingPeriods, openPeriod, events, originalEvent, eventQuery, eventNames, eventLinks, occurrences, trace, showTrace, targeted, recheck, openEvent, busy, saving, error, selected, previous, select, items, next, writable, request,
    correcting, reason, save, compare, changes, compareChanges, download, subjects, pages, names, namesError, showSubjects, canOpen, openItem }
}
