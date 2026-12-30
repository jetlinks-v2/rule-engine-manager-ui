import { decodeBranch } from './editor/operations/conditions'
import { PROCESS_EXECUTOR, isManualTimeRangeGate, quickTriggerTerm, quickWindow, toForm, toLeafForm } from './utils'
import { cloneDeep, isEqual } from 'lodash-es'
import { resolveInitialEditorMode } from './editor/editorMode'
import { readProcess } from '@jetlinks-web-core/components/ProcessEditor/model'
export { hasUnsupportedLegacyAlarmAction } from './sceneRule'

export interface SceneCompatibilityResult {
  supported: boolean
  reason?: string
}

type SceneRecord = Record<string, any>

const SUPPORTED_TRIGGERS = new Set(['manual', 'timer', 'device', 'alarm', 'ai-event', 'collector', 'metric', 'multi'])
const SUPPORTED_DEVICE_OPERATORS = new Set(['reportProperty', 'reportEvent', 'online', 'offline', 'state'])
const SUPPORTED_ACTIONS = new Set(['delay', 'device', 'sceneNotify', 'collector', 'device-data', 'alarm-record-query', PROCESS_EXECUTOR])
const SCENE_INSTANCE_KEYS = [
  'id', 'createTime', 'creatorId', 'creatorName', 'modifierId', 'modifyTime', 'modifierName',
  'state', 'startTime', 'executionCount', 'lastExecutionTime', 'runtimeInfo',
]

const isRecord = (value: unknown): value is SceneRecord => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const asArray = (value: unknown): SceneRecord[] => Array.isArray(value)
  ? value.filter(isRecord)
  : []

const unsupported = (reason: string): SceneCompatibilityResult => ({ supported: false, reason })

const isTimeTerm = (term: SceneRecord) => {
  if (term.column === '_now' && term.termType === 'btw') return true
  const children = asArray(term.terms)
  return children.length > 0 && children.every(isTimeTerm)
}

// 快捷触发项只能编辑一个判断。时段属于场景分支，不能从触发项迁到全局。
function supportsQuickGate(source: SceneRecord, terms: SceneRecord[], leaf = false) {
  const limit = leaf ? source.shakeLimit : source.branches[0].shakeLimit
  const filters = terms.filter(term => !isTimeTerm(term))
  if (filters.length > 1 || (leaf && filters.length !== terms.length)) return false
  if (!filters.length && !limit?.enabled) return true
  // 根条件和分支条件只合并计数，回读必须保留原位置，避免误判为可无损保存。
  const form = leaf ? toLeafForm(source) : toForm(source)
  const [term] = filters
  if (term) {
    const expected = quickTriggerTerm(form)
    if (!expected || term.terms?.length || term.type === 'or'
      || term.column !== expected.column || (term.termType || 'eq') !== expected.termType) return false
    // 旧版快捷表单用 0 表示离线，回写时沿用已有的 -1 迁移。
    const value = term.column === 'deviceState' && String(term.value) === '0' ? '-1' : term.value
    if (term.termType !== 'notnull' && !isEqual(value, expected.value)) return false
  }
  return !limit?.enabled || Object.entries(quickWindow(form)).every(([key, value]) => (limit[key] ?? false) === value)
}

/**
 * Quick configuration now has one explicit device target per device trigger, condition, or action.
 * Historical range and multi-device selectors remain displayable, but cannot be saved through this editor.
 */
const hasSingleFixedDeviceSelector = (selector: unknown, selectorValues: unknown) => {
  const values = Array.isArray(selectorValues) ? selectorValues.filter(isRecord) : []
  return selector === 'fixed' && values.length === 1 && Boolean(values[0].value)
}

const hasCollectorPoints = (selection: unknown) => isRecord(selection)
  && Boolean(selection.collectorId) && Array.isArray(selection.pointIds)
  && selection.pointIds.length > 0 && selection.pointIds.every(Boolean)

export function isValidCollectorTrigger(config: unknown): boolean {
  if (!isRecord(config) || !hasCollectorPoints(config.pointSelectInfo)) return false
  if (config.operator === 'sub') return true
  return Boolean(config.timer?.trigger && config.collectorConfig?.handlerType === config.operator
    && isValidCollectorAction(config.collectorConfig))
}

