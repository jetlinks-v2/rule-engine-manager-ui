import { isEqual } from 'lodash-es'
import { comparable, triggerField, type Operand } from './conditions'
import { objectCapabilitiesApi } from '@jetlinks-web-core/object-capability/api'
import { matchesOperation, operationOptions, scalarType, type Option } from './catalog'
import { getProduct, querySceneSupportedActions, querySceneSupportedTriggers, type SceneProviderInfo } from '../../../../api/scene-linkage'
import { getSceneCompatibility } from '../../sceneCompatibility'
import { PROCESS_EXECUTOR, hasTriggerTerm, normalizeResult, toForm, triggerProvider, type SceneLinkageForm } from '../../utils'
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

// 保存与启用共用来源校验。事件输出和设备属性可能重名，不能仅按字段名重新绑定。
export function triggerReading(form: SceneLinkageForm, properties: ObjectPropertyMetadata[], events: TriggerEventMetadata[]): Reading | undefined {
  if (form.multiTriggers?.length || form.additionalConditions.some(item => item.type !== 'timeRange')) return
  if (form.triggerKind === 'metric' && form.metric?.type && form.metric.configId && form.metric.outputId) {
    const { configId, outputId, label, type, unit } = form.metric
    return { configId, id: outputId, name: label, type, unit }
  }
  const event = form.triggerKind === 'event' && form.eventId && form.eventOutputId
    && hasTriggerTerm(form.eventTermType, form.eventTermValue) ? events.find(item => item.id === form.eventId) : undefined
  const source = event ? eventOutputs(event).find(field => field.id === form.eventOutputId)
    : form.triggerKind === 'property' ? properties.find(field => field.id === form.propertyId) : undefined
  const type = scalarType(source?.valueType)
  if (source?.name && type) return { id: source.id, name: source.name, type, unit: source.valueType.unit, ...(event ? { eventId: event.id } : {}) }
}

export function metricSelection(config: Partial<Pick<MetricConfig, 'scope' | 'targetType' | 'targetId' | 'ownerType' | 'ownerId' | 'id' | 'name'>> & { state: string }, output: {
  publish?: boolean; valueType?: string; unit?: string; metricId: string; label?: string
}): SceneLinkageForm['metric'] {
  const type = output.valueType && scalarType({ type: output.valueType })
  if (config.id && config.state === 'enabled' && output.publish === true && type && output.metricId) {
    const { scope, targetType, targetId, ownerType, ownerId } = config
    return { configId: config.id, outputId: output.metricId, name: config.name || config.id,
      scope, targetType, targetId, ownerType, ownerId,
      label: output.label || output.metricId, type, unit: output.unit }
  }
}

export async function currentMetric(selection: NonNullable<SceneLinkageForm['metric']>) {
  const { metricConfiguration } = await import('../../../../components/Metric/configuration/query')
  const [config, template] = await Promise.all([metricConfiguration.getConfig(selection.configId), metricConfiguration.configTemplate(selection.configId)])
  const output = template.outputs.find(item => item.metricId === selection.outputId)
  if (config.id === selection.configId && output) return metricSelection(config, output)
}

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
    if (steps.some(step => step.args.some(arg => arg.reading))
      || form.comparisons.some(row => row.left.path || ('path' in row.right && row.right.path))) {
      if (form.triggerKind === 'metric') {
        reading = triggerReading(form, [], [])
      } else {
        if (!form.productId) return false
        const response = await getProduct(form.productId)
        const raw = (response.result || response).metadata
        const metadata = typeof raw === 'string' ? JSON.parse(raw) : raw
        reading = triggerReading(form, metadata.properties || [], metadata.events || [])
      }
      if (!reading) return false
    }
    const dynamic = steps.some(step => step.target.id === SUBJECT)
      || form.comparisons.some(({ left, right }) => left.object?.objectId === SUBJECT
        || ('object' in right && right.object?.objectId === SUBJECT))
    const subject = dynamic ? triggerObject(form, normalizeResult<SceneProviderInfo>(await querySceneSupportedTriggers()).data) : undefined
    if (!await checkConditions(form, reading, subject)) return false
    return matchesGroup(steps, await loadCatalogs(steps, undefined, subject), reading, reliable)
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
  const device = provider === 'device' && !form.allDevices && !form.dynamicScope && form.deviceIds.length === 1
  return { type, ...(binding.idKey !== 'sourceId' && { subjectKey: binding.idKey }),
    ...(binding.typeKey && { subjectTypeKey: binding.typeKey }),
    ...(device && { id: form.deviceIds[0], name: form.scopeOptions?.names?.[0] }),
    ...(metric?.targetId && metric.targetId !== '*' && { id: metric.targetId }) }
}

