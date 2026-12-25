import { limitText, type Attribution, type Reading, type Boundary, type Definition, type Goal, type Lifecycle, type ObjectId, type Progress, type State, type Rate, type Occurrence } from './model'

export type ChangeFact = {
  reason: string; assessed?: ObjectId; witness?: ObjectId; deadline?: number
  fulfilledAt?: number; candidates?: ObjectId[]
}
export type Difference = { subject: ObjectId; before?: ChangeFact; after?: ChangeFact; beforeReading?: Reading; afterReading?: Reading }
export type Changes = { items: Difference[]; next?: string }
export type Review = {
  coverage?: { from: number; until: number }
  difference?: { subject: ObjectId; before?: { reason: string }; after?: { reason: string } }
  attribution?: Attribution
  id: string; revision: number; definition: Definition; basis: Definition; progress: Progress
  action: 'check' | 'close' | 'confirm' | 'correct'; previousId?: string; operator?: string
  recordedAt: number; reason?: string; confirmed: boolean; change?: 'opened' | 'recovered'; episode?: string
}
export type PeriodPart = {
  revision: number; sourceRevision: number; from: number; until: number; periodKey?: string
  settled?: boolean; effectiveReviewId?: string; canConfirm?: boolean; name?: string
  restriction?: 'impactPending' | 'disabled' | 'noOriginalScope' | 'inseparable' | 'incompatible' | 'unknownBoundary'
  reviewId?: string; confirmation?: string; writable: boolean; canCheck: boolean; reasons: string[]
  retained?: { operator: string; recordedAt: number; reason: string }
  standard?: Definition['assessment']; verdict?: Progress['verdict']
}
export const openReasons = ['missing', 'evidence', 'handling', 'recheck', 'confirm'] as const
export type OpenReason = typeof openReasons[number]
// 导航返回只携带定位，不保留原证据、游标或办理凭据。
export type ReviewReturn = {
  goalId: string; report?: string; start?: number; end?: number
  subject?: ObjectId; episode?: string; startedAt?: number; observedAt?: number; change?: Occurrence['event']['change']
}

export type OriginalPeriod = Pick<PeriodPart, 'revision' | 'sourceRevision' | 'from' | 'until' | 'reviewId'> &
  { start: number; end: number }

export function originalPart(page: PeriodPage, original: OriginalPeriod) {
  const matches = page.items.filter(row => row.start === original.start && row.end === original.end)
    .flatMap(row => row.parts).filter(p => p.revision === original.revision && p.sourceRevision === original.sourceRevision &&
      p.from === original.from && p.until === original.until && (p.reviewId ?? undefined) === original.reviewId)
  return matches.length === 1 ? matches[0] : undefined
}

export type HistoryMode = 'openPeriods' | 'currentOwner' | 'originalOwner'
export type ActionSelection = { reviewId: string; subject: ObjectId; startedAt?: number }
export type ActionReview = { goalId: string; start: number; end: number; selection: ActionSelection }
type ActionObservation = { start: number; window: 'before' | 'mixed' | 'after'; achievedRun?: number }
export type ActionResult = { reviewId: string; fulfilledAt?: number; late?: boolean; reason?: string; windows: ActionObservation[] }
export type FulfilmentQuery = {
  followUp?: ActionSelection
  selection?: HistoryMode; responsible?: ObjectId; fullSelection?: boolean
  verifyUnit?: boolean; attention?: OpenReason; compare?: boolean
  from: number; until: number; cursor?: string; goalIds?: string[]; role?: 'scope' | 'assessed'
  object?: ObjectId; assessed?: ObjectId; historical?: boolean; includeSummary?: boolean
}
export type Proof = Pick<Progress, 'output' | 'verdict' | 'reading' | 'distribution'> &
  { reviewId: string; checkedAt: number; cutoff: number; confirmed: boolean }
export type ComparisonPair = {
  beforeStart: number; afterStart: number; state: 'comparable' | 'partial' | 'incompatible' | 'unknown'
  reasons: string[]; delta?: number; gapDelta?: number; missedRun?: number
}
export type TraceRequest = { subject: ObjectId; assessed?: ObjectId; resultVersion?: string; reviewId?: string; previousReviewId?: string }
export type TracePage = {
  items: (Pick<Occurrence, 'event' | 'episode'> & { reviewId?: string; handling: boolean
    followUp?: { fulfilledAt: number; late: boolean; window?: 'before' | 'mixed' | 'after' } })[]
  trace?: { state: 'ongoing' | 'recovered' | 'recurred' | 'unknown'; reasons: string[] }
}
export function comparisonRequest(query: FulfilmentQuery, goalId: string): FulfilmentQuery {
  const assessed = query.role === 'assessed' ? query.object : query.assessed
  return { from: query.from, until: query.until, goalIds: [goalId], compare: true,
    ...(assessed ? { assessed, verifyUnit: true } : {}) }
}

