import { request } from '@jetlinks-web/core'
import { collectMetricResources } from '../components/Metric/extensions/registry'
import { loadMetricObjectTypes as loadDeclaredObjectTypes } from '../components/Metric/api'
import { type MetricObjectType } from '../components/Metric/readApi'

export * from './objectSources'
export type SourceObjectType = MetricObjectType
const options = { hiddenError:true }
/** 原对象目录提供默认入口，业务注册增强展示；明确不可用的注册不回退为默认入口。 */
export async function loadMetricObjectTypes():Promise<SourceObjectType[]> {
  const types = await loadDeclaredObjectTypes()
  const resources = collectMetricResources()
  const installed = new Map<string,SourceObjectType>(resources.dimensions.map(({provider})=>[provider.ownerType,
    {id:provider.ownerType,name:typeof provider.label === 'function' ? provider.label() : provider.label,icon:provider.icon}]))
  const declared = new Set(types.map(type=>type.id))
  const roots = new Map<string,SourceObjectType>([...installed].filter(([key])=>declared.has(key)))
  for (const type of [...types].sort((a,b)=>a.id.localeCompare(b.id))) {
    if (!installed.has(type.id) && (resources.declaredDimensions.includes(type.id) || type.expands?.catalogVisible === false)) continue
    const registered = installed.get(type.id)
    roots.set(type.id,{...type,...registered,name:registered?.name || type.i18nName || type.name,icon:type.metricSource?.icon || registered?.icon})
  }
  return [...roots.values()]
}
export async function queryMetricBusinessObjects(type:string,keyword:string,pageIndex=0,
  scopeTerms:{column:string;termType:string;value:unknown}[] = [], signal?:AbortSignal) {
  return queryMetricNavigationObjects(type, {
    pageIndex,pageSize:20,sorts:[{name:'name',order:'asc'},{name:'id',order:'asc'}],terms:[...scopeTerms,
      ...(keyword.trim() ? [{column:'name',termType:'like',value:`%${keyword.trim()}%`}] : [])],
  }, signal)
}
export async function queryMetricNavigationObjects(type:string,query:Record<string,unknown>,signal?:AbortSignal) {
  const response:{status?:number;message?:string;result?:{data:{id:string;name?:string;productId?:string}[];total:number}} = await request.post(`/metric/configs/sources/objects/${encodeURIComponent(type)}/_query`,query,signal ? {...options,signal} : options)
  if (response.status && response.status >= 400) throw new Error(response.message || String(response.status))
  return {data:(response.result?.data || []).map(item=>({...item,name:item.name || item.id})),total:response.result?.total || 0}
}
