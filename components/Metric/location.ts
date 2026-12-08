import type { LocationQuery, LocationQueryRaw } from 'vue-router'
import type { MetricContext, MetricReference, MetricWorkspaceSelection } from './types'
import type {OverviewQuery} from './overview/api'
export interface MetricConfigurationLocation {type?:string;view:'configuration'|'object';configurations:string[]}
export function metricConfigurationFromQuery(query:LocationQuery):MetricConfigurationLocation {
  const values=Array.isArray(query.metricConfigurationColumns) ? query.metricConfigurationColumns : [query.metricConfigurationColumns]
  const type=typeof query.metricOwnerType==='string' && query.metricOwnerType ? query.metricOwnerType : typeof query.metricConfigurationType==='string' ? query.metricConfigurationType : undefined
  const sameType=!query.metricConfigurationType || query.metricConfigurationType===type
  return {type,view:query.metricConfigurationView==='object' ? 'object' : 'configuration',configurations:sameType ? [...new Set(values.filter((value):value is string=>typeof value==='string' && !!value))].slice(0,6) : []}
}
export function metricConfigurationQuery(query:LocationQueryRaw,value:MetricConfigurationLocation):LocationQueryRaw {
  return {...query,metricOwnerType:query.metricOwnerType ?? (query.metricTask==='configuration' ? '' : undefined),metricConfigurationType:value.type,metricConfigurationView:value.view==='object'?'object':undefined,metricConfigurationColumns:value.configurations.length?value.configurations:undefined}
}

export function metricOverviewFromQuery(query:LocationQuery):OverviewQuery {
  return {window:['1h','24h','7d','31d'].includes(String(query.metricWindow))?query.metricWindow as OverviewQuery['window']:'24h',
    phase:query.metricPhase==='computation'?'computation':'evaluation',
    keyword:typeof query.metricSearch==='string'?query.metricSearch.slice(0,256):'',
    ownerType:typeof query.metricOverviewType==='string'?query.metricOverviewType:''}
}
export function metricOverviewQuery(query:LocationQuery,value:OverviewQuery):LocationQueryRaw {
  return {...query,metricOverview:undefined,metricWindow:value.window==='24h'?undefined:value.window,
    metricPhase:value.phase==='evaluation'?undefined:value.phase,
    metricSearch:value.keyword || undefined,metricOverviewType:value.ownerType || undefined}
}

/** 返回时同时恢复业务对象、所在视图及具体指标，避免页面重建后落到首项。 */
export function metricReturnQuery(query: LocationQueryRaw, context: MetricContext, reference: MetricReference): LocationQueryRaw {
  return {
    ...query, metricOwnerType: context.ownerType, metricOwnerId: context.ownerId,
    metricConfigId: reference.configId, metricOutputId: reference.outputId,
  }
}

export function metricReferenceFromQuery(query: LocationQuery, context: MetricContext): MetricReference | undefined {
  if (query.metricOwnerType !== context.ownerType || query.metricOwnerId !== context.ownerId) return
  return typeof query.metricConfigId === 'string' && typeof query.metricOutputId === 'string'
    ? { configId: query.metricConfigId, outputId: query.metricOutputId } : undefined
}

export function metricWorkspaceSelectionFromQuery(query: LocationQuery): MetricWorkspaceSelection | undefined {
  if(query.metricOwnerType===undefined && typeof query.metricConfigurationType==='string' && query.metricConfigurationType)
    return {ownerType:query.metricConfigurationType,ownerId:''}
  return typeof query.metricOwnerType === 'string' && Boolean(query.metricOwnerType)
    ? { ownerType: query.metricOwnerType, ownerId: typeof query.metricOwnerId==='string' ? query.metricOwnerId : '' } : undefined
}

export function metricWorkspaceQuery(query: LocationQueryRaw, selection?: MetricWorkspaceSelection): LocationQueryRaw {
  const same = selection?.ownerType === query.metricOwnerType && selection?.ownerId === query.metricOwnerId
  return { ...query, metricOwnerType: selection?.ownerType ?? '', metricOwnerId: selection?.ownerId,
    metricTask:undefined,metricConfigurationType:undefined,metricConfigurationView:undefined,metricConfigurationColumns:undefined,
    metricConfigId: same ? query.metricConfigId : undefined, metricOutputId: same ? query.metricOutputId : undefined }
}

export function metricTaskQuery(query:LocationQueryRaw,task:'results'|'configuration',selection?:MetricWorkspaceSelection):LocationQueryRaw {
  return {...metricWorkspaceQuery(query,selection),metricTask:task==='configuration' ? task : undefined}
}

/** 只有离开当前对象或查看范围才检查草稿，自动记忆列和筛选不关闭编辑器。 */
export function metricNavigationKey(query:LocationQuery):string {
  const selection=metricWorkspaceSelectionFromQuery(query)
  return JSON.stringify([selection?.ownerType,selection?.ownerId])
}

/** 当前详情关闭或不可读后，返回业务页不能重新携带 URL 中的旧详情引用。 */
export function metricBusinessQuery(query: LocationQueryRaw, context: MetricContext, reference?: MetricReference): LocationQueryRaw {
  return reference ? metricReturnQuery(query, context, reference) : {
    ...query, metricOwnerType: undefined, metricOwnerId: undefined, metricConfigId: undefined, metricOutputId: undefined,
  }
}

/** 未获取登录身份时不读写范围记忆；JSON 元组避免分隔符碰撞。 */
export function metricScopeKey(userId: string, projectId: string, tenant: string): string {
  return userId ? JSON.stringify([userId, projectId, tenant]) : ''
}
