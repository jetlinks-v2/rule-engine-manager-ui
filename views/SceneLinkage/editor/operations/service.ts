import { sourceScalarType } from '@jetlinks-web-core/data-capability/sourceSchema'
import { comparable, matchesTrigger, triggerComparison, triggerField, type Operand } from './conditions'
import { querySceneTriggerFields, querySceneSupportedActions, querySceneSupportedTriggers, type SceneProviderInfo, type SceneTriggerField } from '../../../../api/scene-linkage'
import { toThingModelOptions } from '../thingModel'
import { getSceneCompatibility } from '../../sceneCompatibility'
import { PROCESS_EXECUTOR, processHost, buildTrigger, fixedTriggerDevice, hasTriggerTerm, normalizeResult, toForm, triggerProvider, type SceneLinkageForm } from '../../utils'
import type { ObjectPropertyMetadata } from '@jetlinks-web-core/components'
import type { MetricConfig } from '../../../../components/Metric/types'
import {
  sameReading, integerSource, flatten, inputField, readProcess, validateProcess, SUBJECT, targetReader,
  type Step, type OperationTarget, type Reading, type TriggerObject,
} from '@jetlinks-web-core/components/ProcessEditor/model'

interface SavedAction { executor?: string; configuration?: Record<string, unknown>; options?: unknown }
interface SavedRule {
  options?: { editorMode?: string }
  actions?: SavedAction[]
  branches?: { condition?: unknown; process?: Record<string, unknown>; options?: { processOptions?: unknown }; then?: { actions?: SavedAction[] }[] }[]
}

export interface TriggerEventMetadata {
  id: string
  outputs?: ObjectPropertyMetadata[]
  output?: ObjectPropertyMetadata[] | { properties?: ObjectPropertyMetadata[] }
  valueType?: { properties?: ObjectPropertyMetadata[] }
}

/** 属性触发与事件输出使用和读数绑定相同的标量契约，事件本身仍可整条订阅。 */
export function triggerFieldOptions(items: ObjectPropertyMetadata[] = [], legacy = false) {
  const options = toThingModelOptions(items)
  return legacy ? options : options.filter(option => sourceScalarType(option.valueType))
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
  if (form.triggerKind === 'event' && form.eventId && form.eventOutputId)
    return { id: form.eventOutputId, eventId: form.eventId, trigger: buildTrigger(form) }
}

export function triggerReading(source: ReturnType<typeof readingSource>, fields: SceneTriggerField[]): SceneReading | undefined {
  if (!source) return
  const field = fields.find(item => item.id === source.id)
  const type = sourceScalarType(field?.valueType)
  if (!field?.path?.length || !type) return
  return { id: field.id, name: field.name || field.id, path: field.path, type, unit: field.unit || '',
    ...(field.valueType.type === 'enum' && { metadata: inputField({ id: field.id, name: field.name || field.id, valueType: field.valueType } as ObjectPropertyMetadata) }),
    ...(integerSource(field.valueType) && { integer: true }), ...(source.eventId && { eventId: source.eventId }),
    ...(source.configId && { configId: source.configId }) }
}

export type SceneReading = Reading & { metadata?: ObjectPropertyMetadata }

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

function hasFieldCondition(form: SceneLinkageForm) {
  if (form.triggerKind === 'property') return !!form.propertyId && hasTriggerTerm(form.termType, form.termValue)
  return form.triggerKind === 'event' && !!form.eventOutputId && hasTriggerTerm(form.eventTermType, form.eventTermValue)
}

// 已保存的旧条件可能仍以列名表示，启用时只核对实际绑定的字段。
const hasReadingBinding = (form: SceneLinkageForm, steps: Step[]) =>
  !!form.triggerReading || steps.some(step => !('kind' in step) && step.args.some(arg => arg.reading))
    || form.comparisons.some(row => row.left.path || ('path' in row.right && row.right.path))

// 新写入的条件必须取得声明，不能依赖物模型预览是否及时返回。
export const usesTriggerReading = (form: SceneLinkageForm, steps: Step[]) =>
  hasReadingBinding(form, steps) || (!form.legacyActions && !form.multiTriggers?.length && hasFieldCondition(form))

