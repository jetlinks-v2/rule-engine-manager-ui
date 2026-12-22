import type { PropertyReferenceMapping } from '@jetlinks-web-core/object-capability/types'
import type { ExpressionNode, StructuredExpression as Expression } from '@jetlinks-web-core/components/Expression/types'

export type State = 'satisfied' | 'violated' | 'unknown' | 'pending' | 'excluded'
type Problem = 'accessDenied' | 'sourceUnavailable' | 'scopeLimited' | 'noPeriodProof' | 'sourceChanged' | 'unsupportedOutput'
export type ObjectId = { type: string; id: string }
export type Item = {
  subject: ObjectId
  status: State
  checkedAt: number
  witness?: ObjectId
  dependencies: ObjectId[]
  reason: string
  timeline?: { handling?: ObjectId[]; minutes?: number; branch?: number; since: number; covered: boolean; evidence: {
    start: number; deadline: number; count: number; reason: string; status: State; fulfilledAt?: number
  }[] }
}
export type Rate = {
  subject?: ObjectId; start: number; end: number; verdict?: 'achieved' | 'missed' | 'undecided' | 'notApplicable'
  output: { total: number; satisfied: number; violated: number; unknown: number; pending: number; excluded: number
    lower?: number; upper?: number; complete: boolean }
}
export type Verdict = NonNullable<Rate['verdict']>
export type Reading = { amount?: number; asOf?: number; numerator?: number; denominator?: number; unit: string; start?: number; end?: number; dataVersion: string; empty: boolean }
type Series = { templateId: string; version: string; revision?: number; signature: string }
type Cycle = 'current' | 'day' | 'month' | 'quarter'
type Source = { providerId: string; memberId: string; revision: string; form: 'members' | 'distribution' | 'overall' }
export type Output = { configId?: string; output: string; target?: ObjectId; dataVersion?: string; unit: string
  template?: Omit<Series, 'signature'>; wholeRatio?: boolean; source?: Source; period?: Cycle; series?: Series; covered?: number; total?: number; combined?: boolean
  name: string; label: string; historical: boolean; combinable: boolean }
export type Metric = Pick<Output, 'configId' | 'output' | 'target' | 'dataVersion' | 'series' | 'source' | 'template'> & {
  cycle: Cycle; zone?: string; combine: boolean; previous?: boolean
}
export type Boundary = { groupBy: 'root' | 'subject'; subjectMinimum?: number; lower?: number; upper?: number; unit: string; minimum?: never }
type Commitment = { responsible: ObjectId; effectiveFrom?: number; effectiveUntil?: number }
export const outputKey = (m: Metric | Output) => m.source
  ? JSON.stringify([m.source.providerId, m.source.memberId, m.output, m.source.revision, m.source.form, 'cycle' in m ? m.cycle : m.period, 'cycle' in m ? m.combine : !!m.wholeRatio])
  : m.series
  ? JSON.stringify([m.series.templateId, m.series.version, m.series.revision, m.series.signature, m.output])
  : JSON.stringify([m.configId, m.output, m.dataVersion, m.target?.type, m.target?.id, m.template?.templateId, m.template?.version, m.template?.revision])
export const covered = (o: Output) => o.source ? (o.total == null && o.covered == null || o.total != null && o.total === o.covered)
  : !o.series || !!o.total && o.covered === o.total
export const canAssess = (o: Output, metric: Metric, boundary: Boundary) => covered(o) && o.unit === boundary.unit
  && outputKey(o) === outputKey(metric)
  && (!o.source || (o.source.form === 'overall' || !!o.wholeRatio) === (boundary.groupBy === 'root'))
  && (!o.wholeRatio || o.source?.form === 'members' && !!metric.previous && metric.cycle !== 'current')
  && (metric.cycle === 'current' || o.historical) && (!metric.combine || o.combinable)
  && (!o.series || boundary.groupBy === 'subject' || o.combined && metric.previous)
