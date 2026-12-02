import {onScopeDispose,ref,shallowRef,watch,type Ref} from 'vue'
import type {RegisteredMetricDimension} from '../extensions/registry'
import {errorText} from '../service'
import {queryFailures,type FailureSelection,type FailureResult} from './api'
import {objectKey} from './presentation'

/** 仅在下钻时读取失败批次；范围切换和关闭取消在途查询，不借用当前结果解释历史。 */
export function useMetricFailures(selection:Ref<FailureSelection|undefined>,dimensions:Ref<RegisteredMetricDimension[]>,scopeKey:Ref<string>) {
  const data=shallowRef<FailureResult>(),loading=ref(false),error=ref(''),names=shallowRef<Record<string,string>>({})
  let controller:AbortController|undefined
  async function load(more=false) {
    controller?.abort()
    const selected=selection.value
    if(!selected || !scopeKey.value)return
    controller=new AbortController()
    const signal=controller.signal,previous=more?data.value:undefined
    loading.value=true;error.value=''
    if(!more)data.value=undefined
    try {
      const page=await queryFailures(selected,previous?.nextCursor,signal)
      if(signal.aborted)return
      const known=new Set(previous?.rows.map(row=>row.id))
      data.value={...page,complete:page.complete && (previous?.complete ?? true),
        rows:[...(previous?.rows || []),...page.rows.filter(row=>!known.has(row.id))],labels:{...previous?.labels,...page.labels}}
      void Promise.allSettled(dimensions.value.map(async dimension=>{
        const ids=[...new Set(page.rows.filter(row=>row.objectType===dimension.provider.ownerType).map(row=>row.objectId))]
        if(!ids.length || !dimension.provider.resolveObjects)return
        const objects=await dimension.provider.resolveObjects(ids)
        if(!signal.aborted)names.value={...names.value,...Object.fromEntries(objects.map(object=>[objectKey(dimension.provider.ownerType,object.ownerId),object.label]))}
      }))
    } catch(cause){if(!signal.aborted)error.value=errorText(cause)}
    finally{if(!signal.aborted)loading.value=false}
  }
  watch([selection,scopeKey],()=>{
    controller?.abort();data.value=undefined;names.value={};loading.value=false;error.value=''
    if(selection.value)void load()
  },{immediate:true})
  onScopeDispose(()=>controller?.abort())
  return {data,loading,error,names,load}
}