export function isValidCollectorAction(config: unknown): boolean {
  if (!isRecord(config) || !Array.isArray(config.pointSelectInfos) || !config.pointSelectInfos.length
    || !config.pointSelectInfos.every(hasCollectorPoints)) return false
  return config.handlerType === 'read'
    || (config.handlerType === 'write' && config.value !== undefined && config.value !== null && config.value !== '')
}

function validLeafCondition(item: SceneRecord) {
  const decoded = decodeBranch(item)
  return !!decoded?.reading && !decoded.rows.length && !asArray(item.terms).length
    && ['reportProperty', 'reportEvent'].includes(item.trigger.device?.operation?.operator)
}

function validateTrigger(trigger: SceneRecord): SceneCompatibilityResult {
  const type = String(trigger.type || '')
  if (!SUPPORTED_TRIGGERS.has(type)) return unsupported('IotSceneLinkage.message.unsupportedTrigger')

  if (type === 'collector' && !isValidCollectorTrigger(trigger.collector)) {
    return unsupported('IotSceneLinkage.message.unsupportedTrigger')
  }
  if (type === 'device' && !SUPPORTED_DEVICE_OPERATORS.has(String(trigger.device?.operation?.operator || ''))) {
    return unsupported('IotSceneLinkage.message.unsupportedTrigger')
  }
  if (type === 'device' && !hasSingleFixedDeviceSelector(trigger.device?.selector, trigger.device?.selectorValues)) {
    return unsupported('IotSceneLinkage.message.legacyConfigurationUnsupported')
  }

  if (type === 'multi') {
    const triggers = asArray(trigger.multi?.triggers)
    if (!triggers.length || triggers.some(item => !isRecord(item.trigger)
      || ['collector', 'metric', 'multi'].includes(item.trigger.type)
      || !validateTrigger(item.trigger).supported
      || (item.condition != null && !validLeafCondition(item))
      || !supportsQuickGate(item, asArray(item.terms), true))) {
      return unsupported('IotSceneLinkage.message.unsupportedTrigger')
    }
  }
  return { supported: true }
}

function validateActions(branch: SceneRecord): SceneCompatibilityResult {
  const groups = asArray(branch.then)
  if (branch.process != null) {
    if (groups.length) return unsupported('IotSceneLinkage.message.unsupportedBranch')
    return readProcess(branch.process, branch.options?.processOptions)
      ? { supported: true } : unsupported('IotSceneLinkage.operations.unavailable')
  }
  if (groups.length !== 1 || groups[0].parallel === true) return unsupported('IotSceneLinkage.message.unsupportedBranch')

  const actions = asArray(groups[0].actions)
  const process = actions.find(action => action.executor === PROCESS_EXECUTOR)
  if (branch.condition && (!process || actions.length !== 1)) return unsupported('IotSceneLinkage.message.unsupportedCondition')
  if (process && (actions.at(-1) !== process || !readProcess(process.configuration, process.options)
    || asArray(process.terms).length || actions.slice(0, -1).some(item =>
      !isManualTimeRangeGate(item) && !['device-data', 'alarm-record-query'].includes(item.executor)))) {
    return unsupported('IotSceneLinkage.operations.unavailable')
  }
  if (actions.some(action => !SUPPORTED_ACTIONS.has(String(action.executor || ''))
    || (action.executor === 'collector' && !isValidCollectorAction(action.collector)))) {
    return unsupported('IotSceneLinkage.message.unsupportedAction')
  }
  const invalidConditionAction = actions.some(action => {
    const terms = asArray(action.terms)
    if (action.executor === 'device-data') return terms.length !== 1 || !isRecord(action.configuration) || !hasSingleFixedDeviceSelector(action.configuration.selector?.selector, action.configuration.selector?.selectorValues) || !Array.isArray(action.configuration.properties) || action.configuration.properties.length !== 1 || Boolean(terms[0].terms?.length)
    if (action.executor === 'alarm-record-query') return terms.length !== 1 || Boolean(terms[0].terms?.length)
    if (action.executor === 'device') return !isRecord(action.device) || !hasSingleFixedDeviceSelector(action.device.selector, action.device.selectorValues)
    return terms.some(term => !isTimeTerm(term))
  })
  if (invalidConditionAction) {
    return unsupported('IotSceneLinkage.message.unsupportedCondition')
  }
  return { supported: true }
}

