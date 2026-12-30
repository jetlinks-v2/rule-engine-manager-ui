import dayjs, { type Dayjs } from 'dayjs'
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { goalsApi } from '../../api/business-goals'
import { useChoices, useObjectSearch } from './useGoalEditor'
import { accessChanged } from './goalAccess'
import { type Goal, type Summary } from './model'
import { comparisonRequest, comparedRows, type FulfilmentPage, type FulfilmentQuery, type OpenReason, type HistoryMode, type OriginalPeriod, type ReviewReturn, type ActionReview, type Proof } from './reviews'
import { messages } from './messages'

export function useGoalFulfilment(props: { items: Summary[]; selected?: string; editable: boolean; capabilities?: string[] }, emit: (event: 'denied' | 'refresh') => void) {
  const { t, locale } = useI18n({ useScope: 'local', messages })
  const open = ref(false)
  const mode = ref<HistoryMode | 'goals' | 'scope' | 'history' | 'assessed'>('goals')
  const ids = ref<string[]>([])
  const type = ref<string>()
  const id = ref<string>()
  const reload = ref(0)
  const dates = shallowRef<[Dayjs, Dayjs]>([dayjs().subtract(2, 'month').startOf('month'), dayjs()])
  const filterUnit = ref(false)
  const unitType = ref<string>()
  const unit = ref<string>()
  const units = useObjectSearch(() => open.value && filterUnit.value ? unitType.value : undefined, reload)
  const verifyUnit = ref(false)
  const attention = ref<OpenReason>()
  let changed = false
  const summaryRequested = ref(false)
  const types = useChoices(() => open.value && (mode.value !== 'goals' && mode.value !== 'openPeriods' || filterUnit.value) ? mode.value : undefined, reload, () => goalsApi.types())
  const objects = useObjectSearch(() => open.value ? type.value : undefined, reload)
  const busy = ref(false)
  const error = ref('')
  const page = shallowRef<FulfilmentPage>()
  const comparison = shallowRef<FulfilmentPage>()
  const action = computed(() => comparison.value?.complete && !comparison.value.comparison?.limited
    ? comparison.value.comparison?.followUp : undefined)
  const pairs = computed(() => comparedRows(comparison.value))
  const rows = computed(() => (comparison.value?.items ?? page.value?.items ?? []).map(row => ({
    row, pair: pairs.value.get(row.start)?.pair, observation: action.value?.windows?.find(w => w.start === row.start)
  })))
  const continued = ref(false)
  const owners = shallowRef(new Map<string, string>())
  const report = shallowRef<{ goal: Goal; id?: string; original?: OriginalPeriod; previousReviewId?: string; resume?: ReviewReturn }>()
  const query = computed<FulfilmentQuery | undefined>(() => {
    if (!open.value || !dates.value?.[0] || !dates.value[1]) return
    if (filterUnit.value && (!unitType.value || !unit.value)) return
    const assessed = filterUnit.value ? { type: unitType.value!, id: unit.value! } : undefined
    const range = { assessed, verifyUnit: !!assessed && verifyUnit.value, attention: attention.value,
      from: dates.value[0].startOf('day').valueOf(), until: dates.value[1].add(1, 'day').startOf('day').valueOf() }
    if (mode.value === 'goals') return ids.value.length && ids.value.length <= 100
      ? { ...range, goalIds: [...ids.value], fullSelection: ids.value.length > 32 } : undefined
    if (mode.value === 'openPeriods') return { ...range, selection: mode.value }
    if (mode.value === 'currentOwner' || mode.value === 'originalOwner') return type.value && id.value
      ? { ...range, selection: mode.value, responsible: { type: type.value, id: id.value } } : undefined
    if (type.value && id.value) return { ...range, role: mode.value === 'history' ? 'scope' : mode.value, historical: mode.value === 'history', object: { type: type.value, id: id.value } }
  })
  let controller: AbortController | undefined
  function clear() {
    controller?.abort()
    comparison.value = page.value = report.value = undefined
    owners.value = new Map()
    busy.value = false
    error.value = ''
  }
  watch(unitType, () => { unit.value = undefined }, { flush: 'sync' })
  watch(filterUnit, () => { verifyUnit.value = false; unitType.value = unit.value = undefined }, { flush: 'sync' })
  watch(mode, () => { filterUnit.value = false; type.value = id.value = undefined }, { flush: 'sync' })
  watch(type, () => { id.value = undefined }, { flush: 'sync' })
  watch([query, mode, type], clear, { flush: 'sync' })
  watch([types.denied, objects.searchFailed, units.searchFailed], ([denied, failed, unitError]) => {
    if (denied) deny()
    else if (failed || unitError) clear()
  })
  watch([() => props.editable, () => props.capabilities], clear, { flush: 'sync' })
  watch(() => props.items, () => { if (open.value) close() })
  onScopeDispose(clear)
  function show() {
    ids.value = props.selected && props.items.some(g => g.id === props.selected) ? [props.selected] : []
    open.value = true
  }
  function close(notify = true) {
    attention.value = undefined
    open.value = filterUnit.value = false
    type.value = id.value = undefined
    clear()
    if (notify && changed) emit('refresh')
    changed = false
  }
  function deny() { close(false); emit('denied') }
  async function request(read: (signal: AbortSignal) => Promise<void>) {
    controller?.abort()
    const { signal } = controller = new AbortController()
    report.value = undefined
    busy.value = true
    error.value = ''
    try { await read(signal) }
    catch (failure) {
      if (signal.aborted) return
      clear()
      if (accessChanged(failure)) deny()
      else error.value = 'refreshResults'
    } finally { if (!signal.aborted) busy.value = false }
  }
  const assessed = computed(() => query.value?.role === 'assessed' ? query.value.object : query.value?.assessed)
  async function follow(input: ActionReview) {
    if (!props.capabilities?.includes('actionFollowUp') || !props.capabilities.includes('periodComparison')) return
    if (!open.value) {
      mode.value = 'goals'
      ids.value = [input.goalId]
      dates.value = [dayjs(input.start), dayjs(Math.max(input.end - 1, Date.now()))]
      open.value = true
      const loading = load()
      const prior = controller
      await loading
      if (!page.value || controller !== prior) return
    }
    const selected = query.value
    if (!selected || input.start < selected.from || input.end > selected.until) {
      error.value = 'actionRange'
      report.value = undefined
      return
    }
    return compare(input.goalId, input.selection)
  }

  async function ownerNames(result: FulfilmentPage) {
    const people = new Map(result.items.flatMap(item => item.parts.flatMap(part =>
      part.responsible ? [[part.responsible.type + ':' + part.responsible.id, { subject: part.responsible }] as const] : [])))
    if (!people.size) return new Map<string, string>()
    return goalsApi.names([...people.values()]).catch(failure => {
      if (accessChanged(failure)) throw failure
      return new Map<string, string>()
    })
  }
  function compare(goalId: string, followUp?: ActionReview['selection']) {
    const selected = query.value
    if (!selected || !props.capabilities?.includes('periodComparison')) return
    comparison.value = undefined
    return request(async signal => {
      const input = comparisonRequest(selected, goalId)
      if (followUp) input.followUp = followUp
      const result = await goalsApi.fulfilment(input, signal)
      if (signal.aborted) return
      if (!result.comparison) { error.value = 'refreshResults'; return }
      const names = await ownerNames(result)
      if (signal.aborted) return
      owners.value = new Map([...owners.value, ...names])
      if (result.comparison.followUp && (result.comparison.followUp.reviewId !== followUp?.reviewId ||
          result.comparison.followUp.fulfilledAt != null && !result.comparison.followUp.windows?.length)) {
        error.value = 'refreshResults'
        return
      }
      if (followUp && !result.comparison.limited && !result.comparison.followUp) error.value = 'actionUnavailable'
      comparison.value = result
    })
  }
  function load(cursor?: string) {
    comparison.value = undefined
    const selected = query.value
    if (!selected) return
    page.value = undefined
    owners.value = new Map()
    continued.value = !!cursor
    summaryRequested.value = !cursor && !!selected.goalIds && (!selected.assessed || !!selected.verifyUnit)
    return request(async signal => {
      const result = await goalsApi.fulfilment({ ...selected, cursor, includeSummary: summaryRequested.value }, signal)
      if (signal.aborted) return
      const names = await ownerNames(result)
      if (!signal.aborted) {
        owners.value = names
        page.value = result
      }
    })
  }
  async function returned(location?: ReviewReturn) {
    changed = true
    const target = comparison.value?.items[0]?.goalId
    const original = report.value?.original
    const scope = query.value
    const loading = load()
    const first = controller
    await loading
    if (!page.value || !open.value || first !== controller || query.value !== scope) return
    if (target) {
      const comparing = compare(target)
      const pending = controller
      await comparing
      if (pending !== controller || !page.value || !open.value || query.value !== scope) return
    }
    if (location) await showReport(location.goalId, location.report, original, location)
  }
  function focus(reason: OpenReason | undefined) {
    attention.value = reason
    return load()
  }
  type Row = FulfilmentPage['items'][number]
  function original(row: Row, part: Row['parts'][number]) {
    const { revision, sourceRevision, from, until } = part
    return showReport(row.goalId, undefined, { revision, sourceRevision, from, until,
      start: row.start, end: row.end, reviewId: part.latest?.reviewId })
  }
  function showReport(goalId: string, reviewId?: string, original?: OriginalPeriod, resume?: ReviewReturn) {
    return request(async signal => {
      const goal = await goalsApi.get(goalId, signal)
      if (signal.aborted || goal.id !== goalId) return
      const previousReviewId = reviewId ? [...pairs.value.values()].find(p => p.current === reviewId)?.previous : undefined
      report.value = { goal, id: reviewId, original, previousReviewId, resume }
    })
  }
  function date(value: number, timeZone: string, time = false) {
    const format = locale.value.replace('_', '-')
    return time ? new Date(value).toLocaleString(format, { timeZone }) : new Date(value).toLocaleDateString(format, { timeZone })
  }
  const proofs = (part: { latest?: Proof; confirmed?: Proof }) => [part.confirmed, part.latest].filter((p): p is Proof => !!p)
  return { t, locale, open, mode, ids, type, id, dates, owners, continued,
    filterUnit, unitType, unit, units, summaryRequested, verifyUnit, attention, original, returned, focus, types, objects, busy,
    error, page, report, query, show, close, deny, rows, pairs, compare, comparison, assessed, follow, action,
    load, showReport, date, proofs }
}
