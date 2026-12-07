import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { metricApi } from '../api'
import { copy, editableParameters, errorText } from '../service'
import { effectiveParameterValue } from '../parameterPresentation'
import { configurationApi, type ConfigurationCell, type ConfigurationPage, type ConfigurationRow, type ObjectConfigurationPage, type ObjectFilter } from './api'
import type { MetricConfig, MetricContext, MetricTemplate } from '../types'
import type { MetricObjectType } from '../readApi'
import type { OverviewItem } from '../overview/api'
import type { MetricConfigurationLocation } from '../location'

export interface ConfigurationEditor { context:MetricContext; configuration?:MetricConfig; template?:MetricTemplate; adjustment?:{id:string;revision:number} }
export interface ObjectConfigurationItem {key:string;name:string;configuration:MetricConfig;cell:ConfigurationCell}
export function useConfigurationWorkbench(types:Ref<MetricObjectType[]>, editable:Ref<boolean>, preferenceScope:Ref<string>, activeType:Ref<string|undefined>,
  location:Ref<MetricConfigurationLocation|undefined>,changed:(value:MetricConfigurationLocation)=>void,target?:Ref<MetricContext|undefined>,automatic=true) {
  const type = ref(activeType.value ?? location.value?.type ?? ''), view = ref<'configuration'|'object'>(location.value?.view || 'configuration')
  const keyword = ref(''), objectKeyword = ref(''), scope = ref<MetricConfig['scope']>(), state = ref<MetricConfig['state']>()
  const objectFilter = ref<ObjectFilter>('all'), columnIds = ref<string[]>(activeType.value && location.value?.type && activeType.value!==location.value.type ? [] : location.value?.configurations || []), columnOptions = shallowRef<OverviewItem[]>([])
  const directory = shallowRef<ConfigurationPage>({data:[],total:0}), objects = shallowRef<ObjectConfigurationPage>({data:[]})
  const loading = ref(false), error = ref(''), busy = ref(false), optionLoading = ref(false)
  const objectConfigurations=shallowRef<ObjectConfigurationItem[]>([])
  const visibleObjectConfigurations=computed(()=>objectConfigurations.value.filter(item=>(!keyword.value || item.name.toLowerCase().includes(keyword.value.toLowerCase()))
    && (!state.value || item.configuration.state===state.value) && (!scope.value || item.configuration.scope===scope.value)))
  const editor = shallowRef<ConfigurationEditor>(), detail = shallowRef<{row:ConfigurationRow;cell:ConfigurationCell;label?:string}>()
  const impact = shallowRef<ObjectConfigurationPage>(), impactLoading = ref(false), impactError = ref('')
  const names = ref<Record<string,string>>({})
  const ownerName=(config:MetricConfig)=>names.value[JSON.stringify([config.ownerType,config.ownerId])] || config.ownerId
  async function loadNames(items:OverviewItem[]) {
    const groups=new Map<string,Set<string>>()
    for(const {configuration:config} of items)if(config.scope !== 'type'){
      if(!groups.has(config.ownerType))groups.set(config.ownerType,new Set());groups.get(config.ownerType)!.add(config.ownerId)
    }
    await Promise.allSettled([...groups].map(async([type,ids])=>{
      const values=[...ids]
      for(let start=0;start<values.length;start+=128){
        const result=await configurationApi.names(type,values.slice(start,start+128));for(const row of result.data)names.value[JSON.stringify([type,row.id])]=row.properties?.name || row.name || row.id
      }
    }))
  }
  const cursors = ref<Array<string|undefined>>([undefined]), page = ref(0)
  let generation = 0, optionGeneration = 0, impactGeneration = 0, controller:AbortController|undefined
  const selectedType = computed(()=>types.value.find(item=>item.id === type.value))
  const typeLabel = computed(()=>selectedType.value?.i18nName || selectedType.value?.name || type.value)
  const supportsType = computed(()=>Array.isArray(selectedType.value?.expands?.metricConfigurationScopes)
    && (selectedType.value!.expands!.metricConfigurationScopes as string[]).includes('type'))
  const columns = computed(()=>columnIds.value.flatMap(id=>columnOptions.value.find(item=>item.configuration.id===id) || []))
  const nextCursor = computed(()=>view.value === 'configuration' ? directory.value.nextCursor : objects.value.nextCursor)
  const queryTypes=computed(()=>type.value ? [type.value] : types.value.map(item=>item.id))
  async function loadObject(owner:MetricContext,token:number,selection?:MetricConfig[]) {
    const configs=selection || await metricApi.byOwner(owner.ownerType,owner.ownerId),entries:ObjectConfigurationItem[]=[]
    for(let start=0;start<configs.length;start+=6){
      if(token!==generation)return
      const batch=await Promise.all(configs.slice(start,start+6).map(async configuration=>{
        const id=configuration.id!,isMember=configuration.targetType!==owner.ownerType
        let cell:ConfigurationCell={key:id,status:configuration.state==='disabled'?'disabled':configuration.scope==='single'?'individual':'inherited',current:[],sources:[],restricted:false}
        const template=await (isMember ? metricApi.configTemplate(id) : metricApi.resultTemplate(id,{targetType:owner.ownerType,targetId:owner.ownerId}))
        try {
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
        return {key:id,name:configuration.name || template.name,configuration,cell}
      }))
      entries.push(...batch)
    }
    if(token===generation)objectConfigurations.value=entries
  }
  async function loadConfiguration(configuration:MetricConfig){
    if(!target?.value)return
    const token=++generation;loading.value=true;error.value='';objectConfigurations.value=[];detail.value=undefined
    try{await loadObject({...target.value},token,[configuration])}
    catch(cause){if(token===generation)error.value=errorText(cause)}
    finally{if(token===generation)loading.value=false}
  }
  async function load() {
    const token = ++generation; controller?.abort(); controller = new AbortController()
    loading.value = true; error.value = ''
    if (!queryTypes.value.length) { loading.value = false; return }
    try {
      if(target?.value){await loadObject({...target.value},token)}
      else if (view.value === 'configuration' || !type.value) {
        const result = await configurationApi.query({types:queryTypes.value,keyword:keyword.value,scope:scope.value,state:state.value,cursor:cursors.value[page.value],limit:20},controller.signal)
        if (token === generation) { directory.value = result; void loadNames(result.data) }
      } else {
        const result = await configurationApi.objects({type:type.value,configurations:columnIds.value,keyword:objectKeyword.value,filter:objectFilter.value,cursor:cursors.value[page.value]},controller.signal)
        if (token === generation) objects.value = result
      }
    } catch (cause) { if (token === generation && !controller.signal.aborted) error.value = errorText(cause) }
    finally { if (token === generation) loading.value = false }
  }
  function refresh() { cursors.value = [undefined]; page.value = 0; if(automatic)void load() }
  async function loadOptions(keyword = '') {
    if(!type.value || target?.value)return
    const token = ++optionGeneration; optionLoading.value = true
    try {
      const result = await configurationApi.query({types:[type.value],keyword,limit:128})
      for(const id of columnIds.value.filter(id=>!result.data.some(item=>item.configuration.id===id))){
        const page=await configurationApi.query({types:[type.value],keyword:id,limit:1});result.data.push(...page.data.filter(item=>item.configuration.id===id))
      }
      if (token !== optionGeneration) return
      const retained = columnOptions.value.filter(item=>columnIds.value.includes(item.configuration.id))
      const unique = new Map<string,OverviewItem>()
      for (const item of [...result.data].sort((a,b)=>Number(b.configuration.scope === 'type')-Number(a.configuration.scope === 'type')))
        if (!unique.has(item.configuration.applicationKey || item.configuration.id)) unique.set(item.configuration.applicationKey || item.configuration.id,item)
      columnOptions.value = [...new Map([...retained,...unique.values()].map(item=>[item.configuration.id,item])).values()]
      void loadNames(columnOptions.value)
      if (!columnIds.value.length && !keyword) columnIds.value = [...unique.values()].slice(0,3).map(item=>item.configuration.id)
    } catch (cause) { if (token === optionGeneration) error.value = errorText(cause) }
    finally { if (token === optionGeneration) optionLoading.value = false }
  }
  function turnPage(forward:boolean) {
    if (loading.value) return
    if (forward && nextCursor.value) { cursors.value[page.value+1] = nextCursor.value; page.value++ }
    else if (!forward && page.value) page.value--
    else return
    if(automatic)void load()
  }
  async function preview() {
    const token = ++impactGeneration; impactLoading.value = true; impactError.value = ''; impact.value = undefined
    try {
      const result = await configurationApi.objects({type:type.value,configurations:[],limit:5})
      if (token === impactGeneration) impact.value = result
    } catch (cause) { if (token === impactGeneration) impactError.value = errorText(cause) }
    finally { if (token === impactGeneration) impactLoading.value = false }
  }
  function addType() {
    if (!editable.value || !supportsType.value) return
    editor.value = {context:{ownerType:type.value,ownerId:'',targetType:type.value,targetId:'*',scope:'type',label:typeLabel.value,editable:true,preferenceScope:preferenceScope.value}}
    void preview()
  }
  function addObject(){if(editable.value && target?.value)editor.value={context:{...target.value,editable:true}}}
  function edit(config:MetricConfig, label?:string) {
    if (!editable.value) return
    editor.value = {context:{ownerType:config.scope === 'type' ? config.targetType : config.ownerType,
      ownerId:config.scope === 'type' ? '' : config.ownerId,targetType:config.targetType,targetId:config.targetId,scope:config.scope,
      label:config.scope==='type' ? typeLabel.value : label || config.name || config.ownerId,editable:true,preferenceScope:preferenceScope.value},configuration:config}
    if (config.scope === 'type') void preview()
  }
  function inspect(row:ConfigurationRow, cell:ConfigurationCell) { const item=columnOptions.value.find(item=>item.configuration.id===cell.key);detail.value = {row,cell,label:item?.configuration.name || item?.templateName} }
  function inspectObject(item:ObjectConfigurationItem){if(target?.value)detail.value={row:{id:target.value.ownerId,name:target.value.label || target.value.ownerId,cells:[item.cell]},cell:item.cell,label:item.name}}
  function inspectUsage(item:OverviewItem) {
    if (!columnOptions.value.some(option=>option.configuration.id===item.configuration.id)) columnOptions.value = [...columnOptions.value,item]
    columnIds.value = [item.configuration.id]; view.value = 'object'
  }
  async function adjust() {
    if (!editable.value || !detail.value) return
    const {row,cell} = detail.value
    const source = cell.current.length === 1 ? cell.current[0].configuration : undefined
    if (!source || source.scope === 'single' || source.targetType!==type.value) return
    const previousType=type.value
    let template:MetricTemplate
    try { template = await metricApi.configTemplate(source.id!) }
    catch(cause) { error.value = errorText(cause); return }
    if(previousType !== type.value || detail.value?.row.id !== row.id)return
    const draft = {...copy(source),id:undefined,ownerType:type.value,ownerId:row.id,targetType:type.value,targetId:row.id,scope:'single' as const,revision:0,state:'disabled' as const,slot:crypto.randomUUID()}
    delete draft.applicationKey; delete draft.dataVersion; delete draft.enabledAt
    editor.value = {context:{ownerType:type.value,ownerId:row.id,label:row.name,targetType:type.value,targetId:row.id,editable:true,preferenceScope:preferenceScope.value},configuration:draft,template,
      ...(source.applicationKey ? {adjustment:{id:source.id!,revision:source.revision}} : {})}
  }
  async function action(work:()=>Promise<unknown>) {
    if (busy.value) return
    busy.value = true; error.value = ''
    try { await work(); detail.value = undefined;if(automatic){await loadOptions();refresh()} }
    catch (cause) { error.value = errorText(cause) }
    finally { busy.value = false }
  }
  const changeState = (config:MetricConfig)=>action(()=>configurationApi.state(config,config.state === 'enabled' ? 'disabled' : 'enabled'))
  const remove = (config:MetricConfig)=>action(async()=>{await metricApi.removeConfig(config.id!);columnIds.value=columnIds.value.filter(id=>id!==config.id);columnOptions.value=columnOptions.value.filter(item=>item.configuration.id!==config.id)})
  function saved() { editor.value = undefined; detail.value = undefined;if(automatic){void loadOptions();refresh()} }
  watch([types,activeType],([value,selected])=>{if(selected!==undefined)type.value=selected;else if(type.value && !value.some(item=>item.id===type.value))type.value=''}, {immediate:true})
  let firstType=true
  watch(type,()=>{optionGeneration++;optionLoading.value=false;directory.value={data:[],total:0};objects.value={data:[]};if(!firstType)columnIds.value=[];firstType=false;columnOptions.value = []; detail.value = undefined;if(!type.value)view.value='configuration';if(automatic){void loadOptions();refresh()} },{immediate:true,flush:'sync'})
  watch([view,scope,state,objectFilter,()=>JSON.stringify(columnIds.value)],()=>{if(automatic && !target?.value)refresh()})
  watch(()=>target?.value?.ownerType+':'+target?.value?.ownerId,()=>{objectConfigurations.value=[];detail.value=undefined;if(automatic)refresh()})
  watch(()=>types.value.map(item=>item.id).join(','),()=>{if(automatic)refresh()})
  watch(location,value=>{if(value){if(activeType.value===undefined)type.value=value.type || '';view.value=type.value ? value.view : 'configuration';if(!value.type || value.type===type.value)columnIds.value=[...value.configurations]}},{deep:true})
  watch(()=>JSON.stringify([type.value,view.value,columnIds.value]),()=>changed({type:type.value,view:view.value,configurations:[...columnIds.value]}),{immediate:true})
  onScopeDispose(()=>{generation++;optionGeneration++;impactGeneration++;controller?.abort()})
  return {type,view,keyword,objectKeyword,scope,state,objectFilter,columnIds,columnOptions,columns,selectedType,typeLabel,supportsType,
    directory,objects,loading,error,busy,optionLoading,editor,detail,impact,impactLoading,impactError,page,nextCursor,
    objectConfigurations,visibleObjectConfigurations,load,loadConfiguration,loadNames,refresh,loadOptions,turnPage,addType,addObject,edit,inspect,inspectObject,inspectUsage,adjust,changeState,remove,saved,preview,ownerName}
}
export type ConfigurationWorkbenchState = ReturnType<typeof useConfigurationWorkbench>
