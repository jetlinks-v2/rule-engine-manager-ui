import { selectionTargetType } from '@jetlinks-web-core/components/RelationSelector/path'
import { sourceScalarType } from '@jetlinks-web-core/data-capability/sourceSchema'
import { isEqual } from 'lodash-es'
import { comparable, triggerField, type Operand } from './conditions'
import type { ObjectProviderModel } from '@jetlinks-web-core/object-capability/types'
import { objectCapabilitiesApi } from '@jetlinks-web-core/object-capability/api'
import { integerSource, matchesOperation, operationOptions, type Option } from './catalog'
import { querySceneTriggerFields, querySceneSupportedActions, querySceneSupportedTriggers, type SceneProviderInfo, type SceneTriggerField } from '../../../../api/scene-linkage'
import { getSceneCompatibility } from '../../sceneCompatibility'
import { PROCESS_EXECUTOR, buildTrigger, fixedTriggerDevice, hasTriggerTerm, normalizeResult, toForm, triggerProvider, type SceneLinkageForm } from '../../utils'
import type { ObjectPropertyMetadata } from '@jetlinks-web-core/components'
import type { MetricConfig } from '../../../../components/Metric/types'
import { readSequence, SUBJECT, targetSpec, type Reading, type Operation, type OperationTarget } from './sequence'

interface SavedAction { executor?: string; configuration?: Record<string, unknown>; options?: unknown }
interface SavedRule {
  options?: { editorMode?: string }
  actions?: SavedAction[]
  branches?: { condition?: unknown; then?: { actions?: SavedAction[] }[] }[]
}

export interface TriggerEventMetadata {
  id: string
  outputs?: ObjectPropertyMetadata[]
  output?: ObjectPropertyMetadata[] | { properties?: ObjectPropertyMetadata[] }
  valueType?: { properties?: ObjectPropertyMetadata[] }
}

export function eventOutputs(event?: TriggerEventMetadata): ObjectPropertyMetadata[] {
  const output = event?.output
  return event?.outputs || (Array.isArray(output) ? output : output?.properties) || event?.valueType?.properties || []
}

// 编辑器只选择字段，路径、类型和单位均来自实际触发配置。
export function readingSource(form: SceneLinkageForm) {
  if (form.multiTriggers?.length || form.additionalConditions.some(item => item.type !== 'timeRange')) return
  if (form.triggerKind === 'metric' && form.metric?.configId && form.metric.outputId)
    return { id: form.metric.outputId, configId: form.metric.configId, trigger: buildTrigger(form) }
  if (!form.productId) return
  if (form.triggerKind === 'property' && form.propertyId)
    return { id: form.propertyId, trigger: buildTrigger(form) }
  if (form.triggerKind === 'event' && form.eventId && form.eventOutputId && hasTriggerTerm(form.eventTermType, form.eventTermValue))
    return { id: form.eventOutputId, eventId: form.eventId, trigger: buildTrigger(form) }
}

export function triggerReading(source: ReturnType<typeof readingSource>, fields: SceneTriggerField[]): Reading | undefined {
  if (!source) return
  const field = fields.find(item => item.id === source.id)
  const type = sourceScalarType(field?.valueType)
  if (!field?.path?.length || !type) return
  return { id: field.id, name: field.name || field.id, path: field.path, type, unit: field.unit || '',
    ...(integerSource(field.valueType) && { integer: true }), ...(source.eventId && { eventId: source.eventId }),
    ...(source.configId && { configId: source.configId }) }
}

export async function loadReading(source: ReturnType<typeof readingSource>, signal?: AbortSignal) {
  if (!source) return
  const fields = normalizeResult<SceneTriggerField>(await querySceneTriggerFields(source.trigger, signal)).data
  return triggerReading(source, fields)
}

export function metricSelection(config: Partial<Pick<MetricConfig, 'scope' | 'targetType' | 'targetId' | 'ownerType' | 'ownerId' | 'id' | 'name'>> & { state: string }, output: {
  publish?: boolean; valueType?: string; unit?: string; metricId: string; label?: string
}): SceneLinkageForm['metric'] {
  const type = output.valueType && sourceScalarType({ type: output.valueType })
  if (config.id && config.state === 'enabled' && output.publish === true && type && output.metricId) {
    const { scope, targetType, targetId, ownerType, ownerId } = config
    return { configId: config.id, outputId: output.metricId, name: config.name || config.id,
      scope, targetType, targetId, ownerType, ownerId,
      label: output.label || output.metricId, type, unit: output.unit,
      ...(integerSource({ type: output.valueType }) && { integer: true }) }
  }
}

