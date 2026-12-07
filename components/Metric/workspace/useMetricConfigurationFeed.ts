import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { until } from '@vueuse/core'
import { useStreamList } from '@jetlinks-web-core/hooks/useStreamList'
import { configurationApi } from '../configuration/api'
import type { ConfigurationPage } from '../configuration/api'
import type { OverviewItem } from '../overview/api'

interface FeedQuery { type:string; keyword:string }
/** 滚动只追加有界批次；配置刷新核验已读范围，不能将后续卡片悄悄退回首批。 */
export function useMetricConfigurationFeed(query:Ref<FeedQuery>,scope:Ref<string>,api=configurationApi) {
  const total=ref<number>()
  const list=useStreamList<OverviewItem,FeedQuery,string>({query:{...query.value},key:item=>item.configuration.id,context:()=>scope.value,
    load:async(request,cursor,signal)=>{
      const page=await api.query({types:[request.type],keyword:request.keyword,cursor,limit:20},signal)
      if(!signal.aborted)total.value=page.total
      return {items:page.data,cursor:page.nextCursor,hasMore:!!page.nextCursor && page.nextCursor!==cursor}
    }})
  let pending:Promise<void>|undefined,fresh=false,version=0
  function run(task:()=>Promise<void>,token=version){
    const request=task();pending=request
    void request.finally(()=>{if(token===version && pending===request)pending=undefined})
    return request
  }
  function snapshot():ConfigurationPage {
    if(list.error.value)throw list.error.value
    return {data:[...list.items.value],total:total.value ?? 0}
  }
  async function read(){
    if(pending)await pending
    else if(list.loading.value)await until(list.loading).toBe(false)
    else if(!fresh){
      const size=list.items.value.length,token=version
      await run(async()=>{
        await list.refresh({...query.value})
        while(token===version && !list.error.value && list.hasMore.value && list.items.value.length<size){
          const previous=list.items.value.length
          await list.loadMore()
          if(list.items.value.length===previous)break
        }
      },token)
    }
    fresh=false
    return snapshot()
  }
  async function append(){
    if(pending || list.loading.value || !list.hasMore.value || !list.enabled.value)return false
    const token=version
    await run(()=>list.loadMore(),token)
    if(token!==version || list.error.value)return false
    fresh=true
    return true
  }
  watch(query,()=>{
    const token=++version;total.value=undefined;fresh=false
    void run(async()=>{await list.refresh({...query.value});if(token===version)fresh=true},token)
  },{flush:'sync'})
  onScopeDispose(()=>{version++;pending=undefined})
  return {...list,total,read,append}
}
