import { sourceScalarType } from '@jetlinks-web-core/data-capability/sourceSchema'
import { isEqual } from 'lodash-es'
import { comparable, triggerField, type Operand } from './conditions'
import { querySceneTriggerFields, querySceneSupportedActions, querySceneSupportedTriggers, type SceneProviderInfo, type SceneTriggerField } from '../../../../api/scene-linkage'
import { getSceneCompatibility } from '../../sceneCompatibility'
import { PROCESS_EXECUTOR, buildTrigger, fixedTriggerDevice, hasTriggerTerm, normalizeResult, toForm, triggerProvider, type SceneLinkageForm } from '../../utils'
import type { ObjectPropertyMetadata } from '@jetlinks-web-core/components'
import type { MetricConfig } from '../../../../components/Metric/types'
import {
  integerSource, loadCatalogs, matchesGroup, readSequence, SUBJECT, targetReader,
  type Operation, type OperationTarget, type Reading, type TriggerObject,
} from '@jetlinks-web-core/components/ProcessEditor/model'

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

export function operandTarget(field?: Operand): OperationTarget | undefined {
  const root = field?.object
  return root?.objectId ? { type: root.objectType, id: root.objectId, name: field?.rootName,
    related: root.related, relationNames: field?.relationNames, subjectKey: field?.subjectKey } : undefined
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
