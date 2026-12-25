import { PROCESS_EXECUTOR, type Reading } from '@jetlinks-web-core/components/ProcessEditor/model'
import { encodeConditions, decodeBranch, triggerComparison, type Comparison } from './editor/operations/conditions'
import { randomNumber } from '@jetlinks-web/utils'
import type { SceneProviderInfo } from '../../api/scene-linkage'
import type { TriggerCollector } from '../Scene/typings'
import type { SceneEditorMode } from './editor/editorMode'
import type { MetricConfig } from '../../components/Metric/types'

export type { SceneEditorMode } from './editor/editorMode'

export type SceneTriggerKind = 'manual' | 'repeat' | 'date' | 'interval' | 'property' | 'event' | 'online' | 'offline' | 'state' | 'alarm' | 'ai-event' | 'collector' | 'metric'

export const triggerProvider = (kind: SceneTriggerKind) => ['repeat', 'date', 'interval'].includes(kind)
    ? 'timer'
    : ['property', 'event', 'online', 'offline', 'state'].includes(kind) ? 'device' : kind

type SceneTranslator = (key: string, values?: Record<string, unknown>) => string

/**
 * `ShakeLimit.time` 始终以秒保存；编辑器只在展示层按整分钟转换，确保下拉、说明和规则预览口径一致。
 */
export const formatSceneDuration = (t: SceneTranslator, seconds: number) => seconds >= 60 && seconds % 60 === 0
  ? t('IotSceneLinkage.debounce.minutes', { value: seconds / 60 })
  : t('IotSceneLinkage.debounce.seconds', { value: seconds })

/** 与后端 MultiTrigger 约定保持一致，手动、采集及嵌套组合不参与任一触发。 */
export const MULTI_TRIGGER_PROVIDERS = ['device', 'timer', 'alarm', 'ai-event'] as const
export { PROCESS_EXECUTOR } from '@jetlinks-web-core/components/ProcessEditor/model'

export function processHost(providers: SceneProviderInfo[]) {
  const host = providers.find(item => item.provider === PROCESS_EXECUTOR)
  if (!host) return
  return {
    reliable: host.reliableExecution === true,
    inputs: host.processInputs === true,
  }
}

export const AI_EVENT_RESULT_COLUMNS = ['hitResults', 'maxTargetScore', 'targetCount', 'results', 'numberResults'] as const

export type AiEventResultColumn = typeof AI_EVENT_RESULT_COLUMNS[number]

export type SceneAiEventRecognitionRule =
  | { type: 'hits'; time: number; threshold: number }
  | { type: 'missed'; time: number }

export interface SceneAiEventMediaTarget {
  deviceId: string
  /** 省略通道表示设备级映射，不表示设备下所有通道。 */
  channelId?: string
  /** 媒体通道实体主键，仅供编辑器反查已部署的视觉算法，不写入运行时触发器配置。 */
  entityId?: string
  /** 编辑器回填信息，不会写入触发器范围配置。 */
  name?: string
  unavailable?: boolean
}

export interface SceneAiEventTriggerConfig {
  sceneId?: string
  sceneName?: string
  taskTarget?: string
  taskTargetName?: string
  mediaTargets?: SceneAiEventMediaTarget[]
  /** 未设置时，范围内的所有 AI 识别结果都可触发。 */
  condition?: {
    column: AiEventResultColumn
    termType?: string
    value?: string | number | boolean
  }
  /** 快速配置的视觉识别规则；运行时映射为命中条件与分支级 ShakeLimit。 */
  recognitionRule?: SceneAiEventRecognitionRule
}

export interface SceneAlarmTriggerConfig {
  /** 仅用于编辑器选择来源；提交时由 targetType 表达实际告警目标。 */
  sourceKind?: 'iot-device' | 'visual-ai'
  alarmConfigId?: string
  targetType?: string
  modes: Array<'trigger' | 'relieve'>
  state?: 'warning' | 'normal'
  options?: {
    productId?: string
    deviceId?: string
    /** 仅缓存界面展示名，告警订阅和运行仍以 ID 为准。 */
    productName?: string
    deviceName?: string
    alarmConfigName?: string
    sceneId?: string
    sceneName?: string
    taskTarget?: string
    taskTargetName?: string
  }
}

export interface SceneActionForm {
  actionId?: number
  type: 'delay' | 'device' | 'sceneNotify' | 'collector' | typeof PROCESS_EXECUTOR
  time?: number
  unit?: 'seconds' | 'minutes' | 'hours'
  config?: Record<string, any>
  options?: Record<string, any>
}

export interface SceneTimeRange {
  start: string
  end: string
}

/** 快速配置的侧栏、条件卡片、编辑弹窗和规则预览统一采用同一套时段名称与时间范围。 */
export const formatSceneTimeRange = (t: SceneTranslator, range: SceneTimeRange) => {
  if (range.start === '08:00' && range.end === '20:00') return `${t('IotSceneLinkage.effectivePeriod.daytime')} ${range.start}–${range.end}`
  if (range.start === '09:00' && range.end === '18:00') return `${t('IotSceneLinkage.timeTemplate.workday')} ${range.start}–${range.end}`
  if (range.start === '20:00' && range.end === '08:00') return `${t('IotSceneLinkage.timeTemplate.evening')} ${range.start}–${range.end}`
  return `${t('IotSceneLinkage.timeTemplate.custom')} ${range.start}–${range.end}`
}

export type SceneConditionForm =
  | { actionId?: number; type: 'timeRange'; ranges: SceneTimeRange[]; source?: 'effective-period' }
  | {
      actionId?: number
      type: 'deviceProperty'
      productId: string
      selector: 'fixed' | 'space' | 'device-group' | 'all'
      selectorValues: Array<{ value: string; name?: string }>
      options?: { view?: 'space' | 'device-group' | 'custom' | 'all'; productName?: string; propertiesName?: string; name?: string }
      propertyId: string
      termType: string
      value: string | number | boolean
    }
  | {
      actionId?: number
      type: 'alarmState'
      alarm: SceneAlarmTriggerConfig
    }

