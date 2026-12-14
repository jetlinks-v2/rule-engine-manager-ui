import {computed,onScopeDispose,ref,shallowRef,watch,type Ref} from 'vue'
import {useStreamList} from '@jetlinks-web-core/hooks/useStreamList'
import {loadTypeResults,type TypeResultCursor} from './typeResultApi'
import {metricCardKey,type MetricResultSource} from '../useMetricResultCards'

/** 对象目录只按需读有界批次，不预先展开全部对象或复制继承配置。 */
export function useMetricTypeResults(type:Ref<string>,keyword:Ref<string>,scope:Ref<string>,load=loadTypeResults) {
  let batches=0,generation=0
  const retained=shallowRef<MetricResultSource[]>(),restoring=ref(false)
  const list=useStreamList<MetricResultSource,{type:string;keyword:string},TypeResultCursor>({
    query:{type:type.value,keyword:keyword.value},context:()=>scope.value,key:metricCardKey,
    load:async(query,cursor,signal)=>{const page=await load(query.type,query.keyword,cursor,signal);if(!signal.aborted)batches++;return page},
  })
  const items=computed(()=>retained.value || list.items.value)
  function reset(){generation++;batches=0;retained.value=undefined;restoring.value=false}
  async function refresh(){
    if(restoring.value)return
    const extent=Math.max(1,batches),token=++generation
    retained.value=items.value;restoring.value=true;batches=0
    try{
      await list.refresh({type:type.value,keyword:keyword.value})
      for(let index=1;index<extent && token===generation && !list.error.value && list.hasMore.value && list.enabled.value;index++)await list.loadMore()
    }finally{if(token===generation){retained.value=undefined;restoring.value=false}}
  }
  watch([type,keyword],()=>{reset();void list.refresh({type:type.value,keyword:keyword.value})},{immediate:true,flush:'sync'})
  watch(scope,reset,{flush:'sync'})
  onScopeDispose(reset)
  return {...list,items,refresh,loading:computed(()=>restoring.value || list.loading.value),loadMore:()=>restoring.value ? Promise.resolve() : list.loadMore()}
}