export type FulfilmentPage = {
  comparison?: { asOf: number; limited: boolean; pairs: ComparisonPair[]; followUp?: ActionResult }
  summary?: { expected: number; evaluated: number; settled: number; unsettled: number; split: number
    reasons: Record<string, number>; verdicts: Record<string, number> }
  selection: HistoryMode | 'selected' | 'historicalScope' | 'currentScope' | 'recordedGroups'; complete: boolean; expected?: number; evaluated?: number; next?: string
  items: { goalId: string; name: string; start: number; end: number; state: string; settled?: boolean; zone: string
    parts: (Omit<PeriodPart, 'periodKey' | 'writable' | 'canCheck'> & { responsible?: ObjectId; latest?: Proof; confirmed?: Proof; unitScope?: 'expected' | 'recordedOnly' | 'unverified' })[] }[]
}
// 仅关联本次响应中的原行。禁止从当前列表位置、旧确认版或另一页推断前期。
export function comparedRows(page?: FulfilmentPage) {
  const result = new Map<number, { pair: ComparisonPair; previous?: string; current?: string }>()
  if (!page?.complete || !page.comparison || page.comparison.limited) return result
  const rows = new Map(page.items.map(row => [row.start, row]))
  for (const pair of page.comparison.pairs) {
    const before = rows.get(pair.beforeStart), after = rows.get(pair.afterStart)
    if (!before || !after || before.goalId !== after.goalId) continue
    const linked = pair.state === 'comparable' && before.end === after.start
    result.set(after.start, { pair,
      previous: linked ? before.parts.find(p => p.effectiveReviewId)?.effectiveReviewId : undefined,
      current: linked ? after.parts.find(p => p.effectiveReviewId)?.effectiveReviewId : undefined })
  }
  return result
}

export type PeriodPage = {
  items: { start: number; end: number; zone?: string; state: string; settled?: boolean; parts: PeriodPart[] }[]
  next?: string; complete: boolean; expected?: number; evaluated?: number
}
export type Closure = {
  full?: boolean
  stage?: Lifecycle['stage']
  revision: number; activeRevision: number; asOf: number; through: number
  state?: 'open' | 'settled' | 'unknown'; applicable?: boolean; complete: boolean
  periods?: { expected: number; evaluated: number; settled: number; unsettled: number }
  openDeviations?: boolean; tails?: number; restrictions: string[]; items: PeriodPage['items']; next?: string
  impact?: { referenced: boolean; cancelReservation: boolean; impactVersion?: string }
}
export function closureLabel(value: Closure) {
  if (value.state === 'open') return 'unsettled'
  if (!value.complete || value.next || value.restrictions.length) return 'closureUnknown'
  if (value.applicable === false && value.state == null) return 'closureNone'
  return value.state === 'settled' && value.applicable === true ? 'settled' : 'closureUnknown'
}
export function disableProof(value: Closure | undefined, revision: number) {
  return value?.revision === revision && !value.full && value.impact?.referenced === false ? value.impact.impactVersion : undefined
}

export type Impact = {
  rangeChanged?: boolean; changes?: Difference[]; hasMoreChanges?: boolean
  populationChanges?: { assessed?: ObjectId; kind: 'joined' | 'left' | 'revised' | 'unknown' }[]
  reviewId: string; impactVersion: string; progress: Progress; attribution?: Attribution; canRetain: boolean; handling: boolean
}
export type ReviewRequest = {
  periodKey?: string; impactVersion?: string
  action: 'check' | 'confirm' | 'correct' | 'retain'; expectedRevision: number; resultVersion?: string
  previousId?: string; reason?: string; periodAt?: number; occurrenceId?: string
}
export type ReviewSubject = {
  subject: ObjectId; status: State; reason: string; witness?: ObjectId; assessed?: ObjectId; reading?: Reading
  deadline?: number; fulfilledAt?: number; count: number; handling?: ObjectId[]; handlingUnavailable?: boolean
}
export type ReviewSubjects = { items: ReviewSubject[]; next?: string }
export type ReviewPage = { items: Review[]; next?: string }