export async function currentMetric(selection: NonNullable<SceneLinkageForm['metric']>) {
  const { metricConfiguration } = await import('../../../../components/Metric/configuration/query')
  const [config, template] = await Promise.all([metricConfiguration.getConfig(selection.configId), metricConfiguration.configTemplate(selection.configId)])
  const output = template.outputs.find(item => item.metricId === selection.outputId)
  if (config.id === selection.configId && output) return metricSelection(config, output)
}

export const usesTriggerReading = (form: SceneLinkageForm, steps: Operation[]) =>
  !!form.triggerReading || steps.some(step => step.args.some(arg => arg.reading))
    || form.comparisons.some(row => row.left.path || ('path' in row.right && row.right.path))

export async function checkSceneOperations(scene: SavedRule) {
  if (scene.options?.editorMode !== 'quick') return true
  try {
    if (scene.branches?.some(branch => branch.condition != null) && !getSceneCompatibility(scene).supported) return false
    const form = toForm(scene)
    if (form.triggerKind === 'metric') {
      if (!form.metric?.configId || !form.metric.outputId) return false
      form.metric = await currentMetric(form.metric)
      if (!form.metric) return false
    }
    const actions = processActions(scene)
    if (!actions.length) return true
    const provider = normalizeResult<SceneProviderInfo>(await querySceneSupportedActions()).data.find(item => item.provider === PROCESS_EXECUTOR)
    if (!provider || actions.length !== 1) return false
    const { configuration, options } = actions[0]
    const steps = readSequence(configuration, options)
    if (!steps) return false
    const reliable = configuration?.reliable === true
    if (reliable && !provider.reliableExecution) return false
    let reading: Reading | undefined
    if (usesTriggerReading(form, steps)) {
      reading = await loadReading(readingSource(form))
      if (!reading) return false
    }
    const dynamic = steps.some(step => step.target.id === SUBJECT)
      || form.comparisons.some(({ left, right }) => left.object?.objectId === SUBJECT
        || ('object' in right && right.object?.objectId === SUBJECT))
    const subject = dynamic ? triggerObject(form, normalizeResult<SceneProviderInfo>(await querySceneSupportedTriggers()).data) : undefined
    const read = targetReader(subject)
    if (!await checkConditions(form, reading, read)) return false
    return matchesGroup(steps, await loadCatalogs(steps, read), reading, reliable)
  } catch { return false }
}

export function processActions(scene: SavedRule): SavedAction[] {
  return [...(scene.actions || []), ...(scene.branches || []).flatMap(branch =>
    (branch.then || []).flatMap(group => group.actions || []))].filter(action => action.executor === PROCESS_EXECUTOR)
}

export async function loadTargetTypes(signal: AbortSignal) {
  const types = await objectCapabilitiesApi({}).types(signal)
  return types.filter(item => item.expands?.catalogVisible !== false && (item.i18nName || item.name))
    .map(item => ({ value: item.id, label: item.i18nName || item.name }))
}

export type TriggerObject = Omit<OperationTarget, 'id' | 'related'> & { id?: string }

/** 当前对象由服务端触发声明绑定。单实例配置只补充预览起点。 */
export function triggerObject(form: SceneLinkageForm, providers: SceneProviderInfo[]): TriggerObject | undefined {
  if (form.multiTriggers?.length) return
  const provider = triggerProvider(form.triggerKind)
  const binding = providers.find(item => item.provider === provider)?.subject
  if (!binding?.idKey) return
  const metric = provider === 'metric' ? form.metric : undefined
  const type = binding.type || metric?.targetType
  if (!type) return
  const device = provider === 'device' && fixedTriggerDevice(form)
  return { type, ...(binding.idKey !== 'sourceId' && { subjectKey: binding.idKey }),
    ...(binding.typeKey && { subjectTypeKey: binding.typeKey }),
    ...(device && { id: device, name: form.scopeOptions?.names?.[0] }),
    ...(metric?.targetId && metric.targetId !== '*' && { id: metric.targetId }) }
}

// 同一对象共用模型请求，旧步骤的兼容资格不能传递给同目标的新步骤。
const targetKey = ({ target, legacyAutomation }: Operation) =>
  JSON.stringify([targetSpec(target), target.subjectKey, target.subjectTypeKey, legacyAutomation])

/** 预览只读当前可见的唯一终点，执行配置始终保留原起点和关系路径。 */
export async function resolveTarget(target: OperationTarget, subject?: TriggerObject, signal?: AbortSignal) {
  const api = objectCapabilitiesApi({})
  const dynamic = target.id === SUBJECT
  if (dynamic && (target.type !== subject?.type || target.subjectKey !== subject?.subjectKey)) return
  let id = dynamic ? subject?.id : target.id
  const type = target.related === undefined ? target.type : selectionTargetType(target.related)
  if (!type) throw new Error('Invalid relation path')
  if (target.related) {
    if (id) {
      const result = await api.resolve({ ...targetSpec(target), objectId: id }, signal, 2)
      if (result.limited || result.objects.length !== 1 || result.objects[0].type !== type || !result.objects[0].id)
        throw new Error('Expected one accessible target')
      id = result.objects[0].id
    }
  }
  return { type, id }
}

