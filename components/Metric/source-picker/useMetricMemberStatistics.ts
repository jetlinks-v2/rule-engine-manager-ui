import { computed, onScopeDispose, ref, watch, type Ref, type ShallowRef } from 'vue'
import type { MetricInputMapping, MetricScopeStatistics, MetricSourceRequest, MetricSourceSelection, MetricStatisticsCapability } from '../types'
import { loadMetricInheritedOutputs, loadMetricSourceObjectName, loadMetricStatisticsCapabilities, type MetricOutputSource } from '../../../api/metricSources'
import { loadMetricObjectTypes, queryMetricBusinessObjects, type SourceObjectType } from '../../../api/metricBusinessSources'
import { durationSeconds } from '../template/window'

const numeric = (item:MetricOutputSource) => !item.output.valueType || ['number', 'int', 'long', 'float', 'double', 'decimal'].includes(item.output.valueType)
const outputKey = (item:MetricOutputSource) => item.config.id + '/' + item.output.metricId
const validZone = (zone:string) => { try { new Intl.DateTimeFormat('en', { timeZone:zone }); return !!zone } catch { return false } }
const defaults = ():MetricScopeStatistics => ({ memberType:'', sourceType:'', sourceId:'', operation:'count', operator:'gt',
  value:0, maxAge:'PT10M', period:'current', readMode:'current', zone:Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' })
const choiceKey = (memberType:string,sourceType:string) => JSON.stringify([memberType,sourceType])

/** 候选和描述只属于本次编辑；不取成员数据，也不缓存跨请求权限。 */
export function useMetricMemberStatistics(request:ShallowRef<MetricSourceRequest | undefined>,
  scope:Ref<{ type:string; id:string } | undefined>, includeChildren:Ref<boolean>, accept:(selection:MetricSourceSelection) => void) {
  const active = ref(false), choosingSource = ref(false), loading = ref(false), error = ref(false)
  const keyword = ref(''), page = ref(1), total = ref(0), sourceName = ref('')
  const objects = ref<{ id:string; name:string }[]>([]), outputs = ref<MetricOutputSource[]>([])
  const types = ref<SourceObjectType[]>([]), declarations = ref<MetricStatisticsCapability[]>([]), capabilities = ref<MetricStatisticsCapability[]>([])
  const selectedKey = ref(''), spec = ref<MetricScopeStatistics>(defaults())
  let generation = 0
  let opening:MetricInputMapping | undefined
  const selected = computed(() => outputs.value.find(item => outputKey(item) === selectedKey.value))
  const sourceLabel = computed(() => sourceName.value || spec.value.sourceId)
  const sourceChoice = computed(() => choiceKey(spec.value.memberType,spec.value.sourceType))
  const sourceChoices = computed(() => {
    const choices = new Map<string,{value:string;label:string;description:string;icon?:string}>()
    for (const capability of declarations.value) for (const type of types.value.filter(type => capability.sourceTypes?.includes(type.id))) {
      const value = choiceKey(capability.memberType,type.id), member = types.value.find(type=>type.id === capability.memberType)
      choices.set(value,{value,label:type.name,description:member?.name || capability.memberType,icon:type.icon || 'ApartmentOutlined'})
    }
    return [...choices.values()]
  })
  const available = computed(() => capabilities.value.filter(item => item.memberType === spec.value.memberType && item.sourceTypes?.includes(spec.value.sourceType)))
  const operations = computed(() => [...new Set(available.value.flatMap(item=>item.operations))])
  const readModes = computed(() => [...new Set(available.value.filter(item=>item.operations.includes(spec.value.operation)).flatMap(item=>item.readModes))])
  const periods = computed(() => [...new Set(available.value.filter(item=>item.operations.includes(spec.value.operation)
    && item.readModes.includes(spec.value.readMode || 'asOf')).flatMap(item=>item.periods))])
  const auxiliary = computed(() => outputs.value.filter(item => item.config.id === selected.value?.config.id && numeric(item)
    && item.output.metricId !== selected.value?.output.metricId))
  const problems = computed(() => {
    const value = spec.value, issues:string[] = [], age = durationSeconds(value.maxAge)
    if (selected.value && !loading.value && !error.value) {
      if (!available.value.length) issues.push('statisticsUnavailable')
      else {
        if (!operations.value.includes(value.operation)) issues.push('statisticsUnsupportedOperation')
        if (!readModes.value.includes(value.readMode || 'asOf')) issues.push('statisticsUnsupportedReadMode')
        else if (!periods.value.includes(value.period)) issues.push('statisticsUnsupportedPeriod')
      }
    }
    if (!age || age > 86400) issues.push('statisticsInvalidAge')
    if (!validZone(value.zone)) issues.push('statisticsInvalidZone')
    if (value.operation === 'count' && !value.operator || value.operator && (value.value === undefined || value.value === ''
      || typeof value.value === 'number' && !Number.isFinite(value.value)
      || !['eq','ne'].includes(value.operator) && typeof value.value !== 'number')) issues.push('statisticsMissingCondition')
    if (value.period !== 'current') {
      if (!auxiliary.value.some(item => item.output.metricId === value.periodMetricId)) issues.push('statisticsMissingStart')
      if (!auxiliary.value.some(item => item.output.metricId === value.coverageMetricId)) issues.push('statisticsMissingCoverage')
      if (value.periodMetricId && value.periodMetricId === value.coverageMetricId) issues.push('statisticsDistinctOutputs')
    }
    return issues
  })
  const canConfirm = computed(() => active.value && !choosingSource.value && !!request.value && request.value.scheduled !== false
    && !request.value.input.source?.lookback && !loading.value && !error.value && !!scope.value && !!selected.value
    && !!spec.value.sourceId && !problems.value.length)
  async function search() {
    const token = ++generation
    objects.value = []; total.value = 0; loading.value = true; error.value = false
    try {
      if (!sourceChoices.value.some(item=>item.value === sourceChoice.value)) return
      const result = await queryMetricBusinessObjects(spec.value.sourceType,keyword.value,page.value - 1)
      if (token === generation) { objects.value = result.data; total.value = result.total }
    } catch { if (token === generation) error.value = true }
    finally { if (token === generation) loading.value = false }
  }
  async function describe(item:MetricOutputSource, token:number) {
    const target = scope.value
    if (!target || !item.config.id) return
    const result = await loadMetricStatisticsCapabilities(target.type,target.id,{configId:item.config.id,metricId:item.output.metricId})
    if (token === generation) capabilities.value = result
  }
  async function selectSource(id:string, restoring = false) {
    const token = ++generation
    spec.value.sourceId = id; choosingSource.value = false; outputs.value = []; capabilities.value = []
    sourceName.value = objects.value.find(item => item.id === id)?.name || ''
    if (!restoring) { selectedKey.value = ''; spec.value.periodMetricId = undefined; spec.value.coverageMetricId = undefined }
    loading.value = true; error.value = false
    try {
      const [result,name] = await Promise.all([loadMetricInheritedOutputs(spec.value.sourceType,id,spec.value.memberType),
        sourceName.value || loadMetricSourceObjectName(spec.value.sourceType,id)])
      if (token !== generation) return
      outputs.value = result.filter(item => item.config.id !== request.value?.configId); sourceName.value = name
      if (selected.value) await describe(selected.value,token)
    } catch { if (token === generation) error.value = true }
    finally { if (token === generation) loading.value = false }
  }
  async function open(mapping?:MetricInputMapping) {
    opening = mapping
    const token = ++generation
    active.value = true; outputs.value = []; objects.value = []; declarations.value = []; capabilities.value = []; sourceName.value = ''
    keyword.value = ''; page.value = 1; total.value = 0
    spec.value = mapping?.statistics ? { ...mapping.statistics } : defaults()
    selectedKey.value = mapping?.configId ? mapping.configId + '/' + mapping.id : ''
    choosingSource.value = !spec.value.sourceId; loading.value = true; error.value = false
    try {
      if (!scope.value) return
      const [declared,directory] = await Promise.all([loadMetricStatisticsCapabilities(scope.value.type,scope.value.id),loadMetricObjectTypes()])
      if (token !== generation) return
      declarations.value = declared; types.value = directory
      if (!mapping?.statistics && sourceChoices.value.length === 1) {
        const [memberType,sourceType] = JSON.parse(sourceChoices.value[0].value) as [string,string]
        spec.value.memberType = memberType; spec.value.sourceType = sourceType
      }
      if (spec.value.sourceId) await selectSource(spec.value.sourceId,true)
      else await search()
    } catch { if (token === generation) error.value = true }
    finally { if (token === generation) loading.value = false }
  }
  async function selectOutput(item:MetricOutputSource) {
    const token = ++generation
    selectedKey.value = outputKey(item); capabilities.value = []; loading.value = true; error.value = false
    spec.value.periodMetricId = undefined; spec.value.coverageMetricId = undefined
    if (!numeric(item)) { spec.value.operation = 'count'; spec.value.operator = 'eq' }
    spec.value.value = !spec.value.operator ? undefined : item.output.valueType === 'boolean' ? true : numeric(item) ? 0 : ''
    try { await describe(item,token) }
    catch { if (token === generation) error.value = true }
    finally { if (token === generation) loading.value = false }
  }
  function operation(value:MetricScopeStatistics['operation']) {
    spec.value.operation = value
    if (value === 'count' && !spec.value.operator) { spec.value.operator = 'gt'; spec.value.value = 0 }
  }
  function predicate(value:MetricScopeStatistics['operator']) { spec.value.operator = value; spec.value.value = value ? selected.value?.output.valueType === 'boolean' ? true : selected.value && numeric(selected.value) ? 0 : '' : undefined }
  function confirm(label:string) {
    if (!canConfirm.value || !selected.value || !scope.value) return
    const value = { ...spec.value }
    if (value.period === 'current') { delete value.periodMetricId; delete value.coverageMetricId }
    accept({ mapping:{ kind:'metric', configId:selected.value.config.id, id:selected.value.output.metricId,
      thingType:scope.value.type, thingId:scope.value.id, includeChildren:includeChildren.value, statistics:value }, label })
  }
  function close() { generation++; active.value = false; loading.value = false }
  function changeSource() { choosingSource.value = true; page.value = 1; void search() }
  function changeSourceType(value:string) {
    if (!sourceChoices.value.some(item=>item.value === value)) return
    const [memberType,sourceType] = JSON.parse(value) as [string,string]
    spec.value = {...spec.value,memberType,sourceType,sourceId:''}; selectedKey.value = ''; outputs.value = []; capabilities.value = []
    sourceName.value = ''; keyword.value = ''; choosingSource.value = true; page.value = 1; void search()
  }
  function changePage(value:number) { page.value = value; void search() }
  function retry() {
    if (!declarations.value.length) void open(opening)
    else if (choosingSource.value) void search()
    else void selectSource(spec.value.sourceId,true)
  }
  watch(request, value => { if (!value) close() })
  watch([()=>scope.value?.type,()=>scope.value?.id,includeChildren],close,{flush:'sync'})
  onScopeDispose(close)
  return { active, choosingSource, loading, error, sourceLabel, sourceChoice, sourceChoices, objects, keyword, page, total, outputs, selectedKey,
    spec, selected, auxiliary, problems, canConfirm, numeric, outputKey, operations, readModes, periods,
    open, close, search, selectSource, selectOutput, operation, predicate, confirm, changeSource, changeSourceType, changePage, retry }
}
export type MetricMemberStatisticsState = ReturnType<typeof useMetricMemberStatistics>
