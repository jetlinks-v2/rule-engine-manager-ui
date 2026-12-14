import { request, type Request } from '@jetlinks-web/core'
import { parseJsonResponseWithPrecision } from '@jetlinks-web-core/utils/json'
import type { MetricConfig, MetricLatest, MetricTemplateOutput, MetricTemplateEntity, MetricObjectSelection } from '../types'

export type HistoryWindow = '1h' | '24h' | '7d' | '31d'
export type RuntimePhase = 'evaluation' | 'computation'
export const RECORD_RESOLUTION=60000
export const RECORD_WINDOWS={'1h':3600000,'24h':86400000,'7d':604800000,'31d':2678400000} as const
export interface OverviewQuery { window:HistoryWindow; phase:RuntimePhase; keyword:string; ownerType:string }
export interface RuntimeQuery { types:string[];phase:RuntimePhase;objectType?:string;objectId?:string }
export interface RecordQuery { types:string[];from:number;to:number;objectType?:string;objectId?:string;retained:boolean;group:RecordGroup }
export interface RuntimeRow {
  objectType:string;objectId:string;ruleId:string;failed:string;measured:string;meanNanos?:number|null;ratePerSecond?:number|null
}
export interface RuntimeLabel {configId:string;outputId?:string;name?:string;templateName?:string;texts:Record<string,Record<string,string>>}
export interface RuntimeResult {readTime:number;phase:RuntimePhase;complete:boolean;observedThrough?:number;rows:RuntimeRow[];labels?:Record<string,RuntimeLabel>}
export interface RuntimeIssue {state:string;configurations:string;targets:string;objectType?:string;objectId?:string;ruleId?:string;reason?:string;waitingSince?:number}
export interface CurrentResult {readTime:number;complete:boolean;observedThrough?:number;rows:RuntimeIssue[];summaryComplete:boolean;summary:RuntimeIssue[];labels?:Record<string,RuntimeLabel>}
export interface FailureCursor {time:number;id:string}
export interface FailureSelection {scope:RuntimeQuery;ruleId?:string}
export interface FailureRow {id:string;time:number;objectType:string;objectId:string;ruleId:string;dataVersion?:string;lastFailureAt?:number;metricId?:string;resultId?:string;executionId?:string;stage?:string;kind?:string}
export interface FailureResult {complete:boolean;rows:FailureRow[];nextCursor?:FailureCursor;labels:Record<string,RuntimeLabel>}
export type Ranking = 'failures' | 'latency' | 'executions'
export type RecordGroup = 'objectType' | 'template' | 'output' | 'valueType'
export interface RecordRow {objectType:string;templateId?:string;templateVersion?:string;outputId?:string;valueType?:string;records:string;templateName?:string;outputName?:string;texts?:Record<string,Record<string,string>>}
export interface RecordResult {readTime:number;from:number;to:number;retained:boolean;complete:boolean;total?:string|null;groups:RecordRow[]}
export interface OverviewItem {
  settings?:{id:string;name:string;value:unknown}[]
  configuration: MetricConfig & {id:string}
  templateName?: string
  texts: Record<string,Record<string,string>>
  outputs: MetricTemplateOutput[]
  runtime?: MetricLatest['runtime']
  templateUnavailable: boolean
}
export interface OverviewPage { readTime: number; data: OverviewItem[]; nextCursor?: string }
export interface OverviewObject extends MetricObjectSelection { ownerType: string }
const options = { hiddenError: true, transformResponse: [parseJsonResponseWithPrecision] }
const http:Pick<Request,'post'>=request
const result = <T>(response: { result:T; status?:number; message?:string }):T => {
  if (response.status && response.status >= 400) throw new Error(response.message || String(response.status))
  return response.result
}
export const queryRuntime = async (block:`ranking/${Ranking}`, query:RuntimeQuery, signal?:AbortSignal):Promise<RuntimeResult> =>
  result(await http.post<RuntimeResult>('/metric/workspace/runtime/'+block,query,{...options,signal}))
export const queryCurrent = async (query:RuntimeQuery, details:boolean, signal?:AbortSignal):Promise<CurrentResult> =>
  result(await http.post<CurrentResult>('/metric/workspace/runtime/current?details='+details,query,{...options,signal}))
export const queryFailures = async (selection:FailureSelection, cursor?:FailureCursor, signal?:AbortSignal):Promise<FailureResult> =>
  result(await http.post<FailureResult>('/metric/workspace/runtime/failures',{...selection,cursor},{...options,signal}))
export const queryRecords = async (query:RecordQuery, signal?:AbortSignal):Promise<RecordResult> =>
  result(await http.post<RecordResult>('/metric/workspace/records/_query',query,{...options,signal}))
export const queryOverview = async (query: {types:string[]; keyword?:string; cursor?:string; view:'attention'|'all'}, signal?:AbortSignal):Promise<OverviewPage> =>
  result(await http.post<OverviewPage>('/metric/workspace/_query', query, {...options, signal}))

/** 对象查询继续由原来源授权，名称和 ID 条件在来源数据库中执行。 */
export const searchOverviewObjects = async (type:string, keyword:string, signal?:AbortSignal):Promise<OverviewObject[]> => {
  const page = result(await http.post<{data:{id:string; properties?:Record<string, unknown>; name?:string}[]}>(
    '/metric/configs/sources/objects/' + encodeURIComponent(type) + '/_query',
    {pageSize:5, pageIndex:0, terms:[{column:'name',termType:'like',value:'%'+keyword+'%'},{column:'id',termType:'like',value:'%'+keyword+'%',type:'or'}]},
    {...options, signal}))
  return page.data.map(object => ({ownerType:type, ownerId:object.id, label:String(object.properties?.name || object.name || object.id)}))
}
export const searchOverviewTemplates = async (keyword:string, signal?:AbortSignal):Promise<MetricTemplateEntity[]> =>
  result(await http.post<{data:MetricTemplateEntity[]}>('/metric/templates/_query',
    {pageSize:5,pageIndex:0,terms:[{column:'name',termType:'like',value:'%'+keyword+'%'},{column:'id',termType:'like',value:'%'+keyword+'%',type:'or'}]},
    {...options,signal})).data
