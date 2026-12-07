import { computed, onScopeDispose, ref, shallowRef, type Ref } from 'vue'
import { metricApi } from '../api'
import { configurationApi, type ObjectConfigurationPage } from '../configuration/api'
import { useConfigurationWorkbench } from '../configuration/useConfigurationWorkbench'
import { errorText } from '../service'
import type { MetricObjectType } from '../readApi'
import type { MetricConfig, MetricContext, MetricDimensionProvider, MetricSourcePickerBinding } from '../types'
import { useMetricSourceAdapter } from '../source-picker/useMetricSourceAdapter'
import { typePanelApi } from './typePanelApi'
import { useMetricConfigurationFeed } from './useMetricConfigurationFeed'

export function useMetricTypePanel(types:Ref<MetricObjectType[]>, provider:Ref<MetricDimensionProvider>, providers:Ref<MetricDimensionProvider[]>, editable:Ref<boolean>, scopeKey:Ref<string>) {
  const type=computed(()=>provider.value.ownerType)
  const work=useConfigurationWorkbench(types,editable,scopeKey,type,ref(undefined),()=>{},undefined,false)
  const keyword=ref('')
  const feed=useMetricConfigurationFeed(computed(()=>({type:type.value,keyword:keyword.value})),scopeKey)
  const canEdit=(config?:MetricConfig)=>{
    if(!editable.value)return false
    const owner=config?.scope==='type' ? config.targetType : config?.ownerType || type.value
    const definition=providers.value.find(item=>item.ownerType===owner)
    if(!definition)return false
    try{return definition.canEdit?.({ownerId:config?.ownerId || '',label:config ? work.ownerName(config) : work.typeLabel.value}) ?? true}catch{return false}
  }
  const sourceError=ref('')
  const context=computed<MetricContext>(()=>({ownerType:type.value,ownerId:'',targetType:type.value,targetId:'*',scope:'type',label:work.typeLabel.value,editable:canEdit() && !sourceError.value,preferenceScope:scopeKey.value}))
  let binding:MetricSourcePickerBinding|undefined
  try{binding=(provider.value.useSourcePicker || useMetricSourceAdapter)(context)}catch(cause){sourceError.value=errorText(cause)}
  const batchContext=computed<MetricContext>(()=>({ownerType:type.value,ownerId:'',label:work.typeLabel.value,editable:canEdit(),preferenceScope:scopeKey.value}))
  const configurationContext=(config:MetricConfig):MetricContext=>({ownerType:config.scope==='type' ? config.targetType : config.ownerType,
    ownerId:config.scope==='type' ? '' : config.ownerId,targetType:config.targetType,targetId:config.targetId,scope:config.scope,
    label:config.scope==='type' ? work.typeLabel.value : work.ownerName(config),editable:canEdit(config),preferenceScope:scopeKey.value,
    inheritance:config.scope==='type' ? undefined : providers.value.find(item=>item.ownerType===config.ownerType)?.inheritance?.()})
  const api=typePanelApi(metricApi,async()=>{
    work.directory.value=await feed.read()
    void work.loadNames(work.directory.value.data)
    return work.directory.value.data.map(item=>item.configuration)
  },id=>work.directory.value.data.find(item=>item.configuration.id===id)?.runtime)
  const inspected=shallowRef<MetricConfig>(), members=shallowRef<ObjectConfigurationPage>({data:[]})
  const memberLoading=ref(false),memberError=ref(''),memberPage=ref(0),memberKeyword=ref('')
  let generation=0,controller:AbortController|undefined
  const cursors:Array<string|undefined>=[undefined]
  async function loadMembers(){
    const config=inspected.value
    if(!config || config.scope!=='type')return
    const token=++generation;controller?.abort();controller=new AbortController();memberLoading.value=true;memberError.value=''
    try{
      const result=await configurationApi.objects({type:config.targetType,configurations:[config.id!],keyword:memberKeyword.value,cursor:cursors[memberPage.value],limit:20},controller.signal)
      if(token===generation)members.value=result
    }catch(cause){if(token===generation && !controller.signal.aborted)memberError.value=errorText(cause)}
    finally{if(token===generation)memberLoading.value=false}
  }
  function inspect(config:MetricConfig){closeMembers();inspected.value=config;if(config.scope==='type')void loadMembers()}
  function closeMembers(){generation++;controller?.abort();memberLoading.value=false;inspected.value=undefined;members.value={data:[]};memberPage.value=0;memberKeyword.value='';cursors.splice(0,cursors.length,undefined)}
  function searchMembers(){memberPage.value=0;members.value={data:[]};cursors.splice(0,cursors.length,undefined);void loadMembers()}
  function turnMembers(forward:boolean){
    if(memberLoading.value)return
    if(forward && members.value.nextCursor){cursors[memberPage.value+1]=members.value.nextCursor;memberPage.value++}
    else if(!forward && memberPage.value)memberPage.value--
    else return
    members.value={data:[]};void loadMembers()
  }
  onScopeDispose(closeMembers)
  return {work,feed,keyword,api,context,batchContext,canEdit,configurationContext,binding,sourceError,inspected,members,memberLoading,memberError,memberPage,memberKeyword,inspect,closeMembers,loadMembers,searchMembers,turnMembers}
}