const targetKey = ({ target }: Operation) => JSON.stringify([targetSpec(target), target.subjectKey, target.subjectTypeKey])

/** 预览只读当前可见的唯一终点，执行配置始终保留原起点和关系路径。 */
export async function resolveTarget(target: OperationTarget, subject?: TriggerObject, signal?: AbortSignal) {
  const api = objectCapabilitiesApi({})
  const dynamic = target.id === SUBJECT
  if (dynamic && (target.type !== subject?.type || target.subjectKey !== subject?.subjectKey)) return
  let type = target.type, id = dynamic ? subject?.id : target.id
  if (target.related) {
    let depth = 0
    for (let step: OperationTarget['related'] = target.related; step; step = step.next) {
      if (++depth > 4) throw new Error('Relation path too long')
      type = step.objectType
    }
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

export async function propertyOptions(target: OperationTarget, subject?: TriggerObject, signal?: AbortSignal): Promise<Operand[]> {
  const selected = await resolveTarget(target, subject, signal)
  if (!selected) return []
  const models = await objectCapabilitiesApi({}).models(selected.type, selected.id, signal)
  return models.flatMap(model => model.status === 'unavailable' ? [] : (model.metadata.properties || []).flatMap(property => {
    const access = property.expands?.dataAccess
    if (property.expands?.objectSampleAccess !== true && (!access || typeof access !== 'object'
      || Array.isArray(access) || !Object.keys(access).length)) return []
    const valueType = scalarType(property.valueType)
    if (!valueType || !model.providerId || !property.id) return []
    return [{ object: targetSpec(target), memberProvider: model.providerId, property: property.id, valueType,
      label: property.name || property.id, unit: property.valueType.unit, rootName: target.name,
      ...(target.id === SUBJECT && target.subjectKey ? { subjectKey: target.subjectKey } : {}) }]
  }))
}

export async function checkConditions(form: SceneLinkageForm, reading?: Reading, subject?: TriggerObject) {
  const fields = new Map<string, Operand[]>()
  try {
    for (const { left, right, operator } of form.comparisons) {
      if (!comparable(left, right, operator)) return false
      for (const field of 'value' in right ? [left] : [left, right]) {
        if (field.path) {
          if (!reading || !isEqual(field.path, triggerField(reading).path)
            || field.valueType !== reading.type || field.unit !== reading.unit) return false
          continue
        }
        const target = operandTarget(field)
        if (!target) return false
        const key = JSON.stringify([field.object, field.subjectKey])
        if (!fields.has(key)) fields.set(key, await propertyOptions(target, subject))
        if (!fields.get(key)?.some(item => item.memberProvider === field.memberProvider
          && item.property === field.property && item.valueType === field.valueType && item.unit === field.unit)) return false
      }
    }
    return true
  } catch { return false }
}

export async function targetOptions(target: OperationTarget, subject?: TriggerObject, signal?: AbortSignal) {
  const selected = await resolveTarget(target, subject, signal)
  return selected && (target.id !== SUBJECT || target.subjectTypeKey === subject?.subjectTypeKey) ? operationOptions(await objectCapabilitiesApi({}).models(selected.type, selected.id, signal)) : []
}

/** 操作排序和参数不影响目标的能力目录。 */
export function targetSetKey(steps: Operation[]) {
  return JSON.stringify([...new Set(steps.map(targetKey))].sort())
}

export async function loadCatalogs(steps: Operation[], signal?: AbortSignal, subject?: TriggerObject) {
  const targets = new Map(steps.map(step => [targetKey(step), step.target]))
  return new Map(await Promise.all([...targets].map(async ([key, target]) =>
    [key, await targetOptions(target, subject, signal)] as const)))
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