const validShare = (n?: number) => n == null || Number.isFinite(n) && n >= 0 && n <= 100
export function limitText(a: Boundary) {
  const label = a.lower == null ? '≤ ' + a.upper : a.upper == null ? '≥ ' + a.lower : a.lower + ' – ' + a.upper
  return label + ' ' + a.unit
}
export type Attribution = {
  groups: Array<{ assessed: ObjectId; output: Rate['output']; verdict: Verdict }>
  unresolved: number
  populationProof?: { complete: boolean }
}
export type Reachability = {
  state: 'secured' | 'possible' | 'noMargin' | 'impossible' | 'unknown'
  reason?: 'variableScope' | 'partialCoverage' | 'incompleteEvidence' | 'staleBasis' | 'unsupportedTiming'
  required?: number; remaining?: number; needed?: number
}
export type Progress = {
  attribution?: Attribution
  reading?: Reading; gap?: number; percentageGap?: boolean; reason?: string; basisVersion?: string; publishable?: boolean
  outlook?: { reachability?: Reachability; pendingReady?: boolean; examples?: { subject: ObjectId; evidence: EvidencePage['items'][number] }[]; expected?: number; subjectsNeeded?: number; nextDeadline?: number; notDue?: number; firstFullPeriod?: number; allowance?: number }
  resultVersion?: string; checkedAt: number; level: 'subject' | 'root'
  phase: 'observing' | 'pending' | 'unavailable' | 'disabled'
  periodStart?: number; periodEnd?: number; coverageSince?: number
  problem?: Problem; complete: boolean; subjects?: number; verdict?: Verdict
  output?: Rate['output']; distribution?: Record<State, number>
}
export type Subject = Pick<Item, 'subject' | 'status' | 'checkedAt' | 'reason'> & { startedAt?: number; deadline?: number; window?: Rate; reading?: Reading; gap?: number; percentageGap?: boolean }
export type PageRequest = Pick<Progress, 'periodStart' | 'periodEnd'> & {
  resultVersion: string; cursor?: string; size: number; filter?: Verdict; subject?: ObjectId
}
export type SubjectPage = { items: Subject[]; next?: string }
export type PendingPage = {
  items: { subject: ObjectId; startedAt: number; deadline: number; reason: 'notDue' | 'awaitingReview' }[]
  next?: string
}
type Projection = { satisfied: number; total: number; verdict: Verdict }
export type Obligation = {
  key: string; startedAt: number; deadline: number; status: State; reason: string; fulfilledAt?: number
}
export type EvidencePage = { obligation?: Obligation; whatIf?: { onTime: Projection; late: Projection }; handlingUnavailable?: boolean; handling?: ObjectId[]; candidates: boolean; items: (NonNullable<Item['timeline']>['evidence'][number] & { witness?: ObjectId })[]
  witness?: ObjectId; next?: string }
export const focusReasons = ['gap', 'risk', 'evidence', 'handling', 'recheck', 'confirm', 'unavailable', 'missing'] as const
export type Focus = typeof focusReasons[number]
export type Attention = {
  missingPeriod?: { start: number; end: number; zone: string }
  reasons: Focus[]; missedGroups: number; undecidedGroups: number; unresolved: number
  nextDeadline?: number; allowance?: number; expected?: number; subjectsNeeded?: number; shortfall?: number
  confirmation?: string; confirmationPeriod?: number; handlingPeriod?: number; evidence?: string; evidencePeriod?: number; recheck?: string; recheckPeriod?: number
}
export type Occurrence = {
  id: string; episode: string
  event: { subject: ObjectId; change: 'opened' | 'changed' | 'recovered' | 'ended'; periodStart?: number; observedAt: number
    fact?: { reason: string; status: State; startedAt?: number; deadline?: number; fulfilledAt?: number; assessed?: ObjectId
      witness?: ObjectId; candidates?: ObjectId[] } }
}
export type Lifecycle = {
  stage: 'upcoming' | 'active' | 'switching' | 'expired' | 'disabled'
  activeRevision: number; scheduledAt?: number
}
export type Summary = {
  lifecycle?: Lifecycle
  attention?: Attention
  verdict?: Verdict
  reading?: Reading; gap?: number; phase?: Progress['phase']
  id: string; name: string; enabled: boolean; checkedAt: number
  satisfied: number; violated: number; uncertain: number; problem?: Problem
}
export type Goal = {
  lifecycle?: Lifecycle
  attention?: Attention
  outputLabel?: string
  scheduledAt?: number; scheduledRevision?: number; handoverPending?: boolean
  id: string; revision: number; enabled: boolean; activeReferences?: number
  definition: Definition; progress?: Progress
}
export type Link = { relation: string; targetType: string; reverse: boolean }
export type Operation = 'condition' | 'exists' | 'notExists'
export type Scalar = string | number | boolean
export type Member = { objectType: string; providerId: string; kind: 'property' | 'query'; memberId: string; objectId?: string; contract?: string }
type Input = { alias: string; member: Member; contract?: string; arguments?: Record<string, unknown> }
type Literal = Extract<ExpressionNode, { type: 'literal' }>
export type Assessment = { minimum?: number; subjectMinimum?: number; groupBy: 'root' | 'subject' }
type Timing = {
  type: 'perPeriod' | 'perOccurrence'; zone: string; period: 'day' | 'month'
  dueAt?: string; duration?: { minutes?: number; field?: string; cases?: { when: Expression; minutes: number }[] }
  startedAt?: string; fulfilledAt?: string; pendingWhen?: Expression
  sample?: Input; activeFrom?: string; activeUntil?: string
  exemption?: { relation: Link; inputs: Input[]; start: string; end: string; when?: Expression }
}
type Population = { scope: ObjectId & { members: Link }; unit: Input; from: Input; until: Input }
export type TimingDraft = Pick<Timing, 'type' | 'zone' | 'period'> & {
  evidenceFor?: Member
  assessedBy?: { member: Member; targetType: string; population?: { members: Link; unit?: Member; from?: Member; until?: Member } }
  byDeadline?: boolean; dueAt?: Member
  timeAliases?: Record<string, string>; byField?: boolean; field?: Member; minutes?: number; cases: { when: Clause[]; minutes: number; inHours?: boolean }[]
  startedAt?: Member; fulfilledAt?: Member; sample?: Member; activeFrom?: Member; activeUntil?: Member
  pending: Clause[]
  exemption?: { relation?: Link; start?: Member; end?: Member; when: Clause[] }
}
export type Definition = {
  confirmation?: 'automatic' | 'required'
  name: string
  subject?: ObjectId & { members?: Link }
  requirement?: {
    evidenceFor?: string
    assessedBy?: { alias: string; targetType: string; population?: Population }
    subjectInputs?: Input[]; applicableWhen?: Expression; operation: Operation; relation?: Link
    candidateInputs?: Input[]; condition?: Expression; timing?: Timing
  }
  commitment?: Commitment; metric?: Metric
  requirementRef?: string; assessment?: Assessment | Boundary
}
export type Field = {
  name: string; icon?: string; member: Member; kind: 'boolean' | 'string' | 'number' | 'integer'
  choices?: { label: string; value: Scalar }[]
  coverage?: { total: number; covered: number; historical: number; ambiguous: number; uniformMember: boolean; originalContract?: string; previousContract?: string }
  unit?: string; time?: boolean; history?: boolean; reference?: PropertyReferenceMapping; referenceAt?: string
}
export type Clause = {
  member?: Member; operator: string; value?: Scalar; alias?: string; valueType?: string; shorthand?: boolean
}
export type Draft = {
  confirmation?: Definition['confirmation']
  responsible?: Partial<ObjectId>; effectiveFrom?: number; effectiveUntil?: number
  subjectMinimum?: number; outputLabel?: string; data?: boolean; metric?: Metric; boundary?: Boundary; limits?: 'floor' | 'ceiling' | 'between'
  name: string; type?: string; id?: string; members?: Link; operation?: Operation; relation?: Link
  filters: Clause[]; conditions: Clause[]; timing?: TimingDraft; assessment?: Assessment; requirementRef?: string
}
// 与目标定义和公共表达式编译器的校验边界一致。名称、输入数量和表达式节点各有独立限制。
export const maxNameLength = 128
export const maxDurationCases = 32
const maxInputs = 128
const maxExpressionNodes = 128
const comparisonNodes = 3
const groupNodes = 1
export const maxComparisons = Math.floor((maxExpressionNodes - groupNodes) / comparisonNodes)
const minutesPerDay = 24 * 60
const maxDurationMinutes = 366 * minutesPerDay
export const newDraft = (): Draft => ({ name: '', filters: [], conditions: [] })
export type Intent = 'current' | 'perPeriod' | 'perOccurrence' | 'useData'

