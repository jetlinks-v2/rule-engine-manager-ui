import { notificationRecipientCapabilities, queryNotificationRecipientNotifier } from '@jetlinks-web-core/api/notificationRecipients'
import type { NotificationRecipient, NotificationRecipientType } from '@jetlinks-web-core/api/notificationRecipients'
import { request } from '@jetlinks-web/core'
import { parseJsonResponseWithPrecision } from '@jetlinks-web-core/utils/json'
import { IOT_DEVICE_LIST_EXCLUDED_ACCESS_PROVIDERS } from './deviceListDefaultTerms'
import { toSceneNotifyMethods } from '../utils/sceneNotify'

export type { NotificationRecipient }

export type SceneEntity = Record<string, any>

export interface SceneProcessProgress {
  state: 'pending' | 'attention' | 'completed' | 'failed' | 'accepted'
  status: string
  step?: string
  reason?: string
  validUntil?: number
  expired: boolean
  canRedrive: boolean
  resolutionOperationId?: string
  canConfirm?: boolean
}

export const getSceneProcessProgress = (id: string) =>
  request.get(`/process/executions/${encodeURIComponent(id)}`)

export const recoverSceneProcess = (id: string, data: { requestId: string; reason: string }) =>
  request.post(`/process/executions/${encodeURIComponent(id)}/_redrive`, data)

export const resolveSceneProcess = (id: string, operation: string, data: { requestId: string; reason: string; decision: 'completed' | 'rejected' }) =>
  request.post(`/process/executions/${encodeURIComponent(id)}/operations/${encodeURIComponent(operation)}/_resolve`, data)

export interface SceneRuntimeInfo {
  instanceId: string
  nodeId?: string
  executor?: string
  serverId?: string | null
  executionCount: number
  errorCount: number
  lastExecutionTime: number
}

/** 当前存活任务的运行指标；禁用、重建或重启后清空，只读返回。 */
export type SceneDetail = SceneEntity & {
  runtimeInfo?: SceneRuntimeInfo | null
}

/** 场景通知的持久化配置；展示名称仅保存在动作 options。 */
export interface SceneNotifyConfig {
  notifyChannelIds?: string[]
  userIds?: string[]
  dimensions?: NotificationRecipient[]
  useThirdPartyRelation?: boolean
}

export interface SceneNotifyMethod {
  id: string
  providerId: string
  name: string
  channelProvider: string
  /** 固定目标和组织角色能力与视觉告警共用。 */
  fixedRecipient?: boolean
  templateId?: string
  notifierId?: string
  recipientTypes?: NotificationRecipientType[]
}

export interface SceneNotifyUser {
  id: string
  name: string
  username?: string
  email?: string
  telephone?: string
  orgName?: string
}

export interface SceneProviderInfo {
  subject?: { type?: string; idKey: string; typeKey?: string }
  provider: string
  name?: string
  description?: string
  reliableExecution?: boolean
  processInputs?: boolean
}

export interface AiTaskTargetOption {
  value: string
  text: string
  description?: string
}

export interface AiSceneTreeOption {
  id: string
  name: string
  aliases?: string
  children: AiTaskTargetOption[]
}

export interface AiVisualAlarmTaskOption {
  id: string
  name: string
  sceneId: string
  alarmLevel?: number
  timerPeriodSpec?: Record<string, unknown> | null
  sourceCount?: number
  state?: string | { value?: string, text?: string }
  taskTargets: AiTaskTargetOption[]
}

export interface AiVisualAlarmTask {
  id: string
  name: string
  type: string
  enabled?: boolean
  trigger?: { type?: string; config?: { sceneId?: string; taskTarget?: string; targets?: unknown[] } }
  actions?: Array<{ type: string; config?: { alarmLevel?: number; timerPeriodSpec?: Record<string, unknown> | null } }>
}

export interface AiEventMediaDevice {
  id: string
  name?: string
  provider?: string
  createTime?: number
}

export interface AiEventMediaChannel {
  id: string
  deviceId: string
  channelId?: string
  /** 设备映射来源不通过媒体播放接口预览。 */
  mappingType?: 'event' | 'property'
  name?: string
  image?: string
  others?: { playerScreenshotCover?: string }
  status?: { value?: string; text?: string }
  modelConfigured?: boolean
}

export interface AiEventSpace {
  id: string
  name?: string
  children?: AiEventSpace[]
}

export interface AiEventCameraBindingStatus {
  cloudChannelEntityId: string
  info?: Array<{
    sceneId?: string
    taskTarget?: string
    state?: string | { value?: string }
  }>
}

export interface ProtocolUnit {
  id?: string
  value?: string
  name?: string
  text?: string
  symbol?: string
}

const pendingProductRequests = new Map<string, Promise<any>>()
const pendingDeviceQueries = new Map<string, Promise<any>>()

