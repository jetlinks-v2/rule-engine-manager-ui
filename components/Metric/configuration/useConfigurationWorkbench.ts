import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { metricApi } from '../api'
import { createUuid } from '@jetlinks-web-core/utils/uuid'
import { copy, editableParameters, errorText } from '../service'
import { effectiveParameterValue } from '../parameterPresentation'
import { configurationApi, type ConfigurationCell, type ConfigurationPage, type ConfigurationRow, type ObjectConfigurationPage } from './api'
import type { MetricConfig, MetricContext, MetricTemplate } from '../types'
import type { MetricObjectType } from '../readApi'
import type { OverviewItem } from '../overview/api'

export interface ConfigurationEditor { context:MetricContext; configuration?:MetricConfig; template?:MetricTemplate; adjustment?:{id:string;revision:number} }
/** 配置来源按当前卡片读取；目录加载由外层卡片流负责。 */
export function useConfigurationWorkbench(types:Ref<MetricObjectType[]>, editable:Ref<boolean>, preferenceScope:Ref<string>,
  activeType:Ref<string|undefined>, target?:Ref<MetricContext|undefined>) {
  const type = computed(()=>activeType.value || target?.value?.ownerType || '')
  const keyword = ref(''), directory = shallowRef<ConfigurationPage>({data:[],total:0})
  const loading = ref(false), error = ref(''), busy = ref(false)
  const editor = shallowRef<ConfigurationEditor>(), detail = shallowRef<{row:ConfigurationRow;cell:ConfigurationCell;label?:string}>()
  const impact = shallowRef<ObjectConfigurationPage>(), impactLoading = ref(false), impactError = ref('')
  const names = ref<Record<string,string>>({})
  const ownerName=(config:MetricConfig)=>names.value[JSON.stringify([config.ownerType,config.ownerId])] || config.ownerId
  async function loadNames(items:OverviewItem[]) {
    const groups=new Map<string,Set<string>>()
    for(const {configuration:config} of items)if(config.scope !== 'type'){
      if(!groups.has(config.ownerType))groups.set(config.ownerType,new Set());groups.get(config.ownerType)!.add(config.ownerId)
    }
    const scope=preferenceScope.value
    await Promise.allSettled([...groups].map(async([type,ids])=>{
      const values=[...ids]
      for(let start=0;start<values.length;start+=128){
        const result=await configurationApi.names(type,values.slice(start,start+128))
        if(scope!==preferenceScope.value)return
        for(const row of result.data)names.value[JSON.stringify([type,row.id])]=row.properties?.name || row.name || row.id
      }
    }))
  }
  let generation = 0, impactGeneration = 0
  const selectedType = computed(()=>types.value.find(item=>item.id === type.value))
  const typeLabel = computed(()=>selectedType.value?.i18nName || selectedType.value?.name || type.value)
  const supportsType = computed(()=>Array.isArray(selectedType.value?.expands?.metricConfigurationScopes)
    && (selectedType.value!.expands!.metricConfigurationScopes as string[]).includes('type'))
  async function loadConfiguration(configuration:MetricConfig) {
    const token=++generation,owner=target?.value && {...target.value}
    detail.value=undefined;error.value=''
    if(!owner)return
    loading.value=true
    try{
      const id=configuration.id!,isMember=configuration.targetType!==owner.ownerType
      let cell:ConfigurationCell={key:id,status:configuration.state==='disabled'?'disabled':configuration.scope==='single'?'individual':'inherited',current:[],sources:[],restricted:false}
      const template=await (isMember ? metricApi.configTemplate(id) : metricApi.resultTemplate(id,{targetType:owner.ownerType,targetId:owner.ownerId}))
      if(token!==generation)return
      try{
        if(isMember){
          const full=await metricApi.getConfig(id)
          const settings=editableParameters(template).map(parameter=>({id:parameter.id,name:parameter.name || parameter.id,value:effectiveParameterValue(parameter,full.parameters,template.parameters || {})}))
          const source={configuration:full,manageable:!!owner.editable,settings};cell={...cell,current:[source],sources:[source]}
        }else{
          const result=await configurationApi.objects({type:owner.ownerType,objectId:owner.ownerId,configurations:[id],limit:1})
          const found=result.data.find(row=>row.id===owner.ownerId)?.cells.find(item=>item.key===id)
          if(!found)throw new Error('Metric object configuration is unavailable')
          cell=found
        }
      }catch(cause){
        const denied=cause as {status?:number;response?:{status?:number}}
        if(denied.status!==403 && denied.response?.status!==403)throw cause
        cell={...cell,restricted:true}
      }
      if(token===generation)detail.value={row:{id:owner.ownerId,name:owner.label || owner.ownerId,cells:[cell]},cell,label:configuration.name || template.name}
    }catch(cause){if(token===generation)error.value=errorText(cause)}
    finally{if(token===generation)loading.value=false}
  }
  async function preview() {
    const token = ++impactGeneration; impactLoading.value = true; impactError.value = ''; impact.value = undefined
    try {
      const result = await configurationApi.objects({type:type.value,configurations:[],limit:5})
      if (token === impactGeneration) impact.value = result
    } catch (cause) { if (token === impactGeneration) impactError.value = errorText(cause) }
    finally { if (token === impactGeneration) impactLoading.value = false }
  }
  function edit(config:MetricConfig, label?:string) {
    if (!editable.value) return
    editor.value = {context:{ownerType:config.scope === 'type' ? config.targetType : config.ownerType,
      ownerId:config.scope === 'type' ? '' : config.ownerId,targetType:config.targetType,targetId:config.targetId,scope:config.scope,
      label:config.scope==='type' ? typeLabel.value : label || config.name || config.ownerId,editable:true,preferenceScope:preferenceScope.value},configuration:config}
    if (config.scope === 'type') void preview()
  }
  async function adjust() {
    if (!editable.value || !detail.value) return
    const {row,cell} = detail.value
    const source = cell.current.length === 1 ? cell.current[0].configuration : undefined
    if (!source || source.scope === 'single' || source.targetType!==type.value) return
    const token=generation
    let template:MetricTemplate
    try { template = await metricApi.configTemplate(source.id!) }
    catch(cause) { if(token===generation)error.value = errorText(cause); return }
    if(token!==generation || detail.value?.row.id !== row.id)return
    const draft = {...copy(source),id:undefined,ownerType:type.value,ownerId:row.id,targetType:type.value,targetId:row.id,scope:'single' as const,revision:0,state:'disabled' as const,slot:createUuid()}
    delete draft.applicationKey; delete draft.dataVersion; delete draft.enabledAt
    editor.value = {context:{ownerType:type.value,ownerId:row.id,label:row.name,targetType:type.value,targetId:row.id,editable:true,preferenceScope:preferenceScope.value},configuration:draft,template,
      ...(source.applicationKey ? {adjustment:{id:source.id!,revision:source.revision}} : {})}
  }
  async function action(work:()=>Promise<unknown>) {
    if (busy.value) return
    busy.value = true; error.value = ''
    const token=generation
    try { await work(); if(token===generation)detail.value = undefined }
    catch (cause) { if(token===generation)error.value = errorText(cause) }
    finally { busy.value = false }
  }
  const changeState = (config:MetricConfig)=>action(()=>configurationApi.state(config,config.state === 'enabled' ? 'disabled' : 'enabled'))
  const remove = (config:MetricConfig)=>action(()=>metricApi.removeConfig(config.id!))
  function saved() { generation++;impactGeneration++;loading.value=false;impactLoading.value=false;editor.value=undefined;detail.value=undefined }
  watch([activeType,()=>target?.value,preferenceScope],saved,{flush:'sync'})
  watch(preferenceScope,()=>{names.value={};directory.value={data:[],total:0}})
  onScopeDispose(saved)
  return {type,keyword,directory,typeLabel,supportsType,loading,error,busy,editor,detail,impact,impactLoading,impactError,
    loadConfiguration,loadNames,edit,adjust,changeState,remove,saved,preview,ownerName}
}