export function reviewRequest(goal: Goal, action: ReviewRequest['action'], selected?: Review, reason?: string, part?: PeriodPart, impact?: Impact): ReviewRequest | undefined {
  const expectedRevision = goal.scheduledRevision ?? goal.revision
  if (!goal.enabled) return
  if (!selected) {
    const resultVersion = goal.progress?.resultVersion
    return action === 'check' && resultVersion ? { action, expectedRevision, resultVersion } : undefined
  }
  if (part && (!part.writable || part.reviewId !== selected.id || part.revision !== selected.revision)) return
  if ((selected.coverage || selected.revision !== (goal.lifecycle?.activeRevision ?? goal.revision)) && !part?.periodKey) return
  const location = part?.periodKey ? { periodKey: part.periodKey } : {}
  const { id: previousId, progress, confirmed } = selected
  const { periodStart, periodEnd, distribution } = progress
  if (action === 'correct' || action === 'retain') {
    if (impact && impact.reviewId !== previousId || action === 'retain' && !impact?.canRetain) return
    if (part && !impact || selected.definition.metric && (!part?.periodKey || !impact)) return
    const text = reason?.trim()
    return (confirmed || selected.definition.metric && part?.effectiveReviewId) && periodStart != null && periodEnd != null && text && text.length <= 512
      ? { action, expectedRevision, previousId, reason: text, ...location, ...(impact ? { impactVersion: impact.impactVersion } : {}) } : undefined
  }
  if (confirmed || (periodEnd != null && periodEnd > Date.now())) return
  if (action === 'check' && selected.definition.metric && part?.effectiveReviewId) return
  if (action === 'check') return periodStart != null && periodEnd != null
    ? { action, expectedRevision, previousId, periodAt: periodStart, ...location } : undefined
  const groups = selected.attribution
  const cutoff = dataCutoff(selected)
  if (periodEnd != null && (progress.checkedAt < periodEnd || cutoff != null && cutoff < periodEnd) || progress.phase !== 'observing' ||
      ((selected.basis || selected.definition).requirement?.assessedBy && !groups) || groups?.unresolved || groups?.populationProof?.complete === false ||
      groups?.groups.some(group => group.verdict === 'undecided') || progress.problem || !progress.complete || progress.verdict === 'undecided' ||
      (!progress.verdict && (!distribution || distribution.pending || distribution.unknown))) return
  if (part && !(part.canConfirm ?? (!goal.lifecycle && part.reasons.includes('confirm')))) return
  return { action, expectedRevision, previousId, ...location }
}

function dataCutoff(review: Review) {
  const rule = (review.basis || review.definition).requirement
  const raw = String(rule?.operation) === 'evidence' && rule?.subjectInputs?.[0]?.arguments?.cutoff
  return typeof raw === 'number' ? raw : review.progress.reading?.asOf ??
    ((review.basis || review.definition).metric ? review.progress.checkedAt : undefined)
}

export function reviewReason(reason: string) {
  switch (reason) {
    case 'matched': return 'meets'
    case 'noMatch': return 'unmet'
    case 'missingValue': return 'missingEvidence'
    case 'partialCoverage': return 'partialWindow'
    case 'invalidMetric': return 'missingOutput'
    case 'notApplicable': case 'notDue': case 'unresolvedTime': case 'late':
    case 'awaitingReview': case 'incomplete': case 'exempt': return reason
  }
}

type Translate = (key: string, params?: Record<string, string | number>) => string

export function reviewTime(review: Review, time: number, locale: string) {
  const source = review.basis || review.definition
  const timeZone = source.requirement?.timing?.zone || source.metric?.zone || 'UTC'
  return new Date(time).toLocaleString(locale.replace('_', '-'), { dateStyle: 'medium', timeStyle: 'medium', timeZone })
}

export function rateText(o: Rate['output'], locale: string, t: Translate) {
  const percent = (n: number) => Number(n).toLocaleString(locale.replace('_', '-'), { maximumFractionDigits: 4 }) + '%'
  return !o.complete ? t('scopeGap') : o.lower == null || o.upper == null ? t('notApplicable')
    : o.lower === o.upper ? percent(o.lower) : percent(o.lower) + ' – ' + percent(o.upper)
}