/**
 * 判断已有场景能否由当前 SaaS 风格编辑器无损表达。
 *
 * 私有化新环境不承诺兼容旧标品的全部规则形态；检测到未知结构时必须阻止保存，
 * 由管理员重新配置，而不是让表单转换静默丢弃规则语义。
 */
export function getSceneCompatibility(scene: unknown): SceneCompatibilityResult {
  if (!isRecord(scene) || !isRecord(scene.trigger)) return unsupported('IotSceneLinkage.message.unsupportedRule')

  const triggerResult = validateTrigger(scene.trigger)
  if (!triggerResult.supported) return triggerResult

  const branches = asArray(scene.branches)
  if (asArray(scene.actions).length) return unsupported('IotSceneLinkage.message.unsupportedBranch')
  if (branches.length !== 1) return unsupported('IotSceneLinkage.message.unsupportedBranch')
  const decoded = decodeBranch(branches[0])
  const terms = [...asArray(scene.terms), ...asArray(branches[0].when)]
  if (!decoded || (decoded.reading && (!['reportProperty', 'reportEvent'].includes(scene.trigger.device?.operation?.operator)
    || terms.some(term => !isTimeTerm(term))))
    || !supportsQuickGate(scene, terms)) {
    return unsupported('IotSceneLinkage.message.unsupportedCondition')
  }
  return validateActions(branches[0])
}

/**
 * 将场景深拷贝为可复用模板，移除实例、审计及场景运行时统计字段。
 */
export function toSceneTemplate(scene: unknown): unknown {
  if (Array.isArray(scene)) return scene.map(toSceneTemplate)
  if (!isRecord(scene)) return scene
  const template = cloneDeep(scene)
  // 仅清理所属节点的实例字段。表达式、动作绑定和编辑标签里的 id 均属于业务配置。
  for (const key of SCENE_INSTANCE_KEYS) delete template[key]
  for (const action of asArray(template.actions)) delete action.actionId
  for (const branch of asArray(template.branches)) {
    delete branch.branchId
    for (const group of asArray(branch.then)) {
      for (const action of asArray(group.actions)) delete action.actionId
    }
  }
  return template
}

/** 旧格式可回读和维护，导入会创建新场景，必须符合新建入口的动作契约。 */
export function canCreateFromTemplate(scene: SceneRecord) {
  const branches = asArray(scene.branches)
  if (branches.some(branch => branch.process != null)) {
    return !asArray(scene.actions).length && branches.every(branch =>
      branch.process != null && !asArray(branch.then).length && validateActions(branch).supported)
  }
  const actions = [...asArray(scene.actions), ...branches
    .flatMap(branch => asArray(branch.then).flatMap(group => asArray(group.actions)))]
  return actions.length > 0 && actions.every(action => action.executor === PROCESS_EXECUTOR)
}

/**
 * 导入沿用编辑页的部署和模式边界：详细模式保留原生规则树，快速模式校验表单可表达性。
 * Provider 配置的运行时校验仍由场景创建接口负责。
 */
export function parseSceneTemplate(value: unknown, privateDeployment?: boolean): SceneCompatibilityResult & { data?: SceneRecord } {
  const template = toSceneTemplate(value)
  if (!isRecord(template) || typeof template.name !== 'string' || !template.name.trim()
    || !isRecord(template.trigger) || typeof template.trigger.type !== 'string' || !template.trigger.type.trim()
    || !Array.isArray(template.branches)) {
    return { ...unsupported('IotSceneLinkage.message.invalidTemplate'), data: undefined }
  }
  // 快速模式的单设备、单分支及条件白名单不能用于限制私有化详细规则。
  if (resolveInitialEditorMode(template, privateDeployment) === 'detail') return { supported: true, data: template }
  const compatibility = getSceneCompatibility(template)
  return compatibility.supported ? { supported: true, data: template } : compatibility
}