export interface SceneLinkageForm {
  id?: string
  editorMode?: SceneEditorMode
  branchId?: number
  name: string
  description?: string
  summary?: string
  summaryTitle?: string
  debounceEnabled: boolean
  debounceLimitEnabled: boolean
  debounceMode: 'continuous' | 'interval'
  debounceTime: number
  triggerKind: SceneTriggerKind
  metric?: { configId: string; outputId: string; name: string; label: string; type: 'number' | 'boolean' | 'string'; unit?: string; integer?: boolean }
    & Partial<Pick<MetricConfig, 'scope' | 'targetType' | 'targetId' | 'ownerType' | 'ownerId'>>
  productId?: string
  productName?: string
  dynamicScope: boolean
  dynamicScopeType: 'device-group' | 'space'
  scopeOptions: { view?: 'space' | 'device-group' | 'custom' | 'all'; names?: string[] }
  allDevices: boolean
  groupIds: string[]
  deviceIds: string[]
  propertyId?: string
  triggerReading?: Reading
  propertyName?: string
  eventId?: string
  eventName?: string
  eventOutputId?: string
  eventOutputName?: string
  eventTermType?: string
  eventTermValue?: string | number | boolean
  deviceState: 'online' | 'offline' | 'any'
  deviceStateTriggerMode: 'immediate' | 'sustained'
  deviceStateSustainedTime: number
  termType: string
  termValue?: string | number | boolean
  repeatTime: string
  repeatMode: 'daily' | 'weekdays' | 'weekends' | 'custom'
  repeatCustomMode: 'weekly' | 'monthly'
  repeatWeekdays: number[]
  repeatMonthDays: number[]
  dateTime?: string
  interval: number
  intervalUnit: 'seconds' | 'minutes' | 'hours'
  alarm: SceneAlarmTriggerConfig
  aiEvent: SceneAiEventTriggerConfig
  comparisons: Comparison[]
  legacyActions?: boolean
  collector?: TriggerCollector
  collectorOptions?: Record<string, unknown>
  additionalConditions: SceneConditionForm[]
  process?: Pick<SceneActionForm, 'config' | 'options'>
  actions: SceneActionForm[]
  multiTriggers?: SceneMultiTriggerForm[]
}

export type SceneMultiTriggerForm = Pick<SceneLinkageForm,
  'triggerKind' | 'productId' | 'productName' | 'metric'
  | 'dynamicScope' | 'dynamicScopeType' | 'scopeOptions' | 'allDevices' | 'groupIds' | 'deviceIds'
  | 'triggerReading' | 'propertyId' | 'propertyName' | 'eventId' | 'eventName' | 'eventOutputId' | 'eventOutputName'
  | 'eventTermType' | 'eventTermValue' | 'deviceState' | 'deviceStateTriggerMode' | 'deviceStateSustainedTime'
  | 'termType' | 'termValue' | 'repeatTime' | 'repeatMode' | 'repeatCustomMode' | 'repeatWeekdays'
  | 'repeatMonthDays' | 'dateTime' | 'interval' | 'intervalUnit' | 'alarm' | 'aiEvent'> & {
  /** 仅用于保持编辑页卡片实例稳定，不会提交到后端。 */
  clientId: number
}

const triggerFormFields: Array<Exclude<keyof SceneMultiTriggerForm, 'clientId'>> = [
  'triggerKind', 'productId', 'productName',
  'dynamicScope', 'dynamicScopeType', 'scopeOptions', 'allDevices', 'groupIds', 'deviceIds',
  'triggerReading', 'propertyId', 'propertyName', 'eventId', 'eventName', 'eventOutputId', 'eventOutputName',
  'eventTermType', 'eventTermValue', 'deviceState', 'deviceStateTriggerMode', 'deviceStateSustainedTime',
  'termType', 'termValue', 'repeatTime', 'repeatMode', 'repeatCustomMode', 'repeatWeekdays',
  'repeatMonthDays', 'dateTime', 'interval', 'intervalUnit', 'alarm',
  'aiEvent',
]

export interface SceneConditionColumns {
  timeColumn?: string
  timeTermType?: string
  devicePropertyColumns?: string[]
  alarmStateColumns?: string[]
}

export const defaultForm = (): SceneLinkageForm => ({
  editorMode: 'quick',
  name: '',
  summary: '',
  summaryTitle: '',
  // 新建规则先保持为空，由“添加条件”明确选择触发器，避免默认设备属性形成无效规则。
  triggerKind: '' as SceneTriggerKind,
  debounceEnabled: false,
  debounceLimitEnabled: false,
  // 新建规则默认采用执行间隔；快速配置可切换为持续满足，仍复用同一 ShakeLimit 结构。
  debounceMode: 'interval',
  debounceTime: 60,
  productId: undefined,
  dynamicScope: false,
  dynamicScopeType: 'device-group',
  scopeOptions: {},
  allDevices: false,
  groupIds: [],
  deviceIds: [],
  deviceState: 'offline',
  deviceStateTriggerMode: 'immediate',
  deviceStateSustainedTime: 30,
  termType: 'eq',
  repeatTime: '08:00',
  repeatMode: 'daily',
  repeatCustomMode: 'weekly',
  repeatWeekdays: [],
  repeatMonthDays: [],
  interval: 30,
  intervalUnit: 'minutes',
  alarm: { modes: [] },
  aiEvent: { mediaTargets: [] },
  comparisons: [],
  legacyActions: false,
  process: undefined,
  collector: undefined,
  collectorOptions: undefined,
  additionalConditions: [],
  actions: [],
})

const cloneTriggerValue = <T>(value: T): T => value === undefined ? value : JSON.parse(JSON.stringify(value))

type TriggerFields = Omit<SceneMultiTriggerForm, 'clientId'>

function copyTriggerFields(target: TriggerFields, source: TriggerFields) {
  triggerFormFields.forEach(<K extends keyof TriggerFields>(field: K) => {
    target[field] = cloneTriggerValue(source[field])
  })
}

export const toMultiTriggerForm = (form: SceneLinkageForm, clientId = randomNumber()): SceneMultiTriggerForm => {
  const result = { clientId } as SceneMultiTriggerForm
  copyTriggerFields(result, form)
  return result
}

export const applyMultiTriggerForm = (form: SceneLinkageForm, triggerForm: SceneMultiTriggerForm) => {
  copyTriggerFields(form, triggerForm)
}

export const defaultMultiTriggerForm = (): SceneMultiTriggerForm => toMultiTriggerForm(defaultForm())

export const normalizeResult = <T = any>(res: any): { data: T[]; total: number } => {
  const raw = res?.result ?? res
  if (Array.isArray(raw)) return { data: raw, total: raw.length }
  const data = raw?.data || raw?.records || []
  return { data, total: Number(raw?.total ?? raw?.totalElements ?? data.length ?? 0) }
}

export const enumText = (value: any, fallback = '-') => typeof value === 'object'
  ? value?.text || value?.value || fallback
  : value || fallback

