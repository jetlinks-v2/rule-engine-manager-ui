import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import type { MetricRelation, MetricSourceReference, MetricSourceRequest, MetricSourceSelection } from '../../types'
import { metricSourceSchema, metricSourceSemantics } from '../../sourceSchema'
import { loadObjectSourceCapabilities, loadTypeSourceCapabilities, type BusinessCommand, type ObjectSourceCapability } from '../../../../api/metricBusinessSources'
import { describeMetricProvider } from '../../../../api/metricSources'
import { queryOutputs, sourceFieldGroup, sourceReferenceMatches, type SourceMethod } from './catalog'

function copySource(source:MetricSourceReference):MetricSourceReference {
  const configuration={...source.configuration}
  for(const key of ['thingId','subject','object','objectId','objectSource'])delete configuration[key]
  return {provider:source.provider,sourceType:source.sourceType,configuration}
}

/** 来源只消费指标管理返回的桥接声明；元数据发现不执行查询。 */
export function useBusinessSources(request:Ref<MetricSourceRequest | undefined>, object:Ref<{type:string;id:string;name:string}>, visible:Ref<boolean>, relation:Ref<MetricRelation | undefined> = ref(), propertiesOnly:Readonly<Ref<boolean>> = ref(false)) {
  const methods = ref<SourceMethod[]>([]), loading = ref(false), failed = ref(false)
  const selected = ref<SourceMethod>(), parameters = ref<Record<string,unknown>>({})
  let generation = 0
  const typeScope = computed(()=>!object.value.id && (request.value?.context.scope === 'type' || request.value?.purpose==='declaration' && !!request.value.initialSource))
  const relationScope = computed(()=>!!relation.value)
  const canConfirm = computed(()=>!!selected.value && !loading.value
    && (request.value?.purpose === 'declaration' || typeScope.value || relationScope.value || !!object.value.id))
  function hasTimeWindow(capability:ObjectSourceCapability) {
    if (capability.capabilities) return !capability.capabilities.includes('current') && capability.kind === 'query'
    const sources = Object.values(capability.bindings || {}).map(binding=>binding.source)
    return sources.includes('timeWindowTerms') || sources.includes('from') && sources.includes('to')
  }
  function history(capability:ObjectSourceCapability) {
    if (capability.capabilities) return capability.capabilities.includes('history')
    return !!capability.evidenceMapping?.observedAt && hasTimeWindow(capability)
  }
  function reference(capability:ObjectSourceCapability, path:string, values:Record<string,unknown> = {}):MetricSourceReference {
    return {...capability.reference,configuration:{...capability.reference.configuration,valuePath:path,parameters:values,
      ...(history(capability) && capability.kind !== 'property' ? {historyCapability:capability.id} : {})}}
  }
  async function describe(capability:ObjectSourceCapability, target:{type:string;id:string}):Promise<SourceMethod[]> {
    // 原生物消息已按实例物模型投影为属性/事件，不重复展示同一个订阅入口。
    if (relationScope.value && (capability.reference.provider !== 'objects' || !['property','query'].includes(capability.kind) || !capability.capabilities?.includes('current'))) return []
    if (capability.kind === 'action' || capability.event?.transport === 'thingMessage') return []
    const event = capability.kind === 'event'
    const property = capability.kind === 'property'
    let command:BusinessCommand | undefined, schema:Record<string,unknown>
    if (property) {
      schema = metricSourceSchema(capability.metadata.valueType || {})
    } else if (event) {
      const source = reference(capability,'$')
      const description = await describeMetricProvider({id:capability.id,thingType:target.type,...source,configuration:{...source.configuration,thingId:typeScope.value ? '*' : target.id}})
      schema = metricSourceSchema(description.schema)
    } else {
      command = capability.metadata
      schema = metricSourceSchema(command.output || {})
      command = {...command,inputs:(command.inputs || []).filter(input=>!capability.configurableParameters || capability.configurableParameters.includes(input.id))}
    }
    const kind = event ? 'businessEvent' as const : 'businessQuery' as const
    const fields = property ? [{path:'$',name:capability.name,schema,expands:capability.metadata.expands,description:capability.metadata.description}]
      : queryOutputs(schema,capability.name,'$',command?.expands,command?.description)
    return fields.map(field=>({
      key:`${kind}:${capability.id}:${field.path}`,kind,id:capability.id,name:field.name,group:sourceFieldGroup(capability.name,field.expands),
      description:field.description,capability,command,valuePath:field.path,valueType:field.schema,expands:field.expands,
      unit:typeof field.schema.unit === 'string' ? field.schema.unit : undefined,
      capabilities:relationScope.value ? ['current'] : capability.capabilities?.filter(item=>item !== 'maintainedHistory')
        || (event ? ['subscribe'] : history(capability) ? ['history'] : hasTimeWindow(capability) ? [] : ['current']),
    }))
  }
  /** 换对象/关闭立即清空并使旧请求失效；最多四路元数据发现，不跨用户缓存。 */
  async function load() {
    const token = ++generation, target = {...object.value}
    methods.value = []; selected.value = undefined; parameters.value = {}; failed.value = false
    loading.value = !!request.value && (relationScope.value || request.value.context.scope !== 'children' && (!!target.id || typeScope.value)) && visible.value
    if (!loading.value) return
    try {
      const declared = await (typeScope.value || relationScope.value ? loadTypeSourceCapabilities(target.type) : loadObjectSourceCapabilities(target.type,target.id))
      const capabilities = propertiesOnly.value ? declared.filter(item=>item.kind === 'property') : declared
      const found:SourceMethod[] = []
      for (let index=0; index<capabilities.length && token === generation; index+=4) {
        const batch = await Promise.allSettled(capabilities.slice(index,index+4).map(capability=>describe(capability,target)))
        if (token !== generation) return
        for (const result of batch) {
          if (result.status === 'fulfilled') found.push(...result.value)
          else failed.value = true
        }
      }
      if (token === generation) methods.value = found
    } catch { if (token === generation) failed.value = true }
    finally { if (token === generation) loading.value = false }
  }
  function select(method:SourceMethod,restore=false) {
    selected.value = method
    parameters.value = restore ? {...request.value?.mapping?.providerSource?.configuration.parameters as Record<string,unknown>} : {}
  }
  function selection():MetricSourceSelection | undefined {
    const method = selected.value
    if (!method?.capability || !canConfirm.value) return
    const allowed = method.command?.inputs?.map(input=>input.id) || method.capability.configurableParameters || []
    const values = Object.fromEntries(Object.entries(parameters.value).filter(([id])=>allowed.includes(id)))
    const config = reference(method.capability,method.valuePath || '$',values)
    const original = request.value?.mapping?.providerSource || request.value?.initialSource?.source || request.value?.input.defaultSource?.source
    if (original && sourceReferenceMatches(original,config)
      && original.configuration.valuePath === config.configuration.valuePath) config.configuration = {...original.configuration,...config.configuration}
    if (!relationScope.value && original?.configuration.object) delete config.configuration.object
    const member = !relation.value && request.value?.context.scope === 'children'
    const subject = typeScope.value || relationScope.value ? undefined : request.value?.mapping?.providerSource?.subject
    if(typeScope.value){delete config.configuration.thingId;delete config.configuration.subject}
    if (relation.value) {
      delete config.configuration.thingId; delete config.configuration.subject
      delete config.configuration.objectId; delete config.configuration.objectSource
      delete config.configuration.updates; delete config.configuration.historyCapability
      config.configuration.object = {objectType: relation.value.objectType, ...(relation.value.related ? {related: relation.value.related} : {})}
    }
    const recipeSource=copySource(config)
    const rootType = request.value?.purpose==='declaration' && request.value.initialSource && !relation.value ? object.value.type
      : request.value?.context.targetType || request.value?.context.ownerType || object.value.type
    return {mapping:{kind:'provider',thingType:subject ? request.value?.mapping?.thingType || rootType : member ? request.value!.context.targetType : relation.value || typeScope.value ? rootType : object.value.type,
      ...(!member && !typeScope.value && !relation.value ? {thingId:subject ? request.value?.mapping?.thingId : object.value.id} : {}),id:method.valuePath || '$',
      providerSource:{...config,...(subject ? {subject} : member ? {subject:{type:object.value.type,id:object.value.id}} : {})}},
      label:`${object.value.name} / ${method.name}`,declaration:{id:method.id,name:method.name,unit:method.unit,valueType:method.valueType,semantics:metricSourceSemantics(method.expands),defaultSource:{objectType:object.value.type,source:recipeSource}}}
  }
  watch([()=>request.value,()=>object.value.type,()=>object.value.id,relationScope,visible,propertiesOnly],()=>{void load()},{immediate:true})
  onScopeDispose(()=>{generation++})
  return {methods,loading,failed,selected,parameters,canConfirm,load,select,selection,relation}
}
export type BusinessSourcesState = ReturnType<typeof useBusinessSources>