export function intentOf(draft: Draft): Intent | undefined {
  return draft.data ? 'useData' : draft.timing?.type || (draft.operation || draft.data === false ? 'current' : undefined)
}

// 意图只决定句子结构。范围、适用条件和跟进人保留，失去语义的履行条件不会带到另一种要求。
export function selectIntent(draft: Draft, intent: Intent, zone: string): Draft {
  if (intentOf(draft) === intent) return draft
  const { type, id, name, members, responsible, effectiveFrom, effectiveUntil } = draft
  const data = intent === 'useData'
  const next = { ...newDraft(), confirmation: draft.confirmation, type, id, name, members, responsible, effectiveFrom, effectiveUntil, data,
    filters: data ? [] : draft.filters }
  if (intent === 'perPeriod' || intent === 'perOccurrence') {
    const periodic = intent === 'perPeriod'
    next.operation = periodic ? 'condition' : 'exists'
    next.timing = { type: intent, minutes: periodic ? 1 : 60, cases: [], pending: [], zone, period: periodic ? 'day' : 'month' }
    next.assessment = { minimum: 100, groupBy: 'root' }
  }
  return next
}

export function durationUnits(minutes: number | undefined) {
  return minutes && minutes % 60 === 0 ? ['minutes', 'hours'] : ['minutes']
}

export const linkKey = (link: Link) => JSON.stringify([link.targetType, link.relation, !!link.reverse])
export const memberKey = (member: Member) => JSON.stringify([member.objectType, member.providerId, member.kind,
  member.contract ? ['contract', member.contract] : member.memberId])

export function usable(field: Field, history = false) {
  if (history && !field.history) return false
  const coverage = field.coverage
  return !coverage || !coverage.ambiguous && (history ? coverage.historical : coverage.covered) === coverage.total
}

// 只允许和起算时间来自同一对象、同一来源且有时点声明的引用。不能用当前归属替代。
export function assessmentFields(fields: Field[], clock?: TimingDraft) {
  const start = clock?.startedAt
  if (clock?.type !== 'perOccurrence' || !start || start.kind !== 'property') return []
  return fields.filter(f => f.member.kind === 'property' && !!f.reference?.targetType && f.referenceAt === start.memberId &&
    f.member.providerId === start.providerId && f.member.objectType === start.objectType && f.coverage?.uniformMember && usable(f))
}

