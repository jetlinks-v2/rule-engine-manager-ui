import { objectCapabilitiesApi } from '@jetlinks-web-core/object-capability/api'
import { matchesOperation, operationOptions, scalarType, type Option } from './catalog'
import { getProduct, querySceneSupportedActions, type SceneProviderInfo } from '../../../../api/scene-linkage'
import { PROCESS_EXECUTOR, normalizeResult, toForm, type SceneLinkageForm } from '../../utils'
import type { ObjectPropertyMetadata } from '@jetlinks-web-core/components'
import type { MetricConfig } from '../../../../components/Metric/types'
import { readSequence, SUBJECT, targetSpec, type Reading, type Operation, type OperationTarget } from './sequence'

interface SavedAction { executor?: string; configuration?: Record<string, unknown>; options?: unknown }
interface SavedRule {
  options?: { editorMode?: string }
  actions?: SavedAction[]
  branches?: { then?: { actions?: SavedAction[] }[] }[]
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
    && form.eventTermValue !== undefined && form.eventTermValue !== '' ? events.find(item => item.id === form.eventId) : undefined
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
    if (steps.some(step => step.args.some(arg => arg.reading))) {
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
    return matchesGroup(steps, await loadCatalogs(steps, undefined, triggerObject(form)), reading, reliable)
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

export interface TriggerObject { type: string; id?: string; name?: string; subjectKey?: 'id' }

export function triggerObject(form: SceneLinkageForm): TriggerObject | undefined {
  if (form.multiTriggers?.length) return
  if (form.triggerKind === 'alarm') return { type: 'alarmOccurrence', subjectKey: 'id' }
  if (form.triggerKind === 'metric') {
    const metric = form.metric
    if (!metric?.targetType) return
    return { type: metric.targetType, id: metric.targetId && metric.targetId !== '*' ? metric.targetId : undefined }
  }
  if (!['property', 'event', 'online', 'offline', 'state'].includes(form.triggerKind)) return
  return !form.allDevices && !form.dynamicScope && form.deviceIds.length === 1
    ? { type: 'device', id: form.deviceIds[0], name: form.scopeOptions?.names?.[0] } : { type: 'device' }
}

const targetKey = ({ target }: Operation) => JSON.stringify([targetSpec(target), target.subjectKey])

/** 预览只读当前可见的唯一终点，执行配置始终保留原起点和关系路径。 */
export async function targetOptions(target: OperationTarget, subject?: TriggerObject, signal?: AbortSignal) {
  const api = objectCapabilitiesApi({})
  const dynamic = target.id === SUBJECT
  if (dynamic && (target.type !== subject?.type || target.subjectKey !== subject?.subjectKey)) return []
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
  return operationOptions(await api.models(type, id, signal))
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
