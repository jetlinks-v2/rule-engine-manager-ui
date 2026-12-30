import { request } from '@jetlinks-web/core'

export interface BusinessEvent { id:string; name:string; description?:string; group?:string; schema:Record<string,unknown> }
export interface BusinessCommand { id:string; name:string; description?:string; inputs?:{id:string;name?:string;valueType?:Record<string,unknown>}[]; output?:Record<string,unknown>; expands?:Record<string,unknown> }
/** 指标桥接声明的候选来源；前端不推断业务来源或执行路由。 */
export interface ObjectSourceCapability {
  id:string; name:string; kind:'query'|'event'|'action'|'property'
  reference:import('../components/Metric/types').MetricSourceReference
  metadata:BusinessCommand & {valueType?:Record<string,unknown>}
  capabilities?:('current'|'history'|'subscribe'|'maintainedHistory')[]
  event?:{transport?:'thingMessage'|'structuredEvent';definitionId:string}
  configurableParameters?:string[]
  bindings?:Record<string,{source:string;value?:unknown}>
  evidenceMapping?:{observedAt?:string}
}
async function read<T>(url:string, signal?:AbortSignal):Promise<T> {
  const response:{status?:number;message?:string;result:T} = await request.get(url,undefined,{ hiddenError:true, signal })
  if (response.status && response.status >= 400) throw new Error(response.message || String(response.status))
  return response.result
}
const objectPath=(type:string,id:string)=>`/metric/configs/sources/objects/${encodeURIComponent(type)}/${encodeURIComponent(id)}`
export const loadObjectSourceCapabilities=(type:string,id:string,signal?:AbortSignal)=>read<ObjectSourceCapability[]>(`${objectPath(type,id)}/capabilities`,signal)
export const loadTypeSourceCapabilities=(type:string,signal?:AbortSignal)=>read<ObjectSourceCapability[]>(`/metric/configs/type/${encodeURIComponent(type)}/capabilities`,signal)
