import { request, type Request } from '@jetlinks-web/core'
import { parseJsonResponseWithPrecision } from '@jetlinks-web-core/utils/json'
import type { MetricReadApi, MetricConfig, MetricTemplate } from '../types'
import type { OverviewItem } from '../overview/api'

export interface ConfigurationPage { data:OverviewItem[]; nextCursor?:string; total:number }
export interface ConfigurationQuery { types:string[]; keyword?:string; cursor?:string; scope?:MetricConfig['scope']; state?:MetricConfig['state']; limit?:number;templateId?:string;independentOnly?:boolean }

const http: Pick<Request, 'get' | 'post'> = request
const id = encodeURIComponent
const options = { hiddenError: true, transformResponse: [parseJsonResponseWithPrecision] }
function result<T>(response: { result: T; status?: number; message?: string }): T {
  if (response.status && response.status >= 400) throw new Error(response.message || String(response.status))
  return response.result
}

/** 类型目录只声明实际后端来源；前端注册负责呈现，不能补造服务端能力。 */
export interface MetricObjectType {
  id:string; name:string; description?:string; icon?:string; i18nName?:string
  metricSource?:{root:boolean;icon?:string}
  expands?:{metricSource?:MetricObjectType['metricSource'];[key:string]:unknown}
}
export const loadTypes = async (path:string):Promise<MetricObjectType[]> => {
  const types = result(await http.get<MetricObjectType[]>(path, undefined, options))
  return types.map(type => type.metricSource || !type.expands?.metricSource ? type : {...type,metricSource:type.expands.metricSource})
}
export const loadMetricSubjectTypes = () => loadTypes('/metric/configs/subjects/types')

// 使用原查询权限和精度转换，配置选择不加载指标实时订阅与编辑器。
export const metricConfiguration: Pick<MetricReadApi, 'getConfig' | 'configTemplate'> = {
  getConfig: async (configId, target) => result(await http.get<MetricConfig>(`/metric/configs/${id(configId)}`, target, options)),
  configTemplate: async (configId, target) => result(await http.get<MetricTemplate>(`/metric/configs/${id(configId)}/template`, target, options)),
}

export async function queryMetricConfigurations(query: ConfigurationQuery, signal?: AbortSignal) {
  return result(await http.post<ConfigurationPage>('/metric/workspace/configurations/_query', query, { ...options, signal }))
}