export function evidenceFields(fields: Field[], draft: Draft) {
  const time = draft.timing?.fulfilledAt
  const type = draft.members?.targetType || draft.type
  if (!type || draft.operation !== 'exists' || draft.timing?.type !== 'perOccurrence' || time?.kind !== 'property') return []
  return fields.filter(f => f.member.kind === 'property' && f.reference?.targetType === type &&
    f.member.providerId === time.providerId && f.member.objectType === time.objectType &&
    f.member.memberId !== time.memberId && (!f.referenceAt || f.referenceAt === time.memberId) &&
    (!f.coverage || f.coverage.uniformMember) && usable(f))
}

function input(alias: string, selection: Member): Input {
  const { contract, ...member } = selection
  return { alias, member, ...(contract && { contract }), arguments: {} }
}

function selection(field: Input): Member {
  return field.contract ? { ...field.member, contract: field.contract } : field.member
}
export const fieldOf = (fields: Field[], row: Clause) => fields.find(f => row.member && memberKey(f.member) === memberKey(row.member))
export const isMinuteField = (field: Field) => !field.time && !field.choices &&
  ['number', 'integer'].includes(field.kind) && field.unit === 'minutes'
export const operators = (field?: Field) => field && !field.choices && ['number', 'integer'].includes(field.kind)
  ? ['eq', 'ne', 'ge', 'le', 'gt', 'lt'] : ['eq', 'ne']

export function literal(row: Clause, field: Field): Literal | undefined {
  const { value, operator } = row
  if (value == null || !operators(field).includes(operator)) return
  if (field.choices && !field.choices.some(choice => choice.value === value)) return
  const numeric = field.kind === 'number' || field.kind === 'integer'
  if (numeric) {
    if (!['string', 'number'].includes(typeof value) || !Number.isFinite(Number(value)) ||
        !/^-?\d+(\.\d+)?$/.test(String(value)) || String(value).length > 64 ||
        (field.kind === 'integer' && !/^-?\d+$/.test(String(value)))) return
  } else if (typeof value !== field.kind || (typeof value === 'string' && (!value.trim() || value.length > 512))) return
  const valueType = field.kind === 'string' || field.kind === 'boolean' ? field.kind : 'decimal'
  if (row.valueType && row.valueType !== valueType) return
  return { type: 'literal', valueType, value }
}

function comparisons(rows: Clause[], fields: Field[], type: string | undefined,
                     bind: (field: Field, alias?: string) => string, sample?: Input): Expression | undefined {
  const operands: ExpressionNode[] = []
  for (const row of rows) {
    const field = fieldOf(fields, row)
    if (!field || !usable(field) || field.member.objectType !== type || sample && memberKey(field.member) !== memberKey(selection(sample))) return
    const right = literal(row, field)
    if (!right) return
    const left: ExpressionNode = { type: 'reference', id: sample?.alias || bind(field, row.alias), path: [] }
    operands.push(row.shorthand && right.value === true && row.operator === 'eq' ? left
      : { type: 'binary', operator: row.operator, left, right })
  }
  if (operands.reduce((size, node) => size + (node.type === 'reference' ? 1 : comparisonNodes), groupNodes) > maxExpressionNodes) return
  if (operands.length) return { version: 1, root: operands.length === 1 ? operands[0] : { type: 'logical', operator: 'and', operands } }
}

export type FactRequest = {
  subject: ObjectId & { members?: Link }; relation?: Link; applicableWhen?: Expression; subjectInputs?: Input[]
}

// 发现和保存共用一套适用条件，未完成的句子不能替代原范围。
export function factRequest(draft: Draft, base: Field[]): FactRequest | undefined {
  const { type, id, members, filters } = draft
  if (!type || !id) return
  const subject = { type, id, members }
  if (!filters.length) return { subject }
  const subjectInputs: Input[] = []
  const applicableWhen = comparisons(filters, base, members?.targetType || type, field => {
    const existing = subjectInputs.find(row => memberKey(selection(row)) === memberKey(field.member))
    if (existing) return existing.alias
    const alias = 'filter' + (subjectInputs.length + 1)
    subjectInputs.push(input(alias, field.member))
    return alias
  })
  if (applicableWhen) return { subject, applicableWhen, subjectInputs }
}

export function buildDefinition(draft: Draft, subjectFields: Field[], relatedFields: Field[], exceptionFields: Field[] = [], filterFields = subjectFields): Definition | undefined {
  const definition = build(draft, subjectFields, relatedFields, exceptionFields, filterFields)
  if (definition && draft.confirmation && (draft.timing || draft.requirementRef || draft.metric && draft.metric.cycle !== 'current'))
    definition.confirmation = draft.confirmation
  return definition
}