/** 详细编辑器使用分组及固定值包装；预览和弹窗回填只读取对应的视觉结果叶子。 */
const aiEventConditionFromTerms = (terms: Record<string, any>[]): SceneAiEventTriggerConfig['condition'] => {
  for (const term of terms) {
    if (AI_EVENT_RESULT_COLUMNS.includes(term.column as AiEventResultColumn)) {
      return { column: term.column, termType: term.termType || 'eq', value: term.value?.source === 'fixed' ? term.value.value : term.value }
    }
    const nested = aiEventConditionFromTerms(Array.isArray(term.terms) ? term.terms : [])
    if (nested) return nested
  }
  return undefined
}

const aiEventRecognitionRuleFrom = (shakeLimit: any, terms: Record<string, any>[]): SceneAiEventRecognitionRule | undefined => {
  if (!shakeLimit?.enabled || !Number(shakeLimit.time)) return undefined
  const hitResult = aiEventConditionFromTerms(terms)
  if (hitResult?.column !== 'hitResults' || hitResult.termType !== 'eq') return undefined
  if (hitResult?.value === 1) {
    return { type: 'hits', time: Number(shakeLimit.time), threshold: Math.max(1, Number(shakeLimit.threshold) || 1) }
  }
  if (hitResult?.value === 0 && shakeLimit.continuous) {
    return { type: 'missed', time: Number(shakeLimit.time) }
  }
  return undefined
}

const toAiEventMediaTargets = (
  configuration: Record<string, any>,
  mediaNames: string[] = [],
  mediaEntityIds: string[] = [],
): SceneAiEventMediaTarget[] =>
  Array.isArray(configuration?.mediaTargets)
    ? configuration.mediaTargets
      .filter((target: any) => target?.deviceId)
      .map((target: any, index: number) => ({
        deviceId: target.deviceId,
        channelId: target.channelId,
        name: mediaNames[index],
        entityId: mediaEntityIds[index],
      }))
    : []

const isAlarmRecordQueryAction = (action: any) => action.executor === 'alarm-record-query'