// 同一份历史结果供页面和报告使用，避免混入现行约定、当前对象名称或当前进度。
export function reviewRows(review: Review, locale: string, t: Translate, preview = false) {
  const { progress: p, definition: { assessment }, change } = review
  const source = review.basis || review.definition
  const zone = source.requirement?.timing?.zone || source.metric?.zone || 'UTC'
  const date = (v: number) => reviewTime(review, v, locale)
  const rows: [string, string][] = []
  const add = (key: string, value: string) => rows.push([t(key), value])
  add('name', review.definition.name)
  if (review.definition.requirementRef) add('reviewBasis', source.name)
  if (source.subject) {
    const { id, type, members } = source.subject
    add('reviewScope', [type + '/' + id, members && members.relation, members && members.targetType].filter(Boolean).join(' · '))
  }
  if (p.periodStart != null && p.periodEnd != null) add('periodView', date(p.periodStart) + ' – ' + date(p.periodEnd - 1))
  if (review.coverage) add('originalSegment', date(review.coverage.from) + ' – ' + date(review.coverage.until - 1))
  add('reviewChecked', date(p.checkedAt) + ' · ' + zone)
  if (!preview) {
    add('reviewRecorded', date(review.recordedAt))
    if (review.operator) add('reviewOperator', review.operator)
    if (review.reason) add('correctionReason', review.reason)
  }
  const target = [t(p.level === 'root' ? 'asGroup' : 'bySubject')]
  if (assessment && 'unit' in assessment && assessment.unit) target.push(limitText(assessment as Boundary))
  if (assessment?.minimum != null) target.push(t('targetMinimum', { n: assessment.minimum }))
  if (assessment?.subjectMinimum != null) target.push(t('shareLabel', { n: assessment.subjectMinimum }))
  if (source.requirement && !source.requirement.timing && String(source.requirement.operation) !== 'evidence') {
    target.push(t(source.requirement.operation + 'Choice'))
  }
  if (source.metric?.source?.form === 'members' && source.metric.combine) target.push(t('wholeRatio'))
  add('assessmentMode', target.join(' · '))
  if (p.problem) add('result', t(p.problem))
  else if (p.verdict) add('result', t(p.verdict === 'achieved' ? 'satisfied' : p.verdict === 'missed' ? 'violated' : p.verdict))
  if (p.reading) {
    const r = p.reading
    add('reviewActual', r.amount == null ? t(r.empty ? 'notApplicable' : 'missingOutput') : r.amount + ' ' + r.unit)
    if (r.numerator != null && r.denominator != null) add('countsUsed', r.numerator + ' / ' + r.denominator)
    if (r.dataVersion) add('reviewDataVersion', r.dataVersion)
    if (r.asOf != null && r.asOf !== p.checkedAt) add('measuredAt', date(r.asOf))
  } else if (p.output) {
    const o = p.output
    add('reviewActual', rateText(o, locale, t))
    add('countsUsed', t(assessment?.subjectMinimum != null ? 'subjectCounts' : 'counts', {
      s: o.satisfied, n: o.total, v: o.violated, p: o.pending, u: o.unknown, x: o.excluded,
    }))
  }
  const c = p.distribution
  const cutoff = dataCutoff(review)
  if (cutoff != null) add('dataAsOf', date(cutoff))
  if (c && p.level === 'subject' && assessment?.subjectMinimum == null) add('reviewDistribution', t('subjectCounts', { s: c.satisfied, n: c.satisfied + c.violated + c.pending + c.unknown,
    v: c.violated, p: c.pending, u: c.unknown, x: c.excluded }))
  if (p.gap != null && p.gap > 0) add('shortfall', p.gap + ' ' + (p.percentageGap || !p.reading ? t('points') : p.reading.unit))
  if (p.outlook?.notDue) add('notDue', t('notDueCount', { n: p.outlook.notDue }))
  if (p.periodEnd != null && (p.checkedAt < p.periodEnd || cutoff != null && cutoff < p.periodEnd)) add('reason', t('partialWindow'))
  if (!preview && change) add('reviewChange', t('change_' + change))
  return rows
}

export function reviewText(row: Review, locale: string, t: Translate) {
  const lines = [t('lockedReview'), ...reviewRows(row, locale, t).map(([label, value]) => label + '  ' + value)]
  if (row.attribution) {
    lines.push(t('groupCount', { n: row.attribution.groups.length }))
    if (row.attribution.unresolved) lines.push(t('unresolvedGroup', { n: row.attribution.unresolved }))
    for (const { assessed, output, verdict } of row.attribution.groups) {
      lines.push([assessed.id, rateText(output, locale, t), t(verdict === 'achieved' ? 'satisfied' : verdict === 'missed' ? 'violated' : verdict),
        t('counts', { s: output.satisfied, n: output.total, v: output.violated, p: output.pending, u: output.unknown, x: output.excluded })].join(' · '))
    }
  }
  return lines.map(line => line.replace(/[\r\n]+/g, ' ')).join('\n')
}