function build(draft: Draft, subjectFields: Field[], relatedFields: Field[], exceptionFields: Field[], filterFields: Field[]): Definition | undefined {
  const { name, type, id, members, operation, relation, filters, conditions, timing: clock, assessment } = draft
  const { responsible, effectiveFrom, effectiveUntil, metric, boundary } = draft
  if (!responsible && (effectiveFrom != null || effectiveUntil != null) ||
    responsible && (!responsible.id || !responsible.type) ||
    effectiveFrom != null && effectiveUntil != null && effectiveUntil <= effectiveFrom) return
  const commitment = responsible ? { responsible: responsible as ObjectId, effectiveFrom, effectiveUntil } : undefined
  if (draft.data) {
    if (!name.trim() || name.length > maxNameLength || !commitment || !type || !id || filters.length ||
        !metric || !boundary || !metric.output ||
        metric.template && (!metric.template.templateId || !metric.template.version || !!metric.series ||
          metric.template.revision != null && (!Number.isSafeInteger(metric.template.revision) || metric.template.revision <= 0)) || (!metric.source && !!members !== !!metric.series) ||
        (metric.source ? !metric.source.providerId || !metric.source.memberId || !metric.source.revision ||
          !['members', 'distribution', 'overall'].includes(metric.source.form) || !!metric.series || !!metric.template ||
          metric.combine && (metric.source.form !== 'members' || !metric.previous || metric.cycle === 'current' || boundary.subjectMinimum != null) ||
          metric.target != null || metric.configId != null || metric.dataVersion != null ||
          metric.cycle !== 'current' && !metric.previous ||
          (metric.source.form === 'overall' || metric.combine) !== (boundary.groupBy === 'root') ||
          !members && metric.source.form !== 'overall' ||
          metric.source.form === 'distribution' && boundary.subjectMinimum == null :
        (metric.series ? !metric.series.templateId || !metric.series.signature || !metric.series.version ||
          metric.target != null || metric.configId != null || metric.dataVersion != null || metric.combine ||
          metric.cycle !== 'current' && !metric.previous || boundary.groupBy === 'root' && !metric.previous
          : !metric.target?.type || !metric.target.id || !metric.dataVersion || !metric.configId || boundary.groupBy !== 'root')) ||
        !validShare(boundary.subjectMinimum) || boundary.groupBy !== 'subject' && boundary.subjectMinimum != null ||
        !['day', 'month', 'quarter', 'current'].includes(metric.cycle) ||
        (metric.cycle === 'current' ? metric.combine || metric.previous || metric.zone : !metric.zone) || metric.combine && !metric.previous || clock || operation || assessment || draft.requirementRef) return
    const { lower, upper } = boundary
    if (!['root', 'subject'].includes(boundary.groupBy) || !boundary.unit?.trim() || lower == null && upper == null || lower != null && upper != null && lower > upper ||
        draft.limits === 'between' && (lower == null || upper == null) ||
        lower != null && !Number.isFinite(lower) || upper != null && !Number.isFinite(upper)) return
    return { name: name.trim(), subject: { type, id, members }, metric, assessment: boundary, commitment }
  }
  if (!name.trim() || name.length > maxNameLength || !validShare(draft.subjectMinimum)
    || assessment && (assessment.minimum == null || !validShare(assessment.minimum))
    || draft.subjectMinimum != null && (!members || clock && assessment?.groupBy !== 'subject' || draft.requirementRef)) return
  if (draft.requirementRef && assessment) {
    if (assessment.subjectMinimum != null && (assessment.groupBy !== 'subject' || !validShare(assessment.subjectMinimum))) return
    return { name: name.trim(), ...(commitment && { commitment }), requirementRef: draft.requirementRef, assessment }
  }
  const scalar = operation === 'condition'
  const periodic = clock?.type === 'perPeriod'
  const subjectType = members?.targetType || type
  if (!operation || !type || !id || (scalar ? !conditions.length && !periodic || relation : !relation)) return
  const subjectInputs: Input[] = []
  const candidateInputs: Input[] = []
  const exceptionInputs: Input[] = []
  const clauses = [...filters, ...conditions, ...(clock?.pending || []), ...(clock?.exemption?.when || []),
    ...(clock?.cases || []).flatMap(row => row.when)]
  const aliases = new Set([...clauses.map(row => row.alias).filter(Boolean), ...Object.values(clock?.timeAliases || {})])
  let index = 0
  const bindings = {
    subject: { inputs: subjectInputs, fields: subjectFields, type: subjectType },
    target: { inputs: candidateInputs, fields: relatedFields, type: relation?.targetType },
    exception: { inputs: exceptionInputs, fields: exceptionFields, type: clock?.exemption?.relation?.targetType },
  }
  type Side = keyof typeof bindings
  function bind(side: Side, field: Field, alias?: string) {
    const { inputs } = bindings[side]
    const existing = inputs.find(item => memberKey(selection(item)) === memberKey(field.member))
    if (existing) return existing.alias
    if (!alias) {
      do { alias = 'fact' + ++index } while (aliases.has(alias))
    }
    aliases.add(alias)
    inputs.push(input(alias, field.member))
    return alias
  }
  function time(side: Side, member?: Member) {
    const source = bindings[side]
    const field = member && source.fields.find(f => usable(f) && f.time && memberKey(f.member) === memberKey(member))
    return field && field.member.objectType === source.type ? bind(side, field, clock?.timeAliases?.[side + memberKey(field.member)]) : undefined
  }
  function expression(rows: Clause[], side: Side, sample?: Input): Expression | undefined {
    const source = bindings[side]
    return comparisons(rows, source.fields, source.type, (field, alias) => bind(side, field, alias), sample)
  }
  const applicableWhen = comparisons(filters, filterFields, subjectType, (field, alias) => bind('subject', field, alias))
  if (filters.length && !applicableWhen) return
  let timing: Timing | undefined
  if (clock) {
    if (periodic !== scalar || !clock.zone || clock.cases.length > maxDurationCases) return
    const valid = (n?: number): n is number => !!n && Number.isInteger(n) && n > 0 && n <= maxDurationMinutes && (!periodic || minutesPerDay % n === 0)
    const duration: Timing['duration'] = {}
    if (clock.byDeadline || clock.dueAt) {
      if (periodic || clock.field || clock.byField || clock.cases.length || !clock.dueAt) return
    } else if (clock.byField || clock.field) {
      const field = subjectFields.find(f => clock.field && memberKey(f.member) === memberKey(clock.field))
      if (!field || !usable(field) || !isMinuteField(field) || field.member.objectType !== subjectType || clock.cases.length) return
      duration.field = bind('subject', field, clock.timeAliases?.['subject' + memberKey(field.member)])
    } else if (clock.cases.length) {
      duration.cases = []
      for (const row of clock.cases) {
        const when = expression(row.when, 'subject')
        if (!when || !valid(row.minutes) || duration.cases.some(c => JSON.stringify(c.when) === JSON.stringify(when))) return
        duration.cases.push({ when, minutes: row.minutes })
      }
    } else if (valid(clock.minutes)) duration.minutes = clock.minutes
    else return
    timing = { type: clock.type, zone: clock.zone, period: clock.period, duration: clock.dueAt ? undefined : duration }
    if (periodic) {
      const field = subjectFields.find(f => usable(f, true) && clock.sample && memberKey(f.member) === memberKey(clock.sample))
      if (!field || field.member.objectType !== subjectType) return
      timing.sample = input('observation', field.member)
      timing.activeFrom = time('subject', clock.activeFrom)
      timing.activeUntil = time('subject', clock.activeUntil)
      if (clock.activeFrom && !timing.activeFrom || clock.activeUntil && !timing.activeUntil ||
        timing.activeFrom && timing.activeFrom === timing.activeUntil) return
      if (clock.exemption) {
        const { relation: link, when: rows } = clock.exemption
        const start = time('exception', clock.exemption.start)
        const end = time('exception', clock.exemption.end)
        const when = expression(rows, 'exception')
        if (!link || !start || !end || start === end || rows.length && !when) return
        timing.exemption = { relation: link, inputs: exceptionInputs, start, end, when }
      }
    } else {
      timing.startedAt = time('subject', clock.startedAt)
      if (clock.dueAt) {
        timing.dueAt = time('subject', clock.dueAt)
        if (!timing.dueAt || timing.dueAt === timing.startedAt) return
      }
      timing.fulfilledAt = time('target', clock.fulfilledAt)
      if (!timing.startedAt || !timing.fulfilledAt) return
      if (clock.pending.length) {
        timing.pendingWhen = expression(clock.pending, 'target')
        if (!conditions.length || !timing.pendingWhen || operation !== 'exists') return
      }
    }
  }
  let evidenceFor: string | undefined
  if (clock?.evidenceFor) {
    const member = clock.evidenceFor
    const field = evidenceFields(relatedFields, draft).find(f => memberKey(f.member) === memberKey(member))
    if (!field) return
    evidenceFor = bind('target', field, clock.timeAliases?.['target' + memberKey(member)])
  }
  let assessedBy: NonNullable<Definition['requirement']>['assessedBy']
  if (clock?.assessedBy) {
    const { member, targetType } = clock.assessedBy
    const field = assessmentFields(subjectFields, clock).find(f => memberKey(f.member) === memberKey(member))
    if (!field || field.reference?.targetType !== targetType || assessment?.groupBy !== 'root' || assessment.minimum == null) return
    assessedBy = { alias: bind('subject', field, clock.timeAliases?.['subject' + memberKey(member)]), targetType }
    if (clock.assessedBy.population) {
      const { members, unit, from, until } = clock.assessedBy.population
      if (!unit || !from || !until || [unit, from, until].some(m => m.objectType !== members.targetType) ||
          new Set([unit, from, until].map(memberKey)).size !== 3) return
      const field = (alias: string, member: Member) => ({ alias, member, ...(member.contract && { contract: member.contract }) })
      assessedBy.population = { scope: { type, id, members }, unit: field('unit', unit), from: field('from', from), until: field('until', until) }
    }
  }
  const condition = expression(conditions, scalar ? 'subject' : 'target', timing?.sample)
  if (conditions.length && !condition || subjectInputs.length + candidateInputs.length > maxInputs) return
  return { name: name.trim(), ...(commitment && { commitment }), subject: { type, id, members },
    assessment: draft.subjectMinimum == null ? assessment : { ...assessment, groupBy: 'subject', subjectMinimum: draft.subjectMinimum },
    requirement: { operation, relation, ...(evidenceFor && { evidenceFor }), ...(assessedBy && { assessedBy }), subjectInputs, candidateInputs, applicableWhen, condition, timing } }
}