const parseTimer = (timer: any, form: SceneLinkageForm) => {
  const cron = timer?.cron || ''
  if (cron.includes('/')) {
    const [second, minute, hour] = cron.split(' ')
    form.triggerKind = 'interval'
    // Cron 的前三段依次是秒、分、时，按实际出现的步进字段恢复单位。
    const intervalField = second.includes('/') ? second : minute.includes('/') ? minute : hour
    form.interval = Number(intervalField.split('/')[1] || 30)
    form.intervalUnit = second.includes('/') ? 'seconds' : minute.includes('/') ? 'minutes' : 'hours'
    return
  }
  if (/\d{4}$/.test(cron)) {
    const [, minute = '0', hour = '0', day = '1', month = '1', , year = ''] = cron.split(' ')
    form.triggerKind = 'date'
    if (year) form.dateTime = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`
    return
  }
  form.triggerKind = 'repeat'
  const parts = cron.split(' ')
  const dayOfMonth = parts[3] || '?'
  const dayOfWeek = parts[5] || '*'
  if (dayOfMonth !== '?' && dayOfMonth !== '*') {
    form.repeatMode = 'custom'
    form.repeatCustomMode = 'monthly'
    form.repeatMonthDays = dayOfMonth.split(',').map(Number).filter(Number.isInteger)
  } else if (dayOfWeek === '1,2,3,4,5' || dayOfWeek === 'MON-FRI') {
    form.repeatMode = 'weekdays'
  } else if (dayOfWeek === '6,7' || dayOfWeek === 'SAT,SUN') {
    form.repeatMode = 'weekends'
  } else if (dayOfWeek !== '?' && dayOfWeek !== '*') {
    form.repeatMode = 'custom'
    form.repeatCustomMode = 'weekly'
    form.repeatWeekdays = dayOfWeek.split(',').map(Number).filter(Number.isInteger)
  } else {
    form.repeatMode = 'daily'
  }
  form.repeatTime = `${parts[2] || '08'}:${parts[1] || '00'}`
}

const normalizeTime = (value: unknown) => String(value || '').slice(0, 5)
const MANUAL_TIME_RANGE_GATE = '__sceneManualTimeRangeGate'

export const isManualTimeRangeGate = (action: any) => action?.executor === 'delay'
  && action.options?.[MANUAL_TIME_RANGE_GATE] === true

const toTimeRange = (value: unknown) => {
  const range = Array.isArray(value) ? value : (value as any)?.value
  if (!Array.isArray(range) || range.length !== 2) return undefined
  const start = normalizeTime(range[0])
  const end = normalizeTime(range[1])
  if (!start || !end) return undefined
  return { start, end }
}

const isEveningRange = (term: any, start: string, end: string) => {
  if (term?.column !== '_now' || term.termType !== 'btw') return false
  const range = Array.isArray(term.value) ? term.value : term.value?.value
  return normalizeTime(range?.[0]) === start && normalizeTime(range?.[1]) === end
}

const findTimeRanges = (terms: any[] = []): SceneTimeRange[] => terms.flatMap((term: any) => {
  const children = term.terms || []
  if (term.type === 'or'
    && children.length === 2
    && isEveningRange(children[0], '20:00', '23:59')
    && isEveningRange(children[1], '00:00', '08:00')) {
    return [{ start: '20:00', end: '08:00' }]
  }
  const current = term.column === '_now' && term.termType === 'btw' ? [toTimeRange(term.value)].filter(Boolean) : []
  return [...current, ...findTimeRanges(children)]
})

const findPropertyTriggerTerm = (terms: any[] = []): any => {
  for (const term of terms) {
    if (String(term?.column || '').startsWith('properties.') && String(term?.column || '').endsWith('.current')) return term
    const child = findPropertyTriggerTerm(term?.terms || [])
    if (child) return child
  }
  return undefined
}

const findEventTriggerTerm = (terms: any[] = []): any => {
  for (const term of terms) {
    if (String(term?.column || '').startsWith('event.data.')) return term
    const child = findEventTriggerTerm(term?.terms || [])
    if (child) return child
  }
  return undefined
}

const findDeviceStateTriggerTerm = (terms: any[] = []): any => {
  for (const term of terms) {
    if (term?.column === 'deviceState') return term
    const child = findDeviceStateTriggerTerm(term?.terms || [])
    if (child) return child
  }
  return undefined
}

export const toForm = (detail: any): SceneLinkageForm => {
  const scene = detail || {}
  const trigger = scene.trigger || {}
  if (trigger.type === 'multi') {
    const items = trigger.multi?.triggers || []
    const toLeafForm = (item: any) => toForm({
      ...scene,
      trigger: item.trigger,
      terms: [],
      options: { ...scene.options, trigger: item.options || scene.options?.trigger },
      // 叶子的识别计数与全局分支防抖独立；详细模式尚无分支时也要还原叶子条件。
      branches: [{ ...scene.branches?.[0], when: item.terms || [], condition: item.condition, options: { ...item.options, processOptions: scene.branches?.[0]?.options?.processOptions }, shakeLimit: item.shakeLimit }],
    })
    const first = items[0]
    if (first) {
      const form = toLeafForm(first)
      form.triggerReading = undefined
      form.comparisons = decodeBranch(scene.branches?.[0] || {})?.rows || []
      form.multiTriggers = items.map(toLeafForm).map(item => toMultiTriggerForm(item))
      const shakeLimit = scene.branches?.[0]?.shakeLimit || {}
      form.debounceEnabled = Boolean(shakeLimit.enabled)
      form.debounceLimitEnabled = Boolean(shakeLimit.enabled)
      form.debounceMode = shakeLimit.continuous ? 'continuous' : 'interval'
      form.debounceTime = Number(shakeLimit.time || 60)
      return form
    }
  }
  const shakeLimit = scene.branches?.[0]?.shakeLimit || trigger.shakeLimit || {}
  const branchShakeLimit = scene.branches?.[0]?.shakeLimit || {}
  const device = trigger.device || {}
  const rawSourceActions = (scene.actions?.length ? scene.actions : (scene.branches || []).flatMap((branch: any) => (branch.then || []).flatMap((group: any) => group.actions || []))) || []
  const manualTimeRangeGates = rawSourceActions.filter(isManualTimeRangeGate)
  const sourceActions = rawSourceActions.filter((action: any) => !isManualTimeRangeGate(action))
  // 新规则将属性触发条件写入首个分支；根 terms 只用于兼容此前保存的场景。
  const decoded = decodeBranch(scene.branches?.[0] || {})
  const property = device.operation?.operator === 'reportProperty' ? decoded?.reading : undefined
  const event = device.operation?.operator === 'reportEvent' ? decoded?.reading : undefined
  const propertyTriggerTerm = (property && decoded?.term) || findPropertyTriggerTerm((scene.branches || []).flatMap((branch: any) => branch.when || []))
    || findPropertyTriggerTerm(scene.terms || [])
  const eventTriggerTerm = (event && decoded?.term) || findEventTriggerTerm((scene.branches || []).flatMap((branch: any) => branch.when || []))
    || findEventTriggerTerm(scene.terms || [])
  const deviceStateTriggerTerm = findDeviceStateTriggerTerm((scene.branches || []).flatMap((branch: any) => branch.when || []))
  const aiEventTerms = (scene.branches || []).flatMap((branch: any) => branch.when || [])
  const aiEventRecognitionRule = trigger.type === 'ai-event'
    ? aiEventRecognitionRuleFrom(branchShakeLimit, aiEventTerms)
    : undefined
  const selectorValues = Array.isArray(device.selectorValues) ? device.selectorValues : []
  const deviceConditionActions = sourceActions
    .filter((action: any) => action.executor === 'device-data' && action.configuration?.properties?.length && action.terms?.length)
  const actionConditions = deviceConditionActions
    .map((action: any) => ({
      type: 'deviceProperty' as const,
      productId: action.configuration.productId || '',
      selector: action.configuration.selector?.selector || 'fixed',
      selectorValues: action.configuration.selector?.selectorValues || [],
      options: { ...action.options, ...action.configuration.selector?.options },
      propertyId: action.configuration.properties?.[0] || '',
      termType: action.terms[0].termType || 'eq',
      value: action.terms[0].value,
      actionId: action.actionId,
    }))
  const alarmConditionActions = sourceActions
    .filter((action: any) => isAlarmRecordQueryAction(action)
      && action.terms?.length
      && (action.configuration?.targetType === 'aiTaskMediaTarget' || action.options?.productId))
  const alarmConditions = alarmConditionActions
    .map((action: any) => ({
      type: 'alarmState' as const,
      alarm: {
        alarmConfigId: action.configuration?.alarmConfigId,
        targetType: action.configuration?.targetType || 'device',
        sourceKind: action.configuration?.targetType === 'aiTaskMediaTarget' ? 'visual-ai' : 'iot-device',
        state: action.terms?.[0]?.value === false ? 'normal' : 'warning',
        modes: [],
        options: {
          productId: action.options?.productId,
          deviceId: action.options?.deviceId,
          alarmConfigName: action.options?.name,
          sceneId: action.options?.sceneId,
          sceneName: action.options?.sceneName,
          taskTarget: action.options?.taskTarget,
          taskTargetName: action.options?.taskTargetName,
        },
      },
      actionId: action.actionId,
    }))
  const timeRanges = [...new Map([
    ...findTimeRanges(scene.terms || []),
    ...(scene.branches || []).flatMap((branch: any) => findTimeRanges(branch.when || [])),
    ...manualTimeRangeGates.flatMap((action: any) => findTimeRanges(action.terms || [])),
  ].map(range => [`${range.start}-${range.end}`, range])).values()]
  // 保存过的快捷时间条件保留分组语义；旧规则没有该前端元数据时继续按规则树回显。
  const savedTimeConditions = Array.isArray(scene.options?.quickTimeConditions)
    ? scene.options.quickTimeConditions.filter((condition: any) => condition?.type === 'timeRange' && Array.isArray(condition.ranges))
    : []
  const savedEffectivePeriodConditions = savedTimeConditions.filter((condition: any) => condition.source === 'effective-period')
  const conditionActionSet = new Set([...deviceConditionActions, ...alarmConditionActions])
  const conditionActionMap = new Map<any, SceneConditionForm>([
    ...deviceConditionActions.map((action: any, index: number) => [action, actionConditions[index]]),
    ...alarmConditionActions.map((action: any, index: number) => [action, alarmConditions[index]]),
  ])
  const orderedActionConditions = sourceActions.flatMap((action: any) => conditionActionMap.get(action) || [])
  const form = {
    ...defaultForm(),
    id: scene.id,
    editorMode: scene.options?.editorMode === 'detail' ? 'detail' : 'quick',
    branchId: scene.branches?.[0]?.branchId,
    process: scene.branches?.[0]?.process ? {
      config: scene.branches[0].process, options: scene.branches[0].options?.processOptions,
    } : undefined,
    legacyActions: rawSourceActions.some((action: any) => action.executor !== PROCESS_EXECUTOR),
    comparisons: decoded?.rows || [],
    triggerReading: decoded?.reading,
    name: scene.name,
    description: scene.description,
    summary: scene.options?.summary || '',
    summaryTitle: scene.options?.summaryTitle || scene.options?.summary || '',
    // 无限制的防抖不会生成 shakeLimit；只有左侧快捷时段才能使面板回显为开启，右侧独立时间条件不受影响。
    debounceEnabled: device.operation?.operator === 'state' ? false : (!aiEventRecognitionRule && Boolean(shakeLimit.enabled)) || savedEffectivePeriodConditions.length > 0,
    debounceLimitEnabled: !aiEventRecognitionRule && Boolean(shakeLimit.enabled),
    debounceMode: shakeLimit.continuous ? 'continuous' : 'interval',
    debounceTime: Number(shakeLimit.time || 60),
    productId: device.productId,
    productName: scene.options?.trigger?.productName || '',
    allDevices: device.selector === 'all',
    dynamicScope: ['space', 'device-group'].includes(device.selector),
    dynamicScopeType: device.selector === 'space' ? 'space' : 'device-group',
    // 原生详细规则的设备名称也可能只保存在 selectorValues，回显时保留这些显示名。
    scopeOptions: { ...device.options, names: selectorValues.map((item: any, index: number) => item.name || device.options?.names?.[index] || String(item.value)) },
    groupIds: ['space', 'device-group'].includes(device.selector) ? selectorValues.map((item: any) => String(item.value)) : [],
    deviceIds: device.selector === 'fixed' ? selectorValues.map((item: any) => String(item.value)) : [],
    propertyId: property?.id || propertyTriggerTerm?.column?.slice('properties.'.length, -'.current'.length),
    propertyName: scene.options?.trigger?.action,
    eventId: device.operation?.eventId,
    eventName: scene.options?.trigger?.action,
    eventOutputId: event?.id || scene.branches?.[0]?.options?.eventOutputId || eventTriggerTerm?.column?.replace(/^event\.data\./, ''),
    eventTermType: eventTriggerTerm?.termType || 'eq',
    eventTermValue: eventTriggerTerm?.termType === 'notnull' ? undefined : eventTriggerTerm?.value,
    deviceState: String(deviceStateTriggerTerm?.value) === '1' ? 'online' : deviceStateTriggerTerm ? 'offline' : 'any',
    deviceStateTriggerMode: branchShakeLimit.enabled && branchShakeLimit.continuous ? 'sustained' : 'immediate',
    deviceStateSustainedTime: Number(branchShakeLimit.time || 30),
    termType: propertyTriggerTerm?.termType || 'eq',
    termValue: propertyTriggerTerm?.termType === 'notnull' ? undefined : propertyTriggerTerm?.value,
    alarm: {
      alarmConfigId: trigger.configuration?.alarmConfigId,
      targetType: trigger.configuration?.targetType,
      sourceKind: trigger.configuration?.targetType === 'aiTaskMediaTarget' ? 'visual-ai' : 'iot-device',
      modes: trigger.configuration?.modes || [],
      options: trigger.configuration?.options,
    },
    aiEvent: {
      sceneId: trigger.configuration?.sceneId,
      sceneName: scene.options?.trigger?.aiEvent?.sceneName,
      taskTarget: trigger.configuration?.taskTarget,
      taskTargetName: scene.options?.trigger?.aiEvent?.taskTargetName,
      mediaTargets: toAiEventMediaTargets(
        trigger.configuration || {},
        scene.options?.trigger?.aiEvent?.mediaNames || [],
        scene.options?.trigger?.aiEvent?.mediaEntityIds || [],
      ),
      condition: trigger.type === 'ai-event' ? aiEventConditionFromTerms(aiEventTerms) : undefined,
      recognitionRule: aiEventRecognitionRule,
    },
    additionalConditions: [...(savedTimeConditions.length ? savedTimeConditions : timeRanges.length ? [{ type: 'timeRange' as const, ranges: timeRanges }] : []), ...orderedActionConditions],
    actions: sourceActions.filter((action: any) => !conditionActionSet.has(action)).flatMap((action: any) => {
      if (action.executor === 'delay') return [{ actionId: action.actionId, type: 'delay', time: action.delay?.time, unit: action.delay?.unit, options: action.options }]
      if (action.executor === 'device' || action.executor === 'collector') {
        return [{ actionId: action.actionId, type: action.executor, config: action[action.executor], options: action.options }]
      }
      if (action.executor === 'sceneNotify') return [{ actionId: action.actionId, type: 'sceneNotify', config: action.configuration, options: action.options }]
      if (action.executor === PROCESS_EXECUTOR) return [{ actionId: action.actionId, type: PROCESS_EXECUTOR, config: action.configuration, options: action.options }]
      return []
    }),
  } as SceneLinkageForm
  if (trigger.type === 'manual') form.triggerKind = 'manual'
  else if (trigger.type === 'timer') parseTimer(trigger.timer, form)
  else if (trigger.type === 'collector') {
    form.triggerKind = 'collector'
    form.collector = trigger.collector
    form.collectorOptions = scene.options?.trigger
  }
  else if (device.operation?.operator === 'reportEvent') form.triggerKind = 'event'
  else if (device.operation?.operator === 'online') form.triggerKind = 'online'
  else if (device.operation?.operator === 'offline') form.triggerKind = 'offline'
  else if (device.operation?.operator === 'state') form.triggerKind = 'state'
  else if (trigger.type === 'alarm') form.triggerKind = 'alarm'
  else if (trigger.type === 'metric') {
    form.triggerKind = 'metric'
    form.metric = { ...scene.options?.trigger?.metric, configId: trigger.configuration?.configId, outputId: trigger.configuration?.outputId }
  }
  else if (trigger.type === 'ai-event') form.triggerKind = 'ai-event'
  else form.triggerKind = 'property'
  // 旧标签只有路径。用原草稿的触发来源补全身份，避免换源后按新字段回填。
  const fieldId = form.metric?.outputId || (form.triggerKind === 'event' ? form.eventOutputId : form.propertyId)
  const origin = form.metric?.configId ? ['metric', form.metric.configId] : form.eventId ? ['event', form.eventId] : undefined
  if (form.triggerReading && origin && !form.triggerReading.origin) form.triggerReading.origin = origin
  if (fieldId && origin) {
    for (const { left } of form.comparisons) {
      if (left.path && !left.fieldId) Object.assign(left, { fieldId, origin })
    }
  }
  return form
}

const timerCron = (form: SceneLinkageForm) => {
  if (form.triggerKind === 'interval') {
    return form.intervalUnit === 'seconds'
      ? `0/${form.interval} * * * * ?`
      : form.intervalUnit === 'hours'
      ? `0 0 0/${form.interval} * * ?`
      : `0 0/${form.interval} * * * ?`
  }
  if (form.triggerKind === 'date' && form.dateTime) {
    const date = new Date(form.dateTime)
    return `0 ${date.getMinutes()} ${date.getHours()} ${date.getDate()} ${date.getMonth() + 1} ? ${date.getFullYear()}`
  }
  const [hour = '08', minute = '00'] = form.repeatTime.split(':')
  const repeatMode = form.repeatMode === 'custom' ? form.repeatCustomMode : form.repeatMode
  if (repeatMode === 'monthly') {
    return `0 ${minute} ${hour} ${form.repeatMonthDays.join(',')} * ?`
  }
  const days = repeatMode === 'weekdays'
    ? '1,2,3,4,5'
    : repeatMode === 'weekends'
      ? '6,7'
      : repeatMode === 'weekly'
        ? form.repeatWeekdays.join(',')
        : '*'
  return `0 ${minute} ${hour} ? * ${days}`
}

export const hasTriggerTerm = (type?: string, value?: unknown) =>
  type === 'notnull' || (value !== undefined && value !== null && value !== '')

// 规则引擎会忽略未提供 value 的叶子。沿用详细编辑器的一元判断格式，不把占位值回填为阈值。
const triggerTerm = (column: string, termType = 'eq', value?: string | number | boolean) => ({
  column, termType, value: termType === 'notnull' ? { source: 'manual', value: 1 } : value,
})

export const fixedTriggerDevice = (form: Pick<SceneLinkageForm, 'allDevices' | 'dynamicScope' | 'deviceIds'>) =>
  !form.allDevices && !form.dynamicScope && form.deviceIds.length === 1 ? form.deviceIds[0] : undefined

export const buildTrigger = (form: SceneLinkageForm): Record<string, any> => {
  const isDeviceTrigger = triggerProvider(form.triggerKind) === 'device'
  const selectorValues = form.dynamicScope
    ? form.groupIds.map(value => ({ value }))
    : form.deviceIds.map((value, index) => ({ value, name: form.scopeOptions.names?.[index] }))
  return form.triggerKind === 'manual'
    ? { type: 'manual', configuration: {} }
    : isDeviceTrigger
      ? {
          type: 'device',
          device: {
            productId: form.productId,
            ...(!form.allDevices && !form.dynamicScope && { source: 'fixed' }),
            selector: form.allDevices ? 'all' : form.dynamicScope ? form.dynamicScopeType : 'fixed',
            selectorValues,
            options: form.scopeOptions,
            operation: {
              operator: form.triggerKind === 'event' ? 'reportEvent' : form.triggerKind === 'online' ? 'online' : form.triggerKind === 'offline' ? 'offline' : form.triggerKind === 'state' ? 'state' : 'reportProperty',
              ...(form.triggerKind === 'event' ? { eventId: form.eventId } : {}),
            },
          },
        }
      : form.triggerKind === 'metric'
        ? { type: 'metric', configuration: { configId: form.metric?.configId, outputId: form.metric?.outputId } }
      : form.triggerKind === 'alarm'
        ? {
            type: 'alarm',
            // sourceKind 是编辑器状态；运行时仍只读取通用告警 Trigger 的标准配置。
            configuration: (({ sourceKind: _sourceKind, ...configuration }) => configuration)(form.alarm),
          }
        : form.triggerKind === 'ai-event'
          ? {
              type: 'ai-event',
              configuration: {
                sceneId: form.aiEvent.sceneId,
                taskTarget: form.aiEvent.taskTarget,
                mediaTargets: (form.aiEvent.mediaTargets || []).map(target => ({
                  deviceId: target.deviceId,
                  channelId: target.channelId,
                })),
              },
            }
        : form.triggerKind === 'collector'
          ? { type: 'collector', collector: form.collector }
          : { type: 'timer', timer: { trigger: 'cron', cron: timerCron(form) } }
}

/** 新配置优先使用分支过程。仅在回读旧配置时识别过程节点。 */
export function sceneProcess(form: SceneLinkageForm) {
  return form.process ?? form.actions.find(action => action.type === PROCESS_EXECUTOR)
}

// 保存前一次性固定身份。预览、解析变量与构造请求都不回写正在编辑的草稿。
export function ensureSceneIds(form: SceneLinkageForm) {
  form.branchId ??= randomNumber()
  for (const item of form.additionalConditions) {
    if (item.type !== 'timeRange') item.actionId ??= randomNumber()
  }
  for (const item of form.actions) item.actionId ??= randomNumber()
}

export const buildRequest = (form: SceneLinkageForm, conditionColumns: SceneConditionColumns = {}, reading = form.triggerReading) => {
  const buildTriggerOptions = () => {
    if (form.triggerKind === 'collector') return { ...form.collectorOptions }
    const triggerTypes: Record<Exclude<SceneTriggerKind, 'collector'>, string> = {
      manual: '手动触发', repeat: '重复时间', date: '日期时间', interval: '间隔时间',
      property: '属性上报', event: '事件上报', online: '上线', offline: '离线', state: '设备状态变化', alarm: '告警状态变化', 'ai-event': '视觉事件', metric: '指标变化',
    }
    return {
      name: form.scopeOptions.names?.join('、') || form.productName || '',
      productName: form.productName || '',
      type: form.multiTriggers?.length ? '多条件触发' : triggerTypes[form.triggerKind],
      ...(form.triggerKind === 'metric' ? { metric: form.metric } : {}),
      action: form.triggerKind === 'property' ? form.propertyName || form.propertyId : form.triggerKind === 'event' ? form.eventName || form.eventId : '',
      selector: form.allDevices ? 'all' : form.dynamicScope ? form.dynamicScopeType : 'fixed',
      aiEvent: form.triggerKind === 'ai-event' ? {
        sceneName: form.aiEvent.sceneName,
        taskTargetName: form.aiEvent.taskTargetName,
        mediaNames: form.aiEvent.mediaTargets?.map(target => target.name || `${target.deviceId}/${target.channelId}`),
        mediaEntityIds: form.aiEvent.mediaTargets?.map(target => target.entityId),
      } : undefined,
    }
  }
  const buildActionOptions = (action: SceneActionForm) => {
    if (action.type === 'delay') return { name: `延迟 ${action.time || 1} ${action.unit || 'seconds'}` }
    if (action.type === 'device') {
      const config = action.config || {}
      const selectorValues = config.selectorValues || []
      return {
        ...action.options,
        type: action.options?.type || '设备动作',
        name: selectorValues.map((item: any) => item.name || item.value).join('、') || (config.selector === 'all' ? '全部设备' : action.options?.name || ''),
        productName: config.options?.productName || config.productName || action.options?.productName || '',
        propertiesName: config.options?.propertiesName || action.options?.propertiesName || config.message?.functionId || config.message?.properties?.[0] || Object.keys(config.message?.properties || {})[0] || '',
        ...config.options,
      }
    }
    return action.options && Object.keys(action.options).length ? action.options : { type: action.type, name: action.type }
  }
  let trigger = buildTrigger(form)
  // 场景运行时在分支层执行防抖；触发器上的 shakeLimit 仅用于兼容旧规则。
  const debounceShakeLimit = form.debounceEnabled && form.debounceLimitEnabled && form.triggerKind !== 'state'
    ? {
        enabled: true,
        time: form.debounceTime,
        threshold: 1,
        continuous: form.debounceMode === 'continuous',
        alarmFirst: form.debounceMode !== 'continuous',
        outputFirst: form.debounceMode !== 'continuous',
        rolling: false,
      }
    : undefined
  const aiEventRecognitionRule = !form.multiTriggers?.length && form.triggerKind === 'ai-event' ? form.aiEvent.recognitionRule : undefined
  const aiEventShakeLimit = aiEventRecognitionRule
    ? aiEventRecognitionRule.type === 'hits'
      ? {
          enabled: true,
          time: aiEventRecognitionRule.time,
          threshold: aiEventRecognitionRule.threshold,
          continuous: false,
          alarmFirst: true,
          outputFirst: false,
          rolling: false,
        }
      : {
          enabled: true,
          time: aiEventRecognitionRule.time,
          threshold: 1,
          continuous: true,
          alarmFirst: false,
          outputFirst: false,
          rolling: true,
        }
    : undefined
  const triggerTerms = form.triggerKind === 'property' && form.propertyId && hasTriggerTerm(form.termType, form.termValue)
    ? [triggerTerm(`properties.${form.propertyId}.current`, form.termType, form.termValue)]
    : []
  const eventTriggerTerms = form.triggerKind === 'event' && form.eventOutputId && hasTriggerTerm(form.eventTermType, form.eventTermValue)
    ? [triggerTerm(`event.data.${form.eventOutputId}`, form.eventTermType, form.eventTermValue)]
    : []
  const stateTriggerTerms = form.triggerKind === 'state' && form.deviceState !== 'any'
    ? [{ column: 'deviceState', termType: 'eq', value: form.deviceState === 'online' ? '1' : '-1' }]
    : []
  const aiEventTriggerTerms = form.triggerKind === 'ai-event'
    ? aiEventRecognitionRule
      ? [{ column: 'hitResults', termType: 'eq', value: aiEventRecognitionRule.type === 'hits' ? 1 : 0 }]
      : form.aiEvent.condition
        ? [{
            column: form.aiEvent.condition.column,
            termType: form.aiEvent.condition.termType || 'eq',
            value: form.aiEvent.condition.value,
          }]
        : []
    : []
  // 视觉 AI 告警与通用告警共享配置契约；算法范围以分支条件收窄，不持久化为 Trigger 配置字段。
  const visualAiAlarmTriggerTerms = form.triggerKind === 'alarm'
    && (form.alarm.sourceKind === 'visual-ai' || form.alarm.targetType === 'aiTaskMediaTarget')
    && form.alarm.options?.sceneId
    && form.alarm.options?.taskTarget
    ? [{
        column: 'bizId',
        termType: 'eq',
        value: `${form.alarm.options.sceneId}-${form.alarm.options.taskTarget}`,
      }]
    : []
  const multiTriggers = form.multiTriggers?.length
    ? form.multiTriggers
    : undefined
  if (multiTriggers) {
    trigger = {
      type: 'multi',
      multi: {
        triggers: multiTriggers.map((item, index) => {
          const leaf = buildRequest({
            ...form,
            ...item,
            debounceEnabled: false,
            branchId: undefined,
            process: undefined,
            actions: [],
            comparisons: [],
            additionalConditions: [],
            multiTriggers: undefined,
            triggerReading: item.triggerReading,
          })
          return {
            index: index + 1,
            trigger: leaf.trigger,
            terms: leaf.branches?.[0]?.when || [],
            shakeLimit: leaf.branches?.[0]?.shakeLimit,
            ...(leaf.branches?.[0]?.condition && { condition: leaf.branches[0].condition }),
            options: { ...leaf.options.trigger, ...leaf.branches?.[0]?.options },
          }
        }),
      },
    }
  }
  let deviceConditionIndex = 0
  let alarmStateConditionIndex = 0
  const conditionActions = form.additionalConditions.flatMap(condition => {
    if (condition.type === 'timeRange') return []
    if (condition.type === 'deviceProperty') {
      const column = conditionColumns.devicePropertyColumns?.[deviceConditionIndex++]
      return [{
        actionId: condition.actionId ?? randomNumber(),
        executor: 'device-data',
        configuration: {
          productId: condition.productId,
          selector: {
            selector: condition.selector,
            selectorValues: condition.selectorValues,
            options: condition.options,
            source: 'fixed',
            upperKey: '',
          },
          properties: [condition.propertyId],
        },
        terms: column ? [{ column, termType: condition.termType, value: condition.value }] : [],
        options: {
          type: '获取设备信息',
          name: condition.options?.name || condition.selectorValues.map(item => item.name || item.value).join('、') || (condition.selector === 'all' ? '全部设备' : ''),
          productName: condition.options?.productName || '',
          propertiesName: condition.options?.propertiesName || condition.propertyId,
        },
      }]
    }
    const alarm = condition.alarm
    const visualAiAlarm = alarm.sourceKind === 'visual-ai' || alarm.targetType === 'aiTaskMediaTarget'
    return [{
      actionId: condition.actionId ?? randomNumber(),
      executor: 'alarm-record-query',
      configuration: {
        alarmConfigId: alarm.alarmConfigId,
        targetType: visualAiAlarm ? 'aiTaskMediaTarget' : 'device',
        ...(visualAiAlarm ? {} : {
          productId: alarm.options?.productId,
          deviceId: alarm.options?.deviceId,
        }),
      },
      terms: [{ column: conditionColumns.alarmStateColumns?.[alarmStateConditionIndex++] || '', termType: 'eq', value: alarm.state !== 'normal' }],
      options: {
        type: '获取告警记录',
        name: alarm.options?.alarmConfigName || '',
        ...(visualAiAlarm ? {
          sceneId: alarm.options?.sceneId,
          sceneName: alarm.options?.sceneName,
          taskTarget: alarm.options?.taskTarget,
          taskTargetName: alarm.options?.taskTargetName,
        } : {
          productId: alarm.options?.productId,
          deviceId: alarm.options?.deviceId,
        }),
      },
    }]
  })
  // 左侧生效时段是防抖的快捷模板；右侧新增的时间条件独立生效，不能随防抖开关被移除。
  const timeConditions = form.additionalConditions
    .filter((condition): condition is Extract<SceneConditionForm, { type: 'timeRange' }> => condition.type === 'timeRange')
    .filter(condition => condition.source !== 'effective-period' || form.debounceEnabled)
  const createTimeTerm = (start: string, end: string) => ({
    column: '_now',
    value: { source: 'manual', value: [start, end].map(time => time.length === 5 ? `${time}:00` : time) },
    type: 'and',
    termType: 'btw',
    options: [],
    terms: [],
  })
  // 同一个时间条件内的多个时段为“或”；左侧模板和右侧多个时间条件之间保持“且”。
  const timeConditionTerms = timeConditions.map(condition => ({
    type: 'and',
    termType: 'eq',
    options: [],
    terms: condition.ranges.map((range, index) => range.start > range.end
      ? {
          type: index ? 'or' : 'and',
          termType: 'eq',
          options: [],
          terms: [
            createTimeTerm(range.start, '23:59:59'),
            { ...createTimeTerm('00:00', range.end), type: 'or' },
          ],
        }
      : {
          ...createTimeTerm(range.start, range.end),
          type: index ? 'or' : 'and',
        }),
  }))
  // 已有串行动作保留原判断位置。新过程场景的所有条件都在进入动作前求值。
  const legacy = form.legacyActions || conditionActions.length || form.actions.some(action => action.type !== PROCESS_EXECUTOR)
  if (form.process && (legacy || form.actions.length)) throw new Error('Cannot mix a process with legacy actions')
  const threshold = !legacy && !multiTriggers && reading
    ? form.triggerKind === 'property' && triggerTerms.length && reading.id === form.propertyId
      ? triggerComparison(reading, form.termType, form.termValue)
      : form.triggerKind === 'event' && eventTriggerTerms.length && reading.id === form.eventOutputId
        ? triggerComparison(reading, form.eventTermType || 'eq', form.eventTermValue) : undefined
    : undefined
  const rows = form.comparisons || []
  const { condition, labels } = encodeConditions(threshold ? [threshold, ...rows] : rows)
  if (condition && (legacy || form.actions.length > 1)) throw new Error('Object conditions require one process action')
  const manualTimeRangeGate = legacy && form.triggerKind === 'manual' && timeConditionTerms.length
    ? [{
        executor: 'delay',
        delay: { time: 0, unit: 'seconds' },
        terms: timeConditionTerms,
        options: { [MANUAL_TIME_RANGE_GATE]: true },
      }]
    : []
  // 串行节点以前一动作的 terms 控制后续节点，条件动作本身不会替代用户配置的执行动作。
  const actions = [...manualTimeRangeGate, ...conditionActions, ...form.actions.map(action => {
    const actionId = action.actionId ?? randomNumber()
    const options = buildActionOptions(action)
    if (action.type === PROCESS_EXECUTOR) return { actionId, executor: action.type, configuration: action.config, options }
    if (action.type === 'delay') return { actionId, executor: 'delay', delay: { time: action.time || 1, unit: action.unit || 'seconds' }, options }
    if (action.type === 'sceneNotify') {
      const { template: _template, ...configuration } = action.config || {}
      return { actionId, executor: action.type, configuration, options }
    }
    return { actionId, executor: action.type, [action.type]: action.config, options }
  })]
  // 分支模式会禁用触发 SQL 的 where，属性触发条件必须放在首分支中才能拦截动作。
  const branchWhen = multiTriggers ? timeConditionTerms : [
    ...(!threshold ? [...triggerTerms, ...eventTriggerTerms] : []),
    ...stateTriggerTerms,
    ...aiEventTriggerTerms,
    ...visualAiAlarmTriggerTerms,
    ...(!legacy || form.triggerKind !== 'manual' ? timeConditionTerms : []),
  ]
  const branchId = form.branchId ?? randomNumber()
  const branches = [{
    when: branchWhen,
    ...(!legacy && { condition, options: { conditionLabels: labels, processOptions: form.process?.options, triggerFieldId: threshold ? reading?.id : null,
        eventOutputId: !threshold && form.triggerKind === 'event' ? form.eventOutputId || null : null } }),
    process: form.process?.config,
    then: form.process ? undefined : [{ parallel: false, actions }],
    branchId,
    branchName: '条件 1',
    executeAnyway: true,
    shakeLimit: aiEventShakeLimit || debounceShakeLimit || (!multiTriggers && form.triggerKind === 'state' && form.deviceStateTriggerMode === 'sustained' ? {
      enabled: true,
      time: form.deviceStateSustainedTime,
      threshold: 1,
      continuous: true,
      alarmFirst: false,
      outputFirst: false,
      rolling: true,
    } : {
      enabled: false,
      time: 1,
      threshold: 1,
      alarmFirst: true,
    }),
  }]
  // 原版场景编辑器用 options.when 维护分支的展示状态，缺失会在加载时直接调用 undefined.map。
  const branchOptions = branches.map((branch, index) => ({
    terms: branch.when,
    branchName: branch.branchName,
    key: branch.branchId,
    executeAnyway: branch.executeAnyway,
    groupIndex: index + 1,
  }))
  return {
    id: form.id,
    name: form.name,
    description: form.description,
    options: {
      editorMode: form.editorMode || 'quick',
      summary: form.summary,
      summaryTitle: form.summaryTitle || form.summary,
      quickTimeConditions: timeConditions,
      trigger: buildTriggerOptions(),
      when: branchOptions,
    },
    trigger,
    terms: [],
    actions: [],
    branches,
    parallel: false,
  }
}
