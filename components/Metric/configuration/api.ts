import { request } from '@jetlinks-web/core'
import { parseJsonResponseWithPrecision } from '@jetlinks-web-core/utils/json'
import type { MetricApi, MetricConfig } from '../types'
import { metricApi } from '../api'
import type { OverviewItem } from '../overview/api'

export interface ConfigurationPage { data:OverviewItem[]; nextCursor?:string; total:number }
export interface ConfigurationQuery { types:string[]; keyword?:string; cursor?:string; scope?:MetricConfig['scope']; state?:MetricConfig['state']; limit?:number;templateId?:string;independentOnly?:boolean }
export interface ConfigurationSource { configuration:MetricConfig; manageable:boolean; settings:{id:string;name:string;value:unknown}[] }
export type CellStatus = 'missing'|'inherited'|'individual'|'disabled'|'conflict'|'multiple'|'notApplicable'
export interface ConfigurationCell { key:string; status:CellStatus; current:ConfigurationSource[]; sources:ConfigurationSource[]; restricted:boolean }
export interface ConfigurationRow { id:string; name:string; cells:ConfigurationCell[] }
export interface ObjectConfigurationPage { data:ConfigurationRow[]; nextCursor?:string; total?:number|null }
export type ObjectFilter = 'all'|'missing'|'individual'|'disabled'
const options = {hiddenError:true,transformResponse:[parseJsonResponseWithPrecision]}
async function post<T>(url:string, body:unknown, signal?:AbortSignal):Promise<T> {
  const response:{result:T;status?:number;message?:string} = await request.post(url,body,{...options,signal})
  if (response.status && response.status >= 400) throw new Error(response.message || String(response.status))
  return response.result
}
export const configurationApi = {
  query:(query:ConfigurationQuery,signal?:AbortSignal)=>post<ConfigurationPage>('/metric/workspace/configurations/_query',query,signal),
  objects:(query:{type:string;objectId?:string;configurations:string[];keyword?:string;cursor?:string;filter?:ObjectFilter;limit?:number},signal?:AbortSignal)=>post<ObjectConfigurationPage>('/metric/workspace/objects/_query',query,signal),
  adjust:(id:string,sourceRevision:number,configuration:MetricConfig)=>post<MetricConfig>(`/metric/configs/${encodeURIComponent(id)}/adjust`,{sourceRevision,configuration}),
  state:(config:MetricConfig,state:MetricConfig['state'])=>post<MetricConfig>(`/metric/configs/${encodeURIComponent(config.id!)}/state`,{revision:config.revision,state}),
  names:(type:string,ids:string[])=>post<{data:{id:string;name?:string;properties?:{name?:string}}[]}>(`/metric/configs/sources/objects/${encodeURIComponent(type)}/_query`,{pageSize:ids.length,pageIndex:0,terms:[{column:'id',termType:'in',value:ids}]}),
}
export function configurationEditorApi(adjustment:()=>{id:string;revision:number}|undefined):MetricApi {
  return {...metricApi,saveConfig:config=>{const source=adjustment();return source && !config.id ? configurationApi.adjust(source.id,source.revision,config) : metricApi.saveConfig(config)}}
}
