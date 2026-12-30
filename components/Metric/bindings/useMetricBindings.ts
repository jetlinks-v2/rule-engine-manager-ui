import {isEqual} from 'lodash-es'
import {computed,onActivated,onDeactivated,onScopeDispose,ref,shallowRef,watch,type Ref} from 'vue'
import {useDiagnosticQuery} from '@jetlinks-web-core/hooks/useDiagnosticQuery'
import { metricApi } from '../api'
import { errorText } from '../service'
import type {MetricApi,MetricContext,MetricObjectBinding,MetricObjectBindingPage,MetricSourcePicker} from '../types'

/** 对象切换使旧请求失效；关联只负责原宿主上的添加、移除和重新授权读取。 */
export function useMetricBindings(context:Ref<MetricContext>,picker:Ref<MetricSourcePicker | undefined>,api:MetricApi=metricApi) {
  const page=useDiagnosticQuery<MetricObjectBindingPage>()
  const busy=ref(false),mutationError=ref(''),readError=ref('')
  const includeDescendants=ref(true)
  const pendingAdd=shallowRef<MetricObjectBinding>()
  let loadedPages=1,writeGeneration=0,readGeneration=0,timer:ReturnType<typeof setTimeout> | undefined,disposed=false
  const key=computed(()=>JSON.stringify([context.value.ownerType,context.value.ownerId]))
  const types=computed(()=>[...new Set(page.data.value?.items.flatMap(item=>item.reference ? [item.reference.targetType] : []) || [])])
  let active=true,hasBindings=false
  const visible=()=>active && (typeof document==='undefined' || !document.hidden)
  async function refresh(cursor?:string, recheck=false) {
    clearTimeout(timer)
    const token=++readGeneration
    const owner={...context.value},current=key.value,descendants=includeDescendants.value,previous=cursor ? page.data.value?.items || [] : []
    const pages=cursor ? 1 : loadedPages, shown=page.data.value
    await page.run(async()=>{
      let next=cursor,items=[...previous]
      for(let index=0;index<pages;index++){
        const value=await api.objectBindings!(owner.ownerType,owner.ownerId,next,descendants)
        items.push(...value.items);next=value.nextCursor
        if(!next || key.value!==current || token!==readGeneration)break
      }
      // 原对象已重新授权。相同的可见项沿用原引用，不触发下游重读模板和重建结果流。
      return {items:recheck && shown && isEqual(shown.items,items) ? shown.items : items,nextCursor:next}
    },!!owner.ownerId,{retainData:true,errorState:cause=>({status:'error',message:errorText(cause)})})
    if(current!==key.value || token!==readGeneration || disposed)return
    readError.value=page.state.value.status==='error' ? page.state.value.message || '' : ''
    // 复核失败立即清空旧授权数据。只保留上次是否有绑定，避免把暂时失败当作成功空页。
    if(page.state.value.status==='error')page.clear({...page.state.value})
    else hasBindings=!!page.data.value?.items.length
    if(cursor && page.state.value.status==='ready')loadedPages++
    // 结果订阅负责读数授权，已有显式关联仍需发现其他会话的移除、换绑和撤权。
    if(visible() && hasBindings)timer=setTimeout(()=>void refresh(undefined,true),15000)
  }
  function visibility(){
    clearTimeout(timer)
    if(visible())void refresh(undefined,true)
  }
  async function add(invalidMessage:string) {
    if (!picker.value || busy.value) return
    const current=key.value,owner={...context.value}
    const selected=await picker.value({context:{...owner,targetType:owner.ownerType,targetId:owner.ownerId,scope:'single'},purpose:'reference',
      input:{id:'metric',source:{kind:'metric'}},hint:{sources:['metric']}})
    if (!selected || current!==key.value) return
    const value=selected.mapping
    if (value.kind!=='metric' || !value.configId || !value.id || !value.thingType || !value.thingId || value.thingId==='*') {
      mutationError.value=invalidMessage; return
    }
    pendingAdd.value={objectType:owner.ownerType,objectId:owner.ownerId,configId:value.configId!,
      outputId:value.id,targetType:value.thingType!,targetId:value.thingId!}
    await retryAdd()
  }
  /** 添加失败保留已选结果供重试，切换对象或明确取消后失效。 */
  async function retryAdd(){
    const request=pendingAdd.value
    if(!request)return
    if(await mutate(()=>api.bindObjectMetric!(request)) && pendingAdd.value===request)pendingAdd.value=undefined
  }
  function cancelAdd(){pendingAdd.value=undefined;mutationError.value=''}
  async function mutate(action:()=>Promise<unknown>,current=key.value) {
    if (busy.value) return false
    const token=++writeGeneration
    busy.value=true;mutationError.value=''
    try {await action();if(current===key.value)await refresh();return true}
    catch(error){if(current===key.value)mutationError.value=errorText(error);return false}
    finally {if(token===writeGeneration)busy.value=false}
  }
  function remove(id:string) {
    const owner={...context.value}
    return mutate(()=>api.unbindObjectMetric!(owner.ownerType,owner.ownerId,id))
  }
  watch(key,()=>{picker.value?.cancel?.();hasBindings=false;page.clear();readError.value='';loadedPages=1;writeGeneration++;busy.value=false;cancelAdd();void refresh()},{immediate:true})
  watch(includeDescendants,()=>{loadedPages=1;hasBindings=false;page.clear();void refresh()})
  if(typeof document!=='undefined')document.addEventListener('visibilitychange',visibility)
  onDeactivated(()=>{active=false;clearTimeout(timer)})
  onActivated(()=>{if(!active){active=true;visibility()}})
  onScopeDispose(()=>{
    disposed=true;clearTimeout(timer);picker.value?.cancel?.()
    if(typeof document!=='undefined')document.removeEventListener('visibilitychange',visibility)
  })
  return {page,busy,readError,mutationError,pendingAdd,retryAdd,cancelAdd,types,includeDescendants,refresh,add,remove}
}
