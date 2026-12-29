import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { metricApi } from '../api'
import { createUuid } from '@jetlinks-web-core/utils/uuid'
import { copy, createConfig, errorText, MetricActivationError, saveAndActivate } from '../service'
import { sourceScheduleMissing } from '../sourcePolicy'
import { batchConfiguration, batchContext, batchInputMapping, batchMatches, batchTransportUnknown, canUseOwnInput, runMetricBatch } from './batch'
import type { MetricBatchGroup, MetricBatchRow } from './batch'
import type { MetricApi, MetricConfig, MetricContext, MetricInputMapping, MetricObjectSelection, MetricSourcePicker, MetricTemplate, MetricTemplateCategory, MetricTemplateEntity } from '../types'

export function useMetricBatch(context:Ref<MetricContext>, picker:Ref<MetricSourcePicker | undefined>,
  t:(key:string)=>string, api:MetricApi = metricApi) {
  const objects = ref<MetricObjectSelection[]>(context.value.ownerId ? [{ownerId:context.value.ownerId,label:context.value.label || context.value.ownerId}] : [])
  const groups = ref<MetricBatchGroup[]>([]), rows = ref<MetricBatchRow[]>([])
  const editing = shallowRef<{key:string;context:MetricContext;configuration?:MetricConfig;template?:MetricTemplate;groupKey?:string;rowKey?:string}>()
  const busy = ref(false), checking = ref(false), started = ref(false), error = ref('')
  const templates = ref<MetricTemplateEntity[]>([]), categories = ref<MetricTemplateCategory[]>([]), catalogLoading = ref(false), catalogError = ref('')
  let stopped = false, disposed = false, generation = 0
  let sourceQueue = Promise.resolve()
  const sourceVersions = new Map<string,number>()
  const remaining = computed(()=>rows.value.filter(row=>!row.excluded && !['saved','existing'].includes(row.status)))
  const pending = computed(()=>remaining.value.filter(row=>['ready','failed','activationFailed'].includes(row.status)))
  const completed = computed(()=>rows.value.filter(row=>row.status === 'saved').length)
  const dirty = computed(()=>groups.value.length > 0 && remaining.value.length > 0)
  const sourcesLoading = computed(()=>rows.value.some(row=>row.sourcesLoading))
  const incomplete = computed(()=>pending.value.filter(row=>Object.keys(inputIssues(row)).length).length)

  async function loadTemplates() {
    if (catalogLoading.value) return
    catalogLoading.value = true; catalogError.value = ''
    try {
      const [values,dictionary] = await Promise.all([api.selectable(),api.templateCategories().catch(()=>[])])
      if (!disposed) { templates.value = values; categories.value = dictionary }
    } catch (cause) { if (!disposed) catalogError.value = errorText(cause) }
    finally { if (!disposed) catalogLoading.value = false }
  }
  function addTemplate(entity:MetricTemplateEntity) {
    if (started.value || busy.value || checking.value || !context.value.editable || !objects.value[0]) return
    const owner = batchContext(context.value,objects.value[0])
    groups.value.push({key:createUuid(),context:owner,template:copy(entity.template),ownInputs:[],
      configuration:{...createConfig(owner),templateId:entity.template.id,templateVersion:entity.template.version,templateRevision:entity.revision}})
    void rebuild()
  }
  function inputIssues(row:MetricBatchRow):Record<string,string> {
    return Object.fromEntries(row.template.inputDefinitions.flatMap(input=>{
      const mapping = row.configuration.inputMappings[input.id]
      const issue = !mapping ? t('batchBindSource') : row.sources?.[input.id]?.error
        || (sourceScheduleMissing(row.template,input,mapping) ? t('sourceScheduleRequired') : '')
      return issue ? [[input.id,issue]] : []
    }))
  }
  function refreshSources(targets:MetricBatchRow[]) {
    const tasks = targets.map(row=>{
      const version = (sourceVersions.get(row.key) || 0) + 1
      sourceVersions.set(row.key,version); row.sourcesLoading = true
      return {row,version}
    })
    sourceQueue = sourceQueue.then(()=>runMetricBatch(tasks,async({row,version})=>{
      if (disposed || sourceVersions.get(row.key) !== version) return
      try {
        const descriptions = Object.keys(row.configuration.inputMappings).length
          ? await picker.value?.describe?.(row.context,copy(row.configuration.inputMappings)) : {}
        if (!disposed && sourceVersions.get(row.key) === version && rows.value.includes(row)) row.sources = descriptions || {}
      } catch (cause) {
        if (!disposed && sourceVersions.get(row.key) === version && rows.value.includes(row))
          row.sources = Object.fromEntries(Object.keys(row.configuration.inputMappings).map(id=>[id,{error:errorText(cause)}]))
      } finally { if (!disposed && sourceVersions.get(row.key) === version) row.sourcesLoading = false }
    },()=>disposed))
    return sourceQueue
  }
  function editable(row:MetricBatchRow) {return !!context.value.editable && !busy.value && !checking.value && !row.excluded && ['ready','failed','activationFailed'].includes(row.status)}
  function markField(row:MetricBatchRow, field:string, individual:boolean) {
    row.individual = true; row.error = undefined
    row.overrides = [...new Set((row.overrides || []).filter(key=>key !== field).concat(individual ? [field] : []))]
  }
  function setParameter(row:MetricBatchRow,id:string,value:unknown,individual = true) {
    if (!editable(row) || !row.template.parameterDefinitions.some(parameter=>parameter.id === id && parameter.expands?.editable === true)) return
    if (value === undefined) delete row.configuration.parameters[id]; else row.configuration.parameters[id] = copy(value)
    markField(row,`parameter:${id}`,individual)
  }
  function setInput(row:MetricBatchRow,id:string,mapping:MetricInputMapping | undefined,individual = true) {
    if (!editable(row) || !row.template.inputDefinitions.some(input=>input.id === id)) return
    if (mapping) row.configuration.inputMappings[id] = copy(mapping); else delete row.configuration.inputMappings[id]
    markField(row,`input:${id}`,individual); void refreshSources([row])
  }
  function fill(rowsToFill:MetricBatchRow[],kind:'input'|'parameter',id:string,value:unknown,source:MetricContext,own:boolean,overwrite:boolean) {
    const targets = rowsToFill.filter(row=>editable(row) && (overwrite || !row.overrides?.includes(`${kind}:${id}`)))
    if (kind === 'parameter') for (const row of targets) setParameter(row,id,value,false)
    else {
      for (const row of targets) {
        const mapping = value as MetricInputMapping | undefined
        if (mapping) row.configuration.inputMappings[id] = batchInputMapping(mapping,source,row.context,own)
        else delete row.configuration.inputMappings[id]
        markField(row,`input:${id}`,false)
      }
      void refreshSources(targets)
    }
  }

  function edit(group?:MetricBatchGroup, row?:MetricBatchRow) {
    if (busy.value || checking.value || !context.value.editable || (!row && started.value)) return
    const object = objects.value[0]
    if (!object && !row) return
    editing.value = {key:createUuid(),context:row?.context || group?.context || batchContext(context.value,object!),
      configuration:row || group ? copy(row?.configuration || group!.configuration) : undefined,template:row?.template || group?.template,groupKey:group?.key,rowKey:row?.key}
  }
  function prepared(configuration:MetricConfig, template:MetricTemplate) {
    const current = editing.value
    if (!current || !context.value.editable) return
    if (current.rowKey) {
      const row = rows.value.find(row=>row.key === current.rowKey)
      if (row) {
        row.configuration = copy(configuration); row.template = copy(template); row.individual = true; row.status = 'ready'; row.error = undefined
        row.overrides = [...template.inputDefinitions.map(input=>`input:${input.id}`),...template.parameterDefinitions.filter(parameter=>parameter.expands?.editable).map(parameter=>`parameter:${parameter.id}`)]
        void refreshSources([row])
      }
    } else {
      const group = groups.value.find(group=>group.key === current.groupKey)
      const value:MetricBatchGroup = {key:group?.key || createUuid(),configuration:copy(configuration),template:copy(template),
        context:current.context,ownInputs:Object.entries(configuration.inputMappings).filter(([,mapping])=>canUseOwnInput(mapping,current.context)).map(([id])=>id)}
      if (group) Object.assign(group,value)
      else groups.value.push(value)
      void rebuild()
    }
    editing.value = undefined
  }
  async function rebuild() {
    if (started.value || disposed) return
    const token = ++generation
    checking.value = true
    error.value = ''
    const previous = new Map(rows.value.map(row=>[row.key,row]))
    rows.value = groups.value.flatMap(group=>objects.value.map(object=>{
      const key = JSON.stringify([group.key,object.ownerId]), old = previous.get(key), owner = batchContext(context.value,object)
      return old?.individual ? old : {key,groupKey:group.key,context:owner,template:group.template,
        configuration:batchConfiguration(group,owner,old?.configuration),individual:false,status:'checking' as const,allowCreate:old?.allowCreate,excluded:old?.excluded}
    }))
    if (!rows.value.length) { checking.value = false; return }
    const owners = new Map<string,Awaited<ReturnType<MetricApi['byOwner']>>>()
    await runMetricBatch([...objects.value],async object=>{
      try { owners.set(object.ownerId,await api.byOwner(context.value.ownerType,object.ownerId)) }
      catch (cause) { if (token === generation) for (const row of rows.value.filter(row=>row.context.ownerId === object.ownerId)) { row.status = 'failed'; row.error = errorText(cause) } }
    },()=>disposed || token !== generation)
    if (disposed || token !== generation) return
    for (const row of rows.value) {
      if (row.status !== 'checking') continue
      const existing = owners.get(row.context.ownerId)?.filter(config=>config.templateId === row.configuration.templateId) || []
      row.inherited = existing.some(config=>config.ownerType !== row.context.ownerType || config.ownerId !== row.context.ownerId || config.scope === 'children')
      row.status = existing.length && !row.allowCreate ? 'existing' : 'ready'
    }
    checking.value = false
    void refreshSources(rows.value)
  }
  function ownInputs(group:MetricBatchGroup, value:string[]) {
    if (started.value || busy.value) return
    group.ownInputs = value
    void rebuild()
  }
  function removeGroup(key:string) {
    if (started.value || busy.value) return
    groups.value = groups.value.filter(group=>group.key !== key)
    void rebuild()
  }
  function resetRow(row:MetricBatchRow) {
    const group = groups.value.find(group=>group.key === row.groupKey)
    if (!group || busy.value || started.value) return
    row.configuration = batchConfiguration(group,row.context,row.configuration)
    row.template = group.template; row.individual = false; row.status = 'ready'; row.error = undefined; row.overrides = []
    void refreshSources([row])
  }
  async function save(activate:boolean) {
    if (busy.value || checking.value || sourcesLoading.value || incomplete.value || !context.value.editable || !pending.value.length) return
    busy.value = true; started.value = true; stopped = false; error.value = ''
    const guardedApi = {saveConfig:(value:MetricConfig)=>{
      if (disposed || !context.value.editable) return Promise.reject(new Error(t('batchPermissionChanged')))
      return api.saveConfig(value)
    }}
    await runMetricBatch([...pending.value],async row=>{
      row.activate = activate
      row.status = 'saving'; row.error = undefined
      try {
        const descriptions = await picker.value?.describe?.(row.context,row.configuration.inputMappings)
        if (disposed || !context.value.editable) throw new Error(t('batchPermissionChanged'))
        const sourceError = Object.values(descriptions || {}).find(value=>value.error)?.error
        if (sourceError) throw new Error(sourceError)
        if (row.template.inputDefinitions.some(input=>!row.configuration.inputMappings[input.id]
          || sourceScheduleMissing(row.template,input,row.configuration.inputMappings[input.id]))) throw new Error(t('missingBindings'))
        const saved = row.configuration.id
          ? await guardedApi.saveConfig({...copy(row.configuration),state:activate ? 'enabled' : row.configuration.state})
          : await saveAndActivate(guardedApi,copy(row.configuration),activate)
        if (!disposed) { row.configuration = saved; row.status = 'saved' }
      } catch (cause) {
        if (disposed) return
        if (cause instanceof MetricActivationError) {
          row.configuration = cause.configuration
          row.status = batchTransportUnknown(cause.cause) ? 'unknown' : 'activationFailed'
        }
        else row.status = batchTransportUnknown(cause) ? 'unknown' : 'failed'
        row.error = errorText(cause)
      }
    },()=>stopped || disposed || !context.value.editable)
    if (!disposed) busy.value = false
  }
  async function reconcile(row:MetricBatchRow) {
    if (busy.value || !['unknown','failed'].includes(row.status)) return
    row.status = 'checking'
    try {
      const id = row.configuration.id || (await api.byOwner(row.context.ownerType,row.context.ownerId))
        .find(config=>config.slot === row.configuration.slot && config.ownerType === row.context.ownerType && config.ownerId === row.context.ownerId)?.id
      const saved = id ? await api.getConfig(id) : undefined
      if (disposed) return
      if (!saved || !batchMatches(saved,row.configuration)) { row.status = 'unknown'; row.error = t('batchUnconfirmed'); return }
      row.configuration = saved
      row.status = !row.activate || saved.state === 'enabled' ? 'saved' : 'activationFailed'
      row.error = row.status === 'saved' ? undefined : t('batchSavedDisabled')
    } catch (cause) { if (!disposed) { row.status = 'unknown'; row.error = errorText(cause) } }
  }
  watch(objects,()=>{if(groups.value.length)void rebuild()},{deep:true})
  onScopeDispose(()=>{disposed = true; stopped = true; generation++})
  return {objects,groups,rows,editing,busy,checking,started,error,pending,remaining,completed,dirty,templates,categories,catalogLoading,catalogError,
    sourcesLoading,incomplete,loadTemplates,addTemplate,inputIssues,editable,setParameter,setInput,fill,edit,prepared,rebuild,ownInputs,removeGroup,resetRow,save,reconcile,stop:()=>{stopped = true}}
}