/** 各叶子独立声明读数。未配置阈值的事件、时间和历史动作保留原语义。 */
export async function withTriggerFields(form: SceneLinkageForm) {
  if (!form.multiTriggers?.length || form.legacyActions) return form
  const multiTriggers = await Promise.all(form.multiTriggers.map(async item => {
    const leaf = { ...form, ...item, multiTriggers: undefined, additionalConditions: [] }
    if (!hasFieldCondition(leaf)) return { ...item, triggerReading: undefined }
    const reading = await loadReading(readingSource(leaf))
    if (!reading || !await checkConditions({ ...leaf, comparisons: [], triggerReading: item.triggerReading || reading }, reading))
      throw new Error('Invalid trigger field')
    return { ...item, triggerReading: reading }
  }))
  return { ...form, multiTriggers }
}

export async function checkSceneOperations(scene: SavedRule) {
  const direct = scene.branches?.some(branch => branch.process != null)
  if (!direct && scene.options?.editorMode !== 'quick') return true
  try {
    if ((direct || scene.branches?.some(branch => branch.condition != null)) && !getSceneCompatibility(scene).supported) return false
    const form = await withTriggerFields(toForm(scene))
    if (form.triggerKind === 'metric') {
      if (!form.metric?.configId || !form.metric.outputId) return false
      form.metric = await currentMetric(form.metric)
      if (!form.metric) return false
    }
    const actions = processActions(scene)
    if (!actions.length) return true
    const provider = processHost(normalizeResult<SceneProviderInfo>(await querySceneSupportedActions()).data)
    if (!provider || actions.length !== 1) return false
    const { configuration, options } = actions[0]
    const blocks = readProcess(configuration, options)
    if (!blocks) return false
    const steps = flatten(blocks)
    if (!provider.inputs && steps.some(step => 'kind' in step)) return false
    const reliable = configuration?.reliable === true
    if (reliable && !provider.reliable) return false
    let reading: Reading | undefined
    if (hasReadingBinding(form, steps)) {
      reading = await loadReading(readingSource(form))
      if (!reading) return false
    }
    const dynamic = steps.some(step => step.target.id === SUBJECT)
      || form.comparisons.some(({ left, right }) => left.object?.objectId === SUBJECT
        || ('object' in right && right.object?.objectId === SUBJECT))
    const subject = dynamic ? triggerObject(form, normalizeResult<SceneProviderInfo>(await querySceneSupportedTriggers()).data) : undefined
    const read = targetReader(subject)
    if (!await checkConditions(form, reading, read)) return false
    return !(await validateProcess(blocks, read, reading, reliable)).issue
  } catch { return false }
}

export function processActions(scene: SavedRule): SavedAction[] {
  const branches = scene.branches || []
  const legacy = [...(scene.actions || []), ...branches.flatMap(branch =>
    (branch.then || []).flatMap(group => group.actions || []))].filter(action => action.executor === PROCESS_EXECUTOR)
  return [...legacy, ...branches.flatMap(branch => branch.process
    ? [{ configuration: branch.process, options: branch.options?.processOptions }] : [])]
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

export function operandTarget(field?: Operand, subject?: TriggerObject): OperationTarget | undefined {
  const root = field?.object
  return root?.objectId ? { type: root.objectType, id: root.objectId, name: field?.rootName,
    ...(root.objectId === SUBJECT && subject?.subjectTypeKey && { subjectTypeKey: subject.subjectTypeKey }),
    related: root.related, relationNames: field?.relationNames, subjectKey: field?.subjectKey } : undefined
}

export async function checkConditions(form: SceneLinkageForm, reading?: Reading, read = targetReader()) {
  try {
    if (form.triggerReading && (!reading || !sameReading(form.triggerReading, reading))) return false
    if (form.triggerReading && reading) {
      const condition = form.triggerKind === 'event'
        ? triggerComparison(reading, form.eventTermType || 'eq', form.eventTermValue)
        : triggerComparison(reading, form.termType, form.termValue)
      if (!condition || !comparable(condition.left, condition.right, condition.operator)) return false
    }
    // 保存和启用均以刚读到的声明为准。草稿不能代替真实值域或当前实例。
    async function resolve(field: Operand) {
      if (field.path) {
        if (reading && matchesTrigger(field, reading)) return triggerField(reading)
        return
      }
      const target = operandTarget(field)
      if (!target) return
      const fields = await read.properties(target, true)
      return fields.find(item => item.memberProvider === field.memberProvider && item.property === field.property
        && item.valueType === field.valueType && (item.unit || '') === (field.unit || ''))
    }
    for (const row of form.comparisons) {
      const left = await resolve(row.left)
      const right = 'value' in row.right ? row.right : await resolve(row.right)
      if (!left || !right || !comparable(left, right, row.operator)) return false
    }
    return true
  } catch { return false }
}
