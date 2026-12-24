import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { fieldOption } from './catalog'
import { messages } from './messages'
import { evidenceFields, assessmentFields, intentOf, selectIntent, linkKey, memberKey, newDraft, type Draft, type Operation } from './model'
import type { Editor } from './useGoalEditor'
import type GoalWord from './GoalWord.vue'
import dayjs from 'dayjs'

export function useGoalSentence(props: { value: Draft; editor: Editor }, emit: (event: 'update:value', value: Draft) => void) {
  const { t } = useI18n({ useScope: 'local', messages })
  const instance = ref<InstanceType<typeof GoalWord>>()
  const relation = ref<InstanceType<typeof GoalWord>>()
  const modes = computed(() => ([
    ['exists', 'LinkOutlined'], ['notExists', 'StopOutlined'], ['condition', 'CheckSquareOutlined'],
  ] as const).filter(([value]) => value === 'condition' ? props.editor.subjectFields.length : props.editor.relations.length).map(([value, icon]) => ({ value, icon, label: t(value), description: t(value + 'Hint') })))
  const options = (values: string[]) => values.map(value => ({ value, label: t(value) }))
  const finishOptions = computed(() => props.editor.fields.filter(f => f.time).map(f => fieldOption(f, t)))
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const asDate = (time?: number) => time == null ? undefined : dayjs(time)
  const intent = computed(() => intentOf(props.value))
  const describing = computed(() => !!intent.value && intent.value !== 'useData')
  const intents = computed(() => {
    const choices = [
      ['current', 'current', 'CheckSquareOutlined'], ['perPeriod', 'repeatIntent', 'FieldTimeOutlined'],
      ['perOccurrence', 'deadlineIntent', 'ScheduleOutlined'], ['useData', 'useData', 'LineChartOutlined'],
    ] as const
    return choices.map(([value, key, icon]) => ({
      value, icon, label: t(key), description: t(key + 'Hint'),
      disabled: value === 'useData' ? props.value.filters.length > 0 : !props.editor.timingModes.includes(value),
    }))
  })
  function choose(key: string) {
    const selected = intents.value.find(choice => choice.value === key && !choice.disabled)
    if (selected) emit('update:value', selectIntent(props.value, selected.value, localZone))
  }
  const origin = computed(() => props.editor.original?.requirement?.timing)
  const durationLabel = computed(() => {
    const clock = origin.value
    if (!clock) return ''
    if (clock.dueAt) return t('dueField')
    const time = (n: number) => n % 60 === 0 ? n / 60 + ' ' + t('hours') : n + ' ' + t('minutes')
    const duration = clock.duration
    return duration?.minutes ? time(duration.minutes) : duration?.cases?.length
      ? t('byCases') + ' · ' + [...new Set(duration.cases.map(row => time(row.minutes)))].join(' / ') : t('fromField')
  })
  const canGroup = computed(() => (props.value.members || props.editor.original?.subject?.members)
    && (props.value.timing || origin.value)?.type === 'perPeriod')
  const groupChoices = computed(() => [
    { value: 'root', label: t((props.value.timing || origin.value)?.type === 'perPeriod' ? 'allSlots' : 'dueRecords') },
    { value: 'subject', label: t('subjectGroup') },
  ])
  const roster = computed(() => props.value.timing?.assessedBy?.population)
  const rosterOptions = computed(() => [{ value: 'reported', label: t('reportedUnits') }, ...props.editor.scopes])
  const rosterUnits = computed(() => props.editor.population.units.map(f => ({ value: memberKey(f.member), label: f.name })))
  const rosterEnds = computed(() => props.editor.population.times.filter(f => f.member.providerId === roster.value?.unit?.providerId
    && f.member.memberId !== roster.value?.from?.memberId).map(f => ({ value: memberKey(f.member), label: f.name })))
  function updatePopulation(population: typeof roster.value) {
    const timing = props.value.timing
    if (timing?.assessedBy) patch({ timing: { ...timing, assessedBy: { ...timing.assessedBy, population } } })
  }
  function setRoster(key: string) {
    const members = props.editor.scopes.find(item => item.value === key)?.link
    updatePopulation(members && { members })
  }
  function setUnit(key: string) {
    const field = props.editor.population.units.find(f => memberKey(f.member) === key)
    const from = props.editor.population.times.find(f => f.member.providerId === field?.member.providerId && f.member.memberId === field?.referenceAt)
    if (field && from && roster.value) updatePopulation({ members: roster.value.members, unit: field.member, from: from.member })
  }
  function setUntil(key: string) {
    if (roster.value) updatePopulation({ ...roster.value, until: props.editor.population.times.find(f => memberKey(f.member) === key)?.member })
  }
  const assessed = computed(() => assessmentFields(props.editor.subjectFields, props.value.timing))
  const assessedOptions = computed(() => assessed.value.map(f => ({
    value: memberKey(f.member), label: t('byAssessed', { name: f.name }), icon: f.icon,
  })))
  function setAssessed(key: string) {
    const timing = props.value.timing
    const field = assessed.value.find(f => memberKey(f.member) === key)
    if (!timing || key !== 'root' && !field?.reference) return
    patch({ timing: { ...timing, assessedBy: field?.reference ? { member: field.member, targetType: field.reference.targetType } : undefined } })
  }
  const canShare = computed(() => {
    const { members, data, boundary, timing, assessment, operation } = props.value
    if (props.value.requirementRef) return !!canGroup.value && assessment?.groupBy === 'subject'
    return !!members && (data ? boundary?.groupBy === 'subject' : !!operation && (!timing || assessment?.groupBy === 'subject'))
  })
  const share = computed(() => props.value.data ? props.value.boundary?.subjectMinimum
    : props.value.requirementRef ? props.value.assessment?.subjectMinimum : props.value.subjectMinimum)
  function setShare(n?: number) {
    if (props.value.data && props.value.boundary) patch({ boundary: { ...props.value.boundary, subjectMinimum: n } })
    else if (props.value.requirementRef && props.value.assessment) patch({ assessment: { ...props.value.assessment, subjectMinimum: n } })
    else patch({ subjectMinimum: n })
  }
  const zones = computed(() => {
    const intl = Intl as typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] }
    return [...new Set([props.value.timing?.zone || props.value.metric?.zone || localZone, 'UTC', ...(intl.supportedValuesOf?.('timeZone') || [])])]
      .map(value => ({ value, label: value.replaceAll('_', ' ') }))
  })
  function group(value: string) {
    if (props.value.assessment) patch({ assessment: { minimum: props.value.assessment.minimum, groupBy: value === 'root' ? 'root' : 'subject' } })
  }
  function setPeriod(value: string) {
    if (props.value.timing) patch({ timing: { ...props.value.timing, period: value === 'day' ? 'day' : 'month' } })
  }
  const links = computed(() => evidenceFields(props.editor.fields, props.value))
  const proofOptions = computed(() => [{ value: 'shared', label: t('sharedEvidence') },
    ...links.value.map(f => ({ value: memberKey(f.member), label: t('uniqueEvidence', { name: f.name }) }))])
  function chooseProof(key: string) {
    if (props.value.timing) patch({ timing: { ...props.value.timing,
      evidenceFor: links.value.find(f => memberKey(f.member) === key)?.member } })
  }
  function setFinish(key: string) {
    if (props.value.timing) patch({ timing: { ...props.value.timing,
      evidenceFor: undefined, fulfilledAt: props.editor.fields.find(f => memberKey(f.member) === key)?.member } })
  }
  const direct = computed(() => props.value.operation === 'condition')
  const type = computed(() => props.editor.types.find(item => item.value === props.value.type))
  const scopeKey = computed(() => props.value.members ? linkKey(props.value.members) : 'self')
  const scopeOptions = computed(() => [
    { value: 'self', label: t('self'), icon: 'AimOutlined' },
    ...props.editor.scopes.map(item => {
      const repeated = props.editor.scopes.some(other => other !== item && other.target === item.target)
      const label = props.value.data ? item.name + ' · ' + item.target : t('each', { target: item.target })
      return { ...item, label: repeated && !props.value.data ? label + ' · ' + item.name : label, description: item.name }
    }),
  ])
  const ready = computed(() => props.value.id && type.value && scopeOptions.value.some(item => item.value === scopeKey.value))
  const relationOptions = computed(() => props.editor.relations.map(item => ({
    ...item, label: props.editor.relations.some(other => other !== item && other.name === item.name) ? item.label : item.name,
    description: item.target,
  })))
  function patch(change: Partial<Draft>) {
    const next = { ...props.value, ...change }
    if (!next.assessment && next.timing?.assessedBy) next.timing = { ...next.timing, assessedBy: undefined }
    if ((next.timing && next.assessment?.groupBy !== 'subject') || !next.operation) next.subjectMinimum = undefined
    if (next.timing && (!next.conditions.length || next.operation !== 'exists') && next.timing.pending.length) {
      next.timing = { ...next.timing, pending: [] }
    }
    emit('update:value', next)
  }
  async function setType(type: string) {
    emit('update:value', { ...newDraft(), confirmation: props.value.confirmation, type, name: props.value.name })
    await nextTick()
    instance.value?.edit()
  }
  function setObject(id: string) {
    if (props.value.id && props.value.id !== id) {
      emit('update:value', { ...newDraft(), confirmation: props.value.confirmation, name: props.value.name, type: props.value.type, id })
    } else if (!props.value.id) patch({ id })
    props.editor.search()
  }
  function setScope(key: string) {
    const members = props.editor.scopes.find(item => item.value === key)?.link
    if (key === scopeKey.value) return
    const { type, id, name, data, responsible, effectiveFrom, effectiveUntil } = props.value
    emit('update:value', { ...newDraft(), confirmation: props.value.confirmation, type, id, name, data, members, responsible, effectiveFrom, effectiveUntil })
  }
  async function setOperation(key: string) {
    const operation: Operation | undefined = modes.value.find(option => option.value === key)?.value
    if (!operation) return
    if (operation === 'condition' || direct.value) {
      patch({ operation, relation: undefined, conditions: operation === 'condition' ? [{ operator: 'eq' }] : [] })
    } else if (operation !== 'exists' && props.value.timing) {
      patch({ operation, timing: { ...props.value.timing, evidenceFor: undefined, pending: [] } })
    } else patch({ operation })
    if (operation !== 'condition' && !props.value.relation) {
      await nextTick()
      relation.value?.edit()
    }
  }
  function setRelation(key: string) {
    const relation = props.editor.relations.find(item => item.value === key)?.link
    if (props.value.timing && (!props.value.relation || key !== linkKey(props.value.relation))) {
      patch({ relation, conditions: [], timing: { ...props.value.timing, fulfilledAt: undefined, evidenceFor: undefined, pending: [] } })
      return
    }
    patch({ relation, conditions: props.value.relation && key === linkKey(props.value.relation) ? props.value.conditions : [] })
  }
  return { t, instance, relation, modes, options, finishOptions, localZone, asDate,
    intent, describing, intents, choose, origin, durationLabel, canGroup, groupChoices,
    roster, rosterOptions, rosterUnits, rosterEnds, setRoster, setUnit, setUntil, assessedOptions,
    setAssessed, canShare, share, setShare, zones, group, setPeriod, links,
    proofOptions, chooseProof, setFinish, direct, type, scopeKey, scopeOptions, ready,
    relationOptions, patch, setType, setObject, setScope, setOperation, setRelation }
}
