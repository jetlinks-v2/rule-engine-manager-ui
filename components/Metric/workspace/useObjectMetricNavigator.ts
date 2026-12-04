import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { from, map } from 'rxjs'
import { useStreamList } from '@jetlinks-web-core/hooks/useStreamList'
import { getRequestHeaders } from '@jetlinks-web-core/utils/request-context'
import { queryMetricBusinessObjects } from '../../../api/metricBusinessSources'
import type { MetricObjectSelection, MetricSelectionOrigin } from '../types'

/** 列表沿原对象查询；路由与历史选择按原 ID 单独授权确认，不从显示名称恢复身份。 */
export function useObjectMetricNavigator(type:Ref<string>, selectedId:Ref<string | undefined>, emit:(value:MetricObjectSelection | undefined, origin:MetricSelectionOrigin)=>void) {
  const keyword = ref(''), selectionError = ref(false)
  const context = () => JSON.stringify(getRequestHeaders())
  const selected = shallowRef<{id:string;name:string}>()
  let version = 0, retryId = '', validation:AbortController | undefined
  const list = useStreamList<{id:string;name:string}, {type:string;keyword:string}, number>({
    query:{type:type.value,keyword:''}, key:row=>row.id, context,
    load(query,cursor,signal) {
      const page=cursor ?? 0
      return from(queryMetricBusinessObjects(query.type,query.keyword,page,[],signal)).pipe(map(result=>({
        items:result.data,hasMore:result.data.length > 0 && (page+1)*20 < result.total,cursor:page+1,
      })))
    },
  })
  const rows = computed(()=>{
    const items=list.items.value
    return (selected.value && !list.query.value.keyword.trim() && !items.some(row=>row.id===selected.value!.id)
      ? [selected.value,...items] : items).map(row=>({...row,key:row.id}))
  })
  async function validate(id=selectedId.value) {
    validation?.abort()
    const token=++version, controller=validation=new AbortController()
    selected.value=undefined;selectionError.value=false
    if(!id){retryId='';emit(undefined,'validation');return}
    retryId=id
    try {
      const page=await queryMetricBusinessObjects(type.value,'',0,[{column:'id',termType:'eq',value:id}],controller.signal)
      if(token!==version)return
      const row=page.data.find(row=>row.id===id)
      selected.value=row;selectionError.value=!row
      if(row)retryId=''
      emit(row ? {ownerId:row.id,label:row.name} : undefined,'validation')
    } catch {
      if(token===version){selectionError.value=true;emit(undefined,'validation')}
    }
  }
  function select(id:string) {
    const row=rows.value.find(row=>row.id===id)
    if(!row)return
    version++;validation?.abort();retryId='';selectionError.value=false;selected.value=row
    emit({ownerId:row.id,label:row.name},'user')
  }
  function search(){return list.refresh({type:type.value,keyword:keyword.value})}
  function retry(){void list.loadMore();void validate(retryId || selectedId.value)}
  watch(type,()=>{void search()},{immediate:true})
  watch([type,selectedId,context],([nextType,id,identity],previous)=>{
    if(nextType!==previous?.[0] || identity!==previous?.[2] || id || !selectionError.value)void validate()
  },{immediate:true})
  onScopeDispose(()=>{version++;validation?.abort()})
  return {keyword,rows,loading:list.loading,error:list.error,hasMore:list.hasMore,selectionError,select,search,retry,loadMore:list.loadMore}
}