export function operandTarget(field?: Operand): OperationTarget | undefined {
  const root = field?.object
  return root?.objectId ? { type: root.objectType, id: root.objectId, name: field?.rootName,
    related: root.related, subjectKey: field?.subjectKey } : undefined
}

/** 只在一次校验内共享请求。条件和动作保留各自的成员约束。 */
export function targetReader(subject?: TriggerObject, signal?: AbortSignal) {
  const read = async (target: OperationTarget) => {
    const selected = await resolveTarget(target, subject, signal)
    return selected ? objectCapabilitiesApi({}).models(selected.type, selected.id, signal) : []
  }
  const requests = new Map<string, ReturnType<typeof read>>()
  const models = (target: OperationTarget) => {
    const key = JSON.stringify([targetSpec(target), target.subjectKey])
    const existing = requests.get(key)
    if (existing) return existing
    const pending = read(target)
    requests.set(key, pending)
    return pending
  }
  return {
    async actions(target: OperationTarget, legacy = false) {
      if (target.id === SUBJECT && target.subjectTypeKey !== subject?.subjectTypeKey) return []
      return operationOptions(await models(target), legacy)
    },
    async properties(target: OperationTarget) {
      return propertyOptions(target, await models(target))
    },
  }
}

function propertyOptions(target: OperationTarget, models: ObjectProviderModel[]): Operand[] {
  return models.flatMap(model => model.status === 'unavailable' ? [] : (model.metadata.properties || []).flatMap(property => {
    const access = property.expands?.dataAccess
    if (property.expands?.objectSampleAccess !== true && (!access || typeof access !== 'object'
      || Array.isArray(access) || !Object.keys(access).length)) return []
    const valueType = sourceScalarType(property.valueType)
    if (!valueType || !model.providerId || !property.id) return []
    return [{ object: targetSpec(target), memberProvider: model.providerId, property: property.id, valueType,
      label: property.name || property.id, unit: property.valueType.unit, rootName: target.name,
      ...(target.id === SUBJECT && target.subjectKey ? { subjectKey: target.subjectKey } : {}) }]
  }))
}

export async function checkConditions(form: SceneLinkageForm, reading?: Reading, read = targetReader()) {
  try {
    if (form.triggerReading && (!reading || !isEqual(form.triggerReading.path, reading.path)
      || form.triggerReading.type !== reading.type || (form.triggerReading.unit || '') !== (reading.unit || ''))) return false
    for (const { left, right, operator } of form.comparisons) {
      if (!comparable(left, right, operator)) return false
      for (const field of 'value' in right ? [left] : [left, right]) {
        if (field.path) {
          if (!reading || !isEqual(field.path, triggerField(reading).path)
            || field.valueType !== reading.type || (field.unit || '') !== (reading.unit || '')) return false
          continue
        }
        const target = operandTarget(field)
        if (!target) return false
        const fields = await read.properties(target)
        if (!fields.some(item => item.memberProvider === field.memberProvider
          && item.property === field.property && item.valueType === field.valueType && item.unit === field.unit)) return false
      }
    }
    return true
  } catch { return false }
}

/** 操作排序和参数不影响目标的能力目录。 */
export function targetSetKey(steps: Operation[]) {
  return JSON.stringify([...new Set(steps.map(targetKey))].sort())
}

export async function loadCatalogs(steps: Operation[], read = targetReader()) {
  const targets = new Map(steps.map(step => [targetKey(step), step]))
  return new Map(await Promise.all([...targets].map(async ([key, step]) =>
    [key, await read.actions(step.target, step.legacyAutomation)] as const)))
}

export function reliabilityIssue(steps: Operation[], catalogs: Map<string, Option[]>, reading?: Reading) {
  for (const [index, step] of steps.entries()) {
    const options = catalogs.get(targetKey(step)) || []
    const option = options.find(item => item.provider === step.provider && item.capability === step.capability)
    const reason = !option ? 'unavailableStep'
      : !matchesOperation(step, [option], reading) ? 'changedInput'
      : option.invalidLookup ? 'invalidLookup'
      : !option.reliable ? 'noRecovery' : undefined
    if (reason) return { reason, index: index + 1, name: step.name }
  }
}

export function matchesGroup(steps: Operation[], catalogs: Map<string, Option[]>, reading: Reading | undefined, reliable: boolean) {
  if (reliable) return !reliabilityIssue(steps, catalogs, reading)
  return steps.every(step => matchesOperation(step, catalogs.get(targetKey(step)) || [], reading))
}