// Only open the exact, reversible subset of the shared expression protocol.
export function readDraft(definition: Definition): Draft | undefined {
  const draft = restore(definition)
  if (draft && definition.confirmation) draft.confirmation = definition.confirmation
  return draft
}

function restore(definition: Definition): Draft | undefined {
  const { name, subject, requirement: rule, metric, assessment, commitment } = definition
  if (metric && subject && !rule && !definition.requirementRef &&
      (metric.source || (subject.members ? metric.series : !metric.series && metric.target && metric.dataVersion)) &&
      commitment && assessment && assessment.minimum == null && 'unit' in assessment && assessment.unit &&
      ['day', 'month', 'quarter', 'current'].includes(metric.cycle) &&
      !(metric as Metric & { condition?: unknown }).condition && (assessment.lower != null || assessment.upper != null)) {
    return { ...newDraft(), ...commitment, name, type: subject.type, id: subject.id, members: subject.members ?? undefined, data: true, metric,
      boundary: assessment, limits: assessment.lower == null ? 'ceiling' : assessment.upper == null ? 'floor' : 'between' }
  }
  if (assessment && assessment.minimum == null && (assessment.subjectMinimum == null || !rule || !subject?.members)) return
  if (definition.requirementRef && definition.assessment && !rule && !definition.metric && !subject) {
    return { ...newDraft(), ...commitment, name, requirementRef: definition.requirementRef, assessment: assessment as Assessment }
  }
  if (!subject?.id || !subject.type || !rule || definition.metric || definition.requirementRef) return
  const { operation, relation } = rule
  const subjectInputs = rule.subjectInputs ?? []
  const candidateInputs = rule.candidateInputs ?? []
  const scalar = operation === 'condition'
  if (!['condition', 'exists', 'notExists'].includes(operation) || (scalar ? relation || !rule.condition && !rule.timing : !relation)) return
  const inputs = [...subjectInputs, ...candidateInputs]
  if (new Set(inputs.map(i => i.alias)).size !== inputs.length) return
  const used = new Set<string>()
  for (const group of [subjectInputs, candidateInputs]) {
    if (new Set(group.map(i => memberKey(selection(i)))).size !== group.length) return
  }
  function clauses(expr: Expression | undefined, bindings: Input[], type?: string): Clause[] | undefined {
    if (!expr) return []
    if (expr.version !== 1 || !expr.root) return
    const root = expr.root
    if (root.type === 'logical' && (root.operator !== 'and' || root.operands.length < 2)) return
    const rows: Clause[] = []
    for (const node of root.type === 'logical' ? root.operands : [root]) {
      const ref = node.type === 'binary' ? node.left : node
      if (ref?.type !== 'reference' || ref.path?.length) return
      const input = bindings.find(i => i.alias === ref.id)
      if (!input || Object.keys(input.arguments ?? {}).length) return
      const { alias } = input
      const member = selection(input)
      if (member.objectId != null || member.objectType !== type || !['property', 'query'].includes(member.kind)) return
      used.add(alias)
      if (node.type === 'reference') {
        rows.push({ member, alias, operator: 'eq', value: true, valueType: 'boolean', shorthand: true })
      } else if (node.type === 'binary') {
        const { operator, right } = node
        if (!['eq', 'ne', 'gt', 'ge', 'lt', 'le'].includes(operator) || right?.type !== 'literal' ||
            !['boolean', 'string', 'decimal'].includes(right.valueType)) return
        if (typeof right.value !== 'boolean' && typeof right.value !== 'number' && typeof right.value !== 'string') return
        rows.push({ member, alias, operator, value: right.value, valueType: right.valueType })
      } else return
    }
    return rows
  }
  const type = subject.members?.targetType || subject.type
  const filters = clauses(rule.applicableWhen, subjectInputs, type)
  const clock = rule.timing
  if (rule.evidenceFor && (clock?.type !== 'perOccurrence' || rule.operation !== 'exists')) return
  if (rule.assessedBy && (clock?.type !== 'perOccurrence' || assessment?.groupBy !== 'root' || assessment.minimum == null)) return
  let timing: TimingDraft | undefined
  if (clock) {
    if (!['day', 'month'].includes(clock.period) ||
      !['perPeriod', 'perOccurrence'].includes(clock.type) || (clock.type === 'perPeriod') !== scalar) return
    const timeAliases: Record<string, string> = {}
    const lookup = (alias: string | undefined, group: Input[]) => {
      const field = group.find(i => i.alias === alias)
      if (!field || Object.keys(field.arguments ?? {}).length || field.member.objectId) return
      used.add(field.alias)
      const side = group === subjectInputs ? 'subject' : group === candidateInputs ? 'target' : 'exception'
      timeAliases[side + memberKey(selection(field))] = field.alias
      return selection(field)
    }
    const pending = clauses(clock.pendingWhen, candidateInputs, relation?.targetType)
    if (!pending) return
    if (!!clock.dueAt === !!clock.duration) return
    timing = { timeAliases, byDeadline: !!clock.dueAt, dueAt: lookup(clock.dueAt, subjectInputs), byField: !!clock.duration?.field, field: lookup(clock.duration?.field, subjectInputs), type: clock.type, zone: clock.zone, period: clock.period, minutes: clock.duration?.minutes,
      cases: [], pending, startedAt: lookup(clock.startedAt, subjectInputs), fulfilledAt: lookup(clock.fulfilledAt, candidateInputs),
      sample: clock.sample && selection(clock.sample), activeFrom: lookup(clock.activeFrom, subjectInputs), activeUntil: lookup(clock.activeUntil, subjectInputs) }
    if (rule.evidenceFor) {
      const member = lookup(rule.evidenceFor, candidateInputs)
      if (!member || member.kind !== 'property' || member.objectType !== rule.relation?.targetType) return
      timing.evidenceFor = member
    }
    if (rule.assessedBy) {
      const member = lookup(rule.assessedBy.alias, subjectInputs)
      if (!member || member.kind !== 'property' || member.objectType !== type || !rule.assessedBy.targetType) return
      timing.assessedBy = { member, targetType: rule.assessedBy.targetType }
      const roster = rule.assessedBy.population
      if (roster) {
        if (roster.scope.id !== subject.id || roster.scope.type !== subject.type) return
        const restore = (field: Input) => ({ ...field.member, ...(field.contract && { contract: field.contract }) })
        timing.assessedBy.population = { members: roster.scope.members, unit: restore(roster.unit), from: restore(roster.from), until: restore(roster.until) }
      }
    }
    if (clock.dueAt && !timing.dueAt || clock.duration?.field && !timing.field) return
    if (clock.sample && (clock.sample.alias !== 'observation' || Object.keys(clock.sample.arguments ?? {}).length)) return
    for (const branch of clock.duration?.cases ?? []) {
      const when = clauses(branch.when, subjectInputs, type)
      if (!when?.length) return
      timing.cases.push({ when, minutes: branch.minutes })
    }
    if (clock.exemption) {
      const { relation, inputs: extra, start, end } = clock.exemption
      const when = clauses(clock.exemption.when, extra, relation.targetType)
      if (!when) return
      timing.exemption = { relation, when, start: lookup(start, extra), end: lookup(end, extra) }
      inputs.push(...extra)
    }
  }
  const conditions = clauses(rule.condition, clock?.sample ? [clock.sample] : scalar ? subjectInputs : candidateInputs,
    scalar ? type : relation?.targetType)
  if (clock?.sample) used.delete(clock.sample.alias)
  if (!filters || !conditions || used.size !== inputs.length) return
  return { ...commitment, name, type: subject.type, id: subject.id, members: subject.members ?? undefined, operation,
    relation: relation ?? undefined, filters, conditions, timing, subjectMinimum: assessment?.subjectMinimum ?? undefined,
    assessment: assessment?.minimum == null ? undefined : { groupBy: assessment.groupBy, minimum: assessment.minimum } }
}

