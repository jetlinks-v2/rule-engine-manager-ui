import { request } from '@jetlinks-web/core'
import { parseJsonResponseWithPrecision } from '@jetlinks-web-core/utils/json'
import type { MetricApi, MetricConfig } from '../types'
import { metricApi } from '../api'
import { queryMetricConfigurations } from './query'
export type { ConfigurationPage, ConfigurationQuery } from './query'

export interface ConfigurationSource { configuration:MetricConfig; manageable:boolean; settings:{id:string;name:string;value:unknown}[] }
export type CellStatus = 'missing'|'inherited'|'individual'|'disabled'|'conflict'|'multiple'|'notApplicable'
export interface ConfigurationCell { key:string; status:CellStatus; current:ConfigurationSource[]; sources:ConfigurationSource[]; restricted:boolean }
export interface ConfigurationRow { id:string; name:string; cells:ConfigurationCell[] }
export interface ObjectConfigurationPage { data:ConfigurationRow[]; nextCursor?:string; total?:number|null }
const options = {hiddenError:true,transformResponse:[parseJsonResponseWithPrecision]}
async function post<T>(url:string, body:unknown, signal?:AbortSignal):Promise<T> {
  const response:{result:T;status?:number;message?:string} = await request.post(url,body,{...options,signal})
  if (response.status && response.status >= 400) throw new Error(response.message || String(response.status))
  return response.result
}
export const configurationApi = {
  query: queryMetricConfigurations,
  objects:(query:{type:string;objectId?:string;configurations:string[];keyword?:string;cursor?:string;limit?:number},signal?:AbortSignal)=>post<ObjectConfigurationPage>('/metric/workspace/objects/_query',query,signal),
  adjust:(id:string,sourceRevision:number,configuration:MetricConfig)=>post<MetricConfig>(`/metric/configs/${encodeURIComponent(id)}/adjust`,{sourceRevision,configuration}),
  state:(config:MetricConfig,state:MetricConfig['state'])=>post<MetricConfig>(`/metric/configs/${encodeURIComponent(config.id!)}/state`,{revision:config.revision,state}),
  names:(type:string,ids:string[])=>post<{data:{id:string;name?:string;properties?:{name?:string}}[]}>(`/metric/configs/sources/objects/${encodeURIComponent(type)}/_query`,{pageSize:ids.length,pageIndex:0,terms:[{column:'id',termType:'in',value:ids}]}),
}
export function configurationEditorApi(adjustment:()=>{id:string;revision:number}|undefined):MetricApi {
  return {...metricApi,saveConfig:config=>{const source=adjustment();return source && !config.id ? configurationApi.adjust(source.id,source.revision,config) : metricApi.saveConfig(config)}}
}
