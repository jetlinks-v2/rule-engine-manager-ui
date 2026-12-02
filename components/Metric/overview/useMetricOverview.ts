import {computed,onScopeDispose,ref,shallowRef,watch,type Ref,type ShallowRef} from 'vue'
import type {RegisteredMetricDimension} from '../extensions/registry'
import type {MetricTemplateEntity} from '../types'
import {errorText} from '../service'
import {queryRuntime,queryCurrent,queryRecords,queryOverview,searchOverviewObjects,searchOverviewTemplates,RUNTIME_RESOLUTION,RUNTIME_WINDOWS,
  type OverviewQuery,type OverviewItem,type OverviewObject,type RuntimeQuery,type RuntimeResult,type CurrentResult,type RecordResult,type Ranking,type RecordGroup} from './api'
import {objectKey} from './presentation'

export interface LoadState<T> {loading:boolean;error:string;data?:T}
const block=<T>()=>shallowRef<LoadState<T>>({loading:false,error:''})

export function useMetricOverview(dimensions:Ref<RegisteredMetricDimension[]>,scopeKey:Ref<string>,query:Ref<OverviewQuery>) {
  const summary=block<RuntimeResult>(),trend=block<RuntimeResult>(),ranking=block<RuntimeResult>()
  const current=block<CurrentResult>(),issues=block<CurrentResult>(),records=block<RecordResult>()
  const search=block<{objects:OverviewObject[];templates:MetricTemplateEntity[];configurations:OverviewItem[]}>()
  const rankBy=ref<Ranking>('latency'),recordGroup=ref<RecordGroup>('objectType'),retained=ref(false)
  const names=shallowRef<Record<string,string>>({})
  const available=computed(()=>dimensions.value.filter(item=>!query.value.ownerType || item.provider.ownerType===query.value.ownerType))
  let generation=0,controller:AbortController|undefined,currentController:AbortController|undefined,rankController:AbortController|undefined,recordController:AbortController|undefined,searchController:AbortController|undefined
  let request:RuntimeQuery|undefined

  async function load<T>(state:ShallowRef<LoadState<T>>,fetcher:()=>Promise<T>,signal:AbortSignal) {
    state.value={loading:true,error:''}
    try {const data=await fetcher();if(!signal.aborted)state.value={loading:false,error:'',data}}
    catch(error){if(!signal.aborted)state.value={loading:false,error:errorText(error)}}
  }
  async function resolveNames(token:number) {
    const rows=[...(ranking.value.data?.rows||[]),...(issues.value.data?.rows||[])]
    const found:Record<string,string>={}
    await Promise.allSettled(available.value.map(async dimension=>{
      const ids=[...new Set(rows.filter(row=>row.objectType===dimension.provider.ownerType).flatMap(row=>row.objectId?[row.objectId]:[]))]
      if(!ids.length || !dimension.provider.resolveObjects)return
      for(const object of await dimension.provider.resolveObjects(ids))found[objectKey(dimension.provider.ownerType,object.ownerId)]=object.label
    }))
    if(token===generation)names.value={...names.value,...found}
  }
  function loadRanking() {
    rankController?.abort();rankController=new AbortController()
    if(!request)return
    const snapshot=request,token=generation,signal=rankController.signal
    void load(ranking,()=>queryRuntime(`ranking/${rankBy.value}`,snapshot,signal),signal).then(()=>{if(!signal.aborted)void resolveNames(token)})
  }
  function loadRecords(allRetained=retained.value) {
    recordController?.abort();recordController=new AbortController();retained.value=allRetained
    if(!request)return
    const signal=recordController.signal
    const snapshot={...request,from:allRetained?0:request.from,retained:allRetained,group:recordGroup.value}
    void load(records,()=>queryRecords(snapshot,signal),signal)
  }
  function cancelRecords(){recordController?.abort();records.value={loading:false,error:''}}
  function loadCurrent() {
    currentController?.abort()
    if(!request)return
    currentController=new AbortController()
    const snapshot=request,signal=currentController.signal,token=generation
    current.value={loading:true,error:''}
    void load(issues,()=>queryCurrent(snapshot,true,signal),signal).then(()=>{
      if(signal.aborted)return
      const data=issues.value.data
      current.value={...issues.value,data:data?{...data,complete:data.summaryComplete,rows:data.summary}:undefined}
      void resolveNames(token)
    })
  }
  function retryBlock(name:'summary'|'trend'|'current'|'issues') {
    if(!request || !controller)return
    if(name==='current' || name==='issues'){loadCurrent();return}
    const snapshot=request,signal=controller.signal
    void load(name==='summary'?summary:trend,()=>queryRuntime(name,snapshot,signal),signal)
  }
  async function loadSearch() {
    searchController?.abort();searchController=new AbortController()
    const signal=searchController.signal,keyword=query.value.keyword.trim()
    if(!keyword || !scopeKey.value || !available.value.length){search.value={loading:false,error:''};return}
    search.value={loading:true,error:''}
    const results=await Promise.allSettled([
      ...available.value.map(item=>searchOverviewObjects(item.provider.ownerType,keyword,signal)),
      searchOverviewTemplates(keyword,signal),queryOverview({types:available.value.map(item=>item.provider.ownerType),keyword,view:'all'},signal),
    ])
    if(signal.aborted)return
    const objects=results.slice(0,-2).flatMap(item=>item.status==='fulfilled'?item.value as OverviewObject[]:[])
    const templates=results.at(-2),configurations=results.at(-1)
    search.value={loading:false,error:results.filter((item):item is PromiseRejectedResult=>item.status==='rejected').map(item=>errorText(item.reason)).join('；'),data:{objects,
      templates:templates?.status==='fulfilled'?templates.value as MetricTemplateEntity[]:[],
      configurations:configurations?.status==='fulfilled'?(configurations.value as {data:OverviewItem[]}).data:[]}}
  }
  function refresh() {
    controller?.abort();currentController?.abort();rankController?.abort();recordController?.abort();searchController?.abort();generation++
    controller=new AbortController();request=undefined;names.value={};retained.value=false
    for(const state of [summary,trend,ranking,current,issues,records,search])state.value={loading:false,error:''}
    if(!scopeKey.value || !available.value.length)return
    const to=Math.floor(Date.now()/RUNTIME_RESOLUTION)*RUNTIME_RESOLUTION
    request={types:available.value.map(item=>item.provider.ownerType),from:to-RUNTIME_WINDOWS[query.value.window],to,phase:query.value.phase}
    const snapshot=request,signal=controller.signal,token=generation
    void load(summary,()=>queryRuntime('summary',snapshot,signal),signal)
    void load(trend,()=>queryRuntime('trend',snapshot,signal),signal)
    loadCurrent()
    loadRanking();loadRecords(false);void loadSearch()
  }
  watch([scopeKey,()=>query.value.window,()=>query.value.phase,()=>query.value.ownerType,()=>dimensions.value.map(item=>item.provider.ownerType).join(',')],refresh,{immediate:true})
  watch(()=>query.value.keyword,loadSearch)
  watch(rankBy,loadRanking);watch(recordGroup,()=>loadRecords())
  onScopeDispose(()=>{generation++;controller?.abort();currentController?.abort();rankController?.abort();recordController?.abort();searchController?.abort()})
  return {summary,trend,current,issues,ranking,records,search,rankBy,recordGroup,retained,names,refresh,loadRanking,loadRecords,cancelRecords,retryBlock,
    loading:computed(()=>[summary,trend,current,issues,ranking,records].some(state=>state.value.loading)),
    unavailable:computed(()=>!!query.value.ownerType && !!dimensions.value.length && !available.value.length)}
}