export function outcome(value: Pick<Summary, 'verdict' | 'enabled' | 'violated' | 'uncertain' | 'satisfied' | 'problem' | 'phase'>) {
  if (!value.enabled) return 'disabled'
  if (value.problem) return value.problem
  if (value.phase === 'pending') return 'unconfirmed'
  if (value.verdict) return ({ achieved: 'met', missed: 'gaps', undecided: 'unconfirmed', notApplicable: 'none' } as const)[value.verdict]
  if (value.violated) return 'gaps'
  if (value.uncertain) return 'unconfirmed'
  return value.satisfied ? 'met' : 'none'
}

export function explain(item: Pick<Item, 'status' | 'reason' | 'witness'> & { dependencies?: ObjectId[]; candidates?: boolean; timeline?: Item['timeline'] }, operation?: Operation) {
  if (item.status === 'excluded' || item.status === 'pending') return item.status
  if (item.status === 'unknown') return item.reason === 'incomplete' ? 'incomplete' : 'missingEvidence'
  if (operation === 'notExists') return item.witness ? 'prohibited' : 'absent'
  if (operation === 'exists') {
    const candidates = item.candidates ?? item.timeline?.handling?.length ?? item.dependencies?.length
    return item.witness ? 'found' : candidates ? 'noQualified' : 'notFound'
  }
  return item.status === 'violated' ? 'unmet' : 'meets'
}

export const colors: Record<string, string> = {
  disabled: 'default', met: 'success', satisfied: 'success', gaps: 'error', violated: 'error',
  unknown: 'warning', unconfirmed: 'warning', accessDenied: 'warning', sourceUnavailable: 'warning', scopeLimited: 'warning', noPeriodProof: 'warning', sourceChanged: 'warning', unsupportedOutput: 'warning',
}