const mergePendingQuery = <T>(key: string, loader: () => Promise<T>) => {
  const pending = pendingDeviceQueries.get(key)
  if (pending) return pending as Promise<T>
  const requestPromise = loader()
  pendingDeviceQueries.set(key, requestPromise)
  requestPromise.then(
    () => pendingDeviceQueries.delete(key),
    () => pendingDeviceQueries.delete(key),
  )
  return requestPromise
}

/** 列表详情按需返回最近执行时间；规则选择等普通查询继续使用通用查询接口。 */
export const queryScenes = (data: Record<string, any>) =>
  request.post('/scene/detail/_query', data)

export const getSceneDetail = (id: string) =>
  request.get<SceneEntity>(`/scene/${id}`)

export const createSceneLinkage = (data: Record<string, any>) =>
  request.post('/scene', data)

export const updateSceneLinkage = (id: string, data: Record<string, any>) =>
  request.put(`/scene/${id}`, data)

export const deleteScene = (id: string) =>
  request.remove(`/scene/${id}`)

export const enableScene = (id: string) =>
  request.put(`/scene/${id}/_enable`)

export const disableScene = (id: string) =>
  request.put(`/scene/${id}/_disable`)

export const executeScene = (id: string) =>
  request.post(`/scene/${id}/_execute`)

export const queryProducts = (data: Record<string, any>) =>
  request.post('/device/product/_query', {
    ...data,
    terms: [
      {
        column: 'accessProvider',
        termType: 'nin',
        value: [...IOT_DEVICE_LIST_EXCLUDED_ACCESS_PROVIDERS],
      },
      ...(data.terms ?? []),
    ],
  })

export const queryDevices = (data: Record<string, any>) =>
  mergePendingQuery(`devices:no-paging:${JSON.stringify(data)}`, () =>
    request.post('/device-instance/_query/no-paging?paging=false', data),
  )

export const queryDevicesPage = (data: Record<string, any>) =>
  mergePendingQuery(`devices:page:${JSON.stringify(data)}`, () =>
    request.post('/device-instance/_query', data),
  )

export const getDeviceDetail = (id: string) =>
  request.get(`/device-instance/${encodeURIComponent(id)}/detail`, undefined, { transformResponse: parseJsonResponseWithPrecision })

export const getProduct = (id: string) => {
  const pending = pendingProductRequests.get(id)
  if (pending) return pending

  // 场景编辑需要使用产品的最新物模型；这里只合并并发请求，不缓存已完成结果。
  const requestPromise = request.get(`/device-product/${id}`, undefined, { transformResponse: parseJsonResponseWithPrecision })
  pendingProductRequests.set(id, requestPromise)
  requestPromise.then(
    () => pendingProductRequests.delete(id),
    () => pendingProductRequests.delete(id),
  )
  return requestPromise
}

export const queryDeviceAlarmPreprocesses = (data: Record<string, any>) =>
  request.post('/message/preprocessor/device-alarm/_query', data)

export const queryAiSceneTree = (data: Record<string, any>) =>
  request.post('/ai/scene/tree/_query', data)

/** Loads the complete scene-package tree so algorithm choices never depend on a camera binding. */
export const queryAiSceneTreeNoPaging = () =>
  request.post('/ai/scene/tree/_query/no-paging', { paging: false })

export const queryAiAlarmSceneTree = (data: Record<string, any>) =>
  request.post('/ai/scene/alarm/tree/_query', data)

/** JSON 标量条件交给 ORM 按数据库方言转换，分页前先限定业务类型和场景算法。 */
export const queryAiVisualAlarmTasks = (data: Record<string, any>, scope: { sceneId?: string; taskTarget?: string } = {}) =>
  request.post('/ai/trigger/tasks/_query', {
    ...data,
    terms: [
      { column: 'type', termType: 'eq', value: 'visualAlarm' },
      ...Object.entries(scope).filter(([, value]) => value).map(([key, value]) => ({
        column: 'trigger', termType: 'json_value', value: { path: `$.config.${key}`, termType: 'eq', value },
      })),
      ...(data.terms?.length ? [{ terms: data.terms }] : []),
    ],
  })

export const getAiVisualAlarmTask = (id: string) =>
  request.get(`/ai/trigger/tasks/${encodeURIComponent(id)}`) as Promise<{ result: AiVisualAlarmTask }>

// 区域、网关和通道接口均在服务端执行资产权限过滤；场景联动仅按来源组织展示，不能在前端补造权限条件。
export const queryAiEventSpaceTree = () =>
  request.post<AiEventSpace[]>('/space/detail/_tree', {
    paging: false,
    terms: [],
    sorts: [{ name: 'sortIndex', order: 'asc' }, { name: 'createTime', order: 'asc' }],
  }, { params: { assetType: 'device' } })

export const queryAiEventSpaceChannels = (spaceIds: string[], data: Record<string, any> = {}) =>
  request.post<AiEventMediaChannel[]>('/media/channel/_query', {
    pageIndex: 0,
    pageSize: 18,
    ...data,
    terms: [{ column: 'channelId', termType: 'space-bind$channel', value: spaceIds }, ...(data.terms ?? [])],
    sorts: data.sorts ?? [{ name: 'createTime', order: 'desc' }],
  })

/** Queries cloud media channels directly for the quick visual-event picker. */
export const queryAiEventChannels = (data: Record<string, any> = {}) =>
  request.post<AiEventMediaChannel[]>('/media/channel/_query', {
    pageIndex: 0,
    pageSize: 18,
    ...data,
    sorts: data.sorts ?? [{ name: 'createTime', order: 'desc' }],
  })

export const queryAiEventMediaGateways = (data: Record<string, any> = {}) =>
  request.post<AiEventMediaDevice[]>('/media/device/_query', {
    pageIndex: 0,
    pageSize: 30,
    ...data,
    terms: [{ column: 'provider', termType: 'eq', value: 'agent-media-device-gateway' }, ...(data.terms ?? [])],
    sorts: data.sorts ?? [{ name: 'createTime', order: 'desc' }],
  })

export const queryAiEventMediaDeviceChannels = (deviceId: string, data: Record<string, any> = {}) =>
  request.post<AiEventMediaChannel[]>(`/media/device/${encodeURIComponent(deviceId)}/channel/_query`, {
    pageIndex: 0,
    pageSize: 18,
    ...data,
    sorts: data.sorts ?? [{ name: 'createTime', order: 'desc' }],
  })

/**
 * Queries the visual-algorithm bindings for cloud media channels.
 * Omitting `sceneId` and `taskTarget` returns all bindings, which quick configuration uses to
 * derive the selectable scene and algorithm after a camera is chosen.
 */
export const queryAiEventCameraBindingStatus = (data: {
  cloudChannelEntityIds: string[]
  sceneId?: string
  taskTarget?: string
}) => request.post<AiEventCameraBindingStatus[]>('/ai/edge/task/channel/bind/_query', {
  cloudChannelEntityIds: data.cloudChannelEntityIds,
  ...(data.sceneId ? { sceneIds: [data.sceneId] } : {}),
  ...(data.taskTarget ? { taskTargets: [data.taskTarget] } : {}),
}, { hiddenError: true })

export const querySceneRecordsByScene = (id: string, data: Record<string, any>) =>
  request.post(`/scene/${id}/record/_query`, data)

export const querySceneContextRecords = (id: string, contextId: string, data: Record<string, any>) =>
  request.post(`/scene/${id}/record/${contextId}/_query`, data)

export const querySceneNotifyChannels = () =>
  request.get('/notify/channel/all')

/** 两种场景编辑模式共用当前用户可访问的通知渠道。 */
export async function querySceneNotifyMethods(): Promise<SceneNotifyMethod[]> {
  const response = await querySceneNotifyChannels()
  if (response?.success === false) throw new Error('Notification channels unavailable')
  const result = response?.result ?? response
  const providers = Array.isArray(result) ? result : result?.data
  if (!Array.isArray(providers)) throw new Error('Invalid notification channels')
  const configs = new Map<string, ReturnType<typeof queryNotificationRecipientNotifier>>()
  return Promise.all(toSceneNotifyMethods(providers).map(async method => {
    if (!method.notifierId) return method
    const pending = configs.get(method.notifierId) ?? queryNotificationRecipientNotifier(method.notifierId)
    configs.set(method.notifierId, pending)
    return { ...method, ...notificationRecipientCapabilities(await pending) }
  }))
}

export const queryCurrentSceneNotifyUser = () =>
  request.get('/user/detail')

export const querySceneNotifyUsers = (data: {
  pageIndex?: number
  pageSize?: number
  paging?: boolean
  userIds?: string[]
}) => {
  const { userIds, ...params } = data
  return request.post('/user/detail/_query', {
    ...params,
    terms: userIds?.length
      ? [{ column: 'id', termType: 'in', value: userIds }]
      : undefined,
    sorts: [{ name: 'name', order: 'asc' }],
  })
}

export const querySceneNotifyChannelTemplates = (providerId: string) =>
  request.get(`/notify/channel/${encodeURIComponent(providerId)}/_query-with-templates`)

export const parseSceneVariables = (data: Record<string, any>, params?: Record<string, number>) =>
  request.post('/scene/parse-variables', data, { params })

export const querySceneTermColumns = (data: Record<string, any>) =>
  request.post('/scene/parse-term-column', data)

export interface SceneTriggerField {
  id: string
  name?: string
  path: string[]
  valueType: Record<string, unknown>
  unit?: string
}

export const querySceneTriggerFields = (trigger: Record<string, unknown>, signal?: AbortSignal) =>
  request.post('/scene/trigger/fields', trigger, { signal })

export const querySceneSupportedTriggers = () =>
  request.get<SceneProviderInfo[]>('/scene/trigger/supports')

export const querySceneSupportedActions = () =>
  request.get<SceneProviderInfo[]>('/scene/action/supports')

/** Uses the protocol unit dictionary so thing-model unit IDs never reach user-visible rule text. */
export const queryProtocolUnits = () => request.get<ProtocolUnit[]>('/protocol/units')
