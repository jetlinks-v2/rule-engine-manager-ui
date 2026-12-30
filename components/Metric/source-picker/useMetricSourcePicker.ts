import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { selectionTargetType } from '@jetlinks-web-core/components/RelationSelector/path'
import type { ObjectNavigatorSource } from '@jetlinks-web-core/components/ObjectNavigator'
import { localizedTemplate } from '../template/text'
import { copy } from '../service'
import { metricOutputName } from '../presentation'
import { metricOutputHasCompleteHistory } from '../outputStorage'
import { resolveMetricResultType } from '../template/resultTypes'
import { metricSourceFields, metricSourceMatchesInput, metricSourceSemantics } from '../sourceSchema'
import { loadMetricObjectSources, loadMetricTypeSources, loadMetricBuiltins, type MetricOutputSource } from '../../../api/metricSources'
import { loadMetricObjectTypes, queryMetricNavigationObjects, type SourceObjectType } from '../../../api/metricBusinessSources'
import type { MetricInputMapping, MetricRelation, MetricSourcePicker, MetricSourceSelection } from '../types'
import { metricSourceTerms, type MetricPropertyOption } from './metricSources'
import { useMetricOutputSources } from './useMetricOutputSources'
import { useMetricMemberStatistics } from './useMetricMemberStatistics'
import { useBusinessSources } from './sources/useBusinessSources'
import { editRelation } from './sources/metricRelation'
import { metricHostMessages } from './messages'
import { mappingSourceKind, sourceMethodMatches, sourceReferenceMatches, propertyMethod, sourceItems, sourceGroups, type SourceItem, type SourceMethod } from './sources/catalog'

/** 一个宿主只有一个选择生命周期；对象、目录、参数与迟到响应在同一代内归属。 */
export function useMetricSourcePicker(locale:Ref<string> = ref('zh')) {
  const request = shallowRef<Parameters<MetricSourcePicker>[0]>()
  const objectType = ref('device'), objectId = ref(''), objectName = ref('')
  const object = computed(()=>{
    const messages = metricHostMessages[locale.value as keyof typeof metricHostMessages] || metricHostMessages.en
    return {type:objectType.value,id:objectId.value,name:currentMember.value
      ? messages[targetType.value === 'device' ? 'currentDevice' : 'currentObject'] : objectName.value || objectId.value}
  })
  const objectTypes = ref<SourceObjectType[]>([])
  const relation = ref<MetricRelation>()
  const browseSources=ref(false)
  const defaultRecipe=computed(()=>request.value?.initialSource || (request.value && !['declaration','reference'].includes(request.value.purpose || '') ? request.value.input.defaultSource : undefined))
  const recipeActive=computed(()=>{
    const recipe=defaultRecipe.value
    if (!recipe || browseSources.value) return false
    const mapping=request.value?.mapping
    if (!mapping) return true
    // 只比较原绑定。编辑中的中间步骤仍需知道要导航到哪个类型。
    const related=mapping.providerSource?.configuration.object?.related
    if (related && selectionTargetType(related)!==recipe.objectType) return false
    return sourceReferenceMatches(mapping.providerSource,recipe.source)
      && (mapping.providerSource?.configuration.valuePath || '$')===(recipe.source.configuration.valuePath || '$')
      && JSON.stringify(mapping.valuePath || [])===JSON.stringify(recipe.valuePath || [])
  })
  // Only the existing scoped device range overrides the core object directory.
  const objectSource = computed<ObjectNavigatorSource | undefined>(()=>{
    if (objectType.value !== 'device' || !scoped.value || !request.value) return undefined
    const terms = metricSourceTerms(request.value.context)
    if (!terms.length) return undefined
    return {mode:'list',query:(query,signal)=>queryMetricNavigationObjects('device',{
      ...query,terms:[...terms,...(Array.isArray(query.terms) ? query.terms : [])],
    },signal)}
  })
  const properties = ref<MetricPropertyOption[]>([]), events = ref<MetricPropertyOption[]>([])
  const builtins = ref<Awaited<ReturnType<typeof loadMetricBuiltins>>>([])
  const builtinScope = computed(()=>({type:objectType.value,id:objectId.value})), includeChildren = ref(false)
  const scoped = ref(true)
  const choosingObject = ref(false), showAllSources = ref(false)
  const objectTypesError = ref(false)
  const propertyLoading = ref(false), builtinLoading = ref(false)
  const propertyError = ref(false), builtinError = ref(false)
  const category = ref<SourceMethod['kind']|'unsupported'>('property'), propertyId = ref('')
  const selectedKey = ref(''), methodKey = ref('')
  const valuePath = ref<string[]>([])
  let propertyVersion = 0, builtinVersion = 0, objectTypesVersion = 0, restore = true
  let resolveSelection:((selection?:MetricSourceSelection)=>void) | undefined
  let lastDeclaration:{session:string;type:string;id:string;name:string} | undefined
  const open = computed(()=>!!request.value), inherited = computed(()=>request.value?.purpose !== 'reference' && ['children','type'].includes(request.value?.context.scope || ''))
  const currentMember = computed(()=>objectType.value === 'member')
  const canChangeObject = computed(()=>!!request.value && request.value.context.scope !== 'type')
  const targetType = computed(()=>request.value?.context.targetType || request.value?.context.ownerType || objectType.value)
  const historyInput = computed(()=>request.value?.purpose !== 'declaration' && !!request.value?.input.source?.lookback)
  const deviceId = computed(()=>objectType.value === 'device' ? objectId.value : '')
  const hasOwnerBuiltins = computed(()=>!!objectId.value && !currentMember.value)
  const ownerBuiltin = computed(()=>category.value === 'builtin' && hasOwnerBuiltins.value)
  const suggestedSources = computed(()=>request.value?.hint?.sources || [])
  const restoredBusinessKind = computed(()=>mappingSourceKind(request.value?.mapping))
  const needsFullBusinessCatalog = computed(()=>restoredBusinessKind.value === 'businessEvent'
    || restoredBusinessKind.value === 'businessQuery'
      && (request.value?.mapping?.providerSource?.sourceType !== 'property' || !suggestedSources.value.includes('property')))
  const businessObject = computed(()=>{
    if (relation.value) {
      const {endpoint} = editRelation(relation.value.objectType, relation.value)
      return {type:endpoint,id:'',name:object.value.name}
    }
    return currentMember.value && request.value ? {type:request.value.context.ownerType,id:request.value.context.scope === 'type' ? '' : request.value.context.ownerId,name:object.value.name} : object.value
  })
  const queriesVisible = computed(()=>request.value?.purpose !== 'reference' && (!!relation.value || recipeActive.value || showAllSources.value || needsFullBusinessCatalog.value || !suggestedSources.value.length || suggestedSources.value.some(kind=>['businessQuery','businessEvent'].includes(kind))))
  const needsTarget = computed(()=>recipeActive.value && (relation.value ? businessObject.value.type !== defaultRecipe.value?.objectType
    : currentMember.value && request.value?.context.scope==='children' && defaultRecipe.value?.objectType!==request.value.context.ownerType))
  const declaredPropertiesOnly = computed(()=>!queriesVisible.value && suggestedSources.value.includes('property'))
  const business = useBusinessSources(request,businessObject,
    computed(()=>request.value?.purpose !== 'reference' && (queriesVisible.value || declaredPropertiesOnly.value) && !needsTarget.value),
    relation,declaredPropertiesOnly)
  const metricSources = useMetricOutputSources(request,deviceId,computed(()=>open.value && !choosingObject.value && !relation.value && !inherited.value),object)
  const statistics = useMetricMemberStatistics(request,builtinScope,includeChildren,finish)
  const methods = computed<SourceMethod[]>(()=>(relation.value ? business.methods.value : [
    ...properties.value.map(item=>propertyMethod(item)), ...events.value.map(item=>propertyMethod(item,true)),
    ...builtins.value.map(item=>({...item,key:`builtin:${item.id}`,kind:'builtin' as const,valueType:{type:item.valueType || 'long'},capabilities:['current' as const]})),
    ...metricSources.items.value.map(item=>{
      const schema=resolveMetricResultType(item.template,item.output.metricId).schema
        || (item.output.valueType ? {type:item.output.valueType} : undefined)
      return {key:`metric:${item.config.id}:${item.output.metricId}`,kind:'metric' as const,id:item.output.metricId,name:metricOutputName(item.output,localizedTemplate(item.template,locale.value)) || item.output.metricId,
        group:item.config.name || item.template.name,unit:item.output.unit || (typeof schema?.unit === 'string' ? schema.unit : undefined),icon:'NodeIndexOutlined',valueType:schema,expands:schema?.expands as Record<string,unknown> | undefined,
        preview:{template:item.template,output:item.output,value:item.latest},
        capabilities:['current' as const,'subscribe' as const,...(metricOutputHasCompleteHistory(item.output) ? ['history' as const] : [])]}
    }),
    ...business.methods.value,
  ] as SourceMethod[]).filter(item=>!!request.value && (request.value.purpose === 'reference' ? item.kind === 'metric'
    : request.value.purpose === 'declaration' || (metricSourceMatchesInput(request.value.input,item) || metricSourceFields(item.valueType).some(field=>metricSourceMatchesInput(request.value!.input,field))) && !issue(item))))
  function isRecommended(item:SourceItem) {
    const current = request.value
    if (!current || current.purpose === 'declaration' || current.purpose === 'reference') return false
    const id = current.hint?.recommendedPropertyId
    return !!id && item.methods.some(method=>method.modelProperty && method.id === id)
  }
  const items = computed(()=>sourceItems(methods.value))
  const groups = computed(()=>sourceGroups(items.value,'',suggestedSources.value,!!relation.value || showAllSources.value,selectedKey.value))
  const selected = computed(()=>items.value.find(item=>item.key === selectedKey.value))
  const method = computed(()=>selected.value?.methods.find(item=>item.key === methodKey.value))
  const fieldOptions = computed(()=>metricSourceFields(method.value?.valueType).filter(field=>request.value?.purpose === 'declaration' || !!request.value && metricSourceMatchesInput(request.value.input,field)))
  const selectedField = computed(()=>fieldOptions.value.find(field=>JSON.stringify(field.path) === JSON.stringify(valuePath.value)))
  const selectedProperty = computed(()=>properties.value.find(item=>item.id === propertyId.value && (category.value === 'property' ? !item.platform : category.value === 'builtin' && item.platform)))
  const propertyAllowed = computed(()=>!!objectId.value || currentMember.value)
  const canConfirm = computed(()=>{
    if (!request.value || choosingObject.value || statistics.active.value || category.value === 'unsupported') return false
    if (!method.value || method.value.kind !== category.value || method.value.id !== propertyId.value) return false
    if (method.value.valueType && !selectedField.value) return false
    if (category.value === 'businessEvent' || category.value === 'businessQuery') return business.canConfirm.value
    if (category.value === 'metric') return !!method.value && !metricSources.loading.value && !metricSources.error.value
    if (category.value === 'event') return !propertyLoading.value && !propertyError.value && events.value.some(item=>item.id === propertyId.value) && propertyAllowed.value
    if (category.value === 'property' || selectedProperty.value?.platform) return !propertyLoading.value && !propertyError.value && !!selectedProperty.value && propertyAllowed.value && (!historyInput.value || !selectedProperty.value.platform || selectedProperty.value.history)
    return !builtinLoading.value && !builtinError.value && !historyInput.value && (request.value.purpose === 'declaration' || request.value.scheduled !== false) && builtins.value.some(item=>item.id === propertyId.value && (request.value?.purpose === 'declaration' || !item.configurationRequired))
  })
  const requiresConfirmation = computed(()=>!!method.value?.command?.inputs?.length || selectedField.value?.valueType?.type === 'object' || request.value?.purpose === 'reference' || request.value?.purpose !== 'declaration' && !!method.value && (selected.value!.methods.length > 1 || category.value === 'businessQuery'
    || category.value === 'businessEvent'
    || category.value === 'builtin' && !!builtins.value.find(item=>item.id === propertyId.value)?.supportsChildren))

/** 能力提示反映模板当前的读取需求；产品属性不能误存成产品ID的设备读取。 */
  function issue(item:SourceMethod):string | undefined {
    if (request.value?.purpose === 'declaration') return
    if (['property','event'].includes(item.kind) || item.kind === 'builtin' && item.id.startsWith('$')) {
      if (!propertyAllowed.value) return 'productPropertyBinding'
    }
    if (historyInput.value && !item.capabilities.includes('history')) return 'sourceNoHistory'
    if (request.value?.scheduled === false && !item.capabilities.includes('subscribe')) return 'sourceNoSubscribe'
    if (!historyInput.value && request.value?.scheduled !== false && !item.capabilities.includes('current') && !item.capabilities.includes('subscribe')) return 'sourceNoCurrent'
    if (item.kind === 'builtin' && !item.id.startsWith('$') && request.value?.scheduled === false) return 'builtinScheduleRequired'
    return undefined
  }
  function cancel() {
    propertyVersion++; builtinVersion++; objectTypesVersion++
    statistics.close(); request.value = undefined
    propertyLoading.value = false; builtinLoading.value = false
    resolveSelection?.(); resolveSelection = undefined
  }
  /** 原来源未变时保留宿主扩展；不将旧对象的扩展带到新对象，也不重建未编辑的Provider配置。 */
  function sameObject(mapping:MetricInputMapping) {
    const context = request.value!.context
    const subject = mapping.providerSource?.subject
    if (relation.value || mapping.providerSource?.configuration.object) return false
    if (subject) return subject.type === objectType.value && subject.id === objectId.value
    return (mapping.thingType || context.targetType || context.ownerType) === (currentMember.value ? targetType.value : objectType.value)
      && (currentMember.value ? !mapping.thingId : (mapping.thingId || mapping.providerSource?.configuration.thingId || context.targetId || context.ownerId) === objectId.value)
  }
  function finish(selection:MetricSourceSelection) {
    if (method.value && (selection.mapping.id === method.value.id || ['businessQuery','businessEvent'].includes(method.value.kind))) {
      if (valuePath.value.length && selectedField.value) {
        selection.label += ` / ${selectedField.value.label}`
        if (selection.declaration) selection.declaration = {...selection.declaration,valueType:selectedField.value.valueType,
          name:`${selection.declaration.name} / ${selectedField.value.label}`,unit:selectedField.value.unit,
          semantics:metricSourceSemantics(selectedField.value.valueType.expands as Record<string,unknown> | undefined)}
      }
    }
    if(selection.declaration?.defaultSource && valuePath.value.length)selection.declaration.defaultSource.valuePath=[...valuePath.value]
    if (request.value?.purpose === 'declaration' && request.value.session && objectId.value && !relation.value) {
      lastDeclaration = {session:request.value.session,type:objectType.value,id:objectId.value,name:objectName.value}
    }
    const original = request.value?.mapping, next = selection.mapping
    if (original && sameObject(original) && original.kind === next.kind && original.id === next.id && original.configId === next.configId
      && original.providerSource?.provider === next.providerSource?.provider && original.providerSource?.sourceType === next.providerSource?.sourceType) selection.mapping = {...original,...next}
    if (method.value && (next.id === method.value.id || ['businessQuery','businessEvent'].includes(method.value.kind))) {
      if (valuePath.value.length) selection.mapping.valuePath = [...valuePath.value]
      else delete selection.mapping.valuePath
    }
    resolveSelection?.(selection); resolveSelection = undefined; cancel()
  }
  const pickSource:MetricSourcePicker = next=>{
    cancel(); restore = true; request.value = next
    selectedKey.value = ''; methodKey.value = ''; valuePath.value = []; properties.value = []; events.value = []; builtins.value = []
    showAllSources.value = false; scoped.value = true; browseSources.value=false
    objectTypes.value = []; objectTypesError.value = false
    propertyError.value = false; builtinError.value = false
    const mapping = next.mapping, context = next.context
    const savedObject = mapping?.providerSource?.configuration.object
    relation.value = savedObject?.related ? {objectType:context.targetType || context.ownerType,related:savedObject.related} : undefined
    const remembered = !mapping && next.purpose === 'declaration' && next.session === lastDeclaration?.session ? lastDeclaration : undefined
    const mappedId = mapping?.thingId || String(mapping?.providerSource?.configuration.thingId || '')
    objectType.value = inherited.value && !mappedId && (!mapping?.thingType || mapping.thingType === targetType.value) ? 'member' : mapping?.thingType || remembered?.type || (next.purpose === 'declaration' ? 'device' : targetType.value)
    // 引用已有结果时宿主是承接对象；只有明确选中的来源或原映射才能确定读取对象。
    objectId.value = currentMember.value ? context.ownerId : mappedId || remembered?.id || (['declaration','reference'].includes(next.purpose || '') ? '' : context.targetId || context.ownerId)
    if (mapping?.providerSource?.subject && !currentMember.value) {
      objectType.value = mapping.providerSource.subject.type; objectId.value = mapping.providerSource.subject.id
    }
    objectName.value = remembered?.name || (objectId.value === context.ownerId ? context.label || objectId.value : objectId.value)
    if(!mapping && defaultRecipe.value && (!inherited.value || next.purpose === 'declaration')){
      objectType.value=defaultRecipe.value.objectType;objectId.value='';objectName.value=''
    }
    includeChildren.value = !!mapping?.includeChildren
    propertyId.value = mapping?.id || ''
    category.value = mappingSourceKind(mapping)
    if (!mapping && suggestedSources.value.length) category.value = (['property','event','builtin','metric','businessEvent','businessQuery'] as const).find(item=>suggestedSources.value.includes(item)) || 'property'
    choosingObject.value = !request.value.initialSource && !relation.value && !objectId.value && !currentMember.value
    const pending = new Promise<MetricSourceSelection | undefined>(resolve=>{resolveSelection=resolve})
    if (relation.value) { propertyVersion++; builtinVersion++ }
    else if (objectId.value || currentMember.value) void loadObject(); else if (!request.value.initialSource) changeObject()
    if ((objectId.value || next.initialSource) && canChangeObject.value) void loadObjectTypes()
    if (mapping?.statistics) statistics.open(mapping)
    return pending
  }
  async function loadBuiltins() {
    const token = ++builtinVersion; builtins.value = []; builtinError.value = false; builtinLoading.value = !!objectId.value && !currentMember.value
    if (!builtinLoading.value) return
    try { const result = await loadMetricBuiltins(objectType.value,objectId.value); if (token === builtinVersion) builtins.value = result }
    catch { if (token === builtinVersion) builtinError.value = true }
    finally { if (token === builtinVersion) builtinLoading.value = false }
  }
  async function loadObject() {
    const token = ++propertyVersion; properties.value = []; events.value = []; propertyError.value = false
    if (relation.value || request.value?.purpose === 'reference') { propertyLoading.value = false; return }
    propertyLoading.value = !!objectId.value || currentMember.value
    void loadBuiltins()
    if (!propertyLoading.value) return
    try {
      const result = currentMember.value && request.value?.context.scope === 'type'
        ? await loadMetricTypeSources(targetType.value)
        : await loadMetricObjectSources(currentMember.value ? request.value!.context.ownerType : objectType.value,objectId.value)
      if (token !== propertyVersion) return
      properties.value = result.properties; events.value = result.events || []
    } catch { if (token === propertyVersion) propertyError.value = true }
    finally { if (token === propertyVersion) propertyLoading.value = false }
  }
  async function selectObject(id:string,name?:string) {
    if (!canChangeObject.value) return
    relation.value = undefined
    objectId.value = id; objectName.value = name || id
    choosingObject.value = false; selectedKey.value = ''; methodKey.value = ''; propertyId.value = ''; restore = false; business.selected.value = undefined
    statistics.close(); await loadObject()
  }
  function selectRelation(value?:MetricRelation) {
    if (!request.value) return
    const previousType = relation.value && businessObject.value.type
    relation.value = value?.related ? {objectType:targetType.value,related:value.related} : undefined
    // 同类型的关联终点共享来源目录。只更新路径，保留当前查询、字段和未确认的参数。
    if (previousType && relation.value && previousType === businessObject.value.type) return
    if(value && !value.related){
      const context=request.value.context
      objectType.value=inherited.value ? 'member' : context.targetType || context.ownerType
      objectId.value=inherited.value ? context.ownerId : context.targetId || context.ownerId
      objectName.value=context.label || objectId.value
    }
    choosingObject.value = false; selectedKey.value = ''; methodKey.value = ''; propertyId.value = ''; restore = false
    statistics.close(); properties.value = []; events.value = []; builtins.value = []
    propertyVersion++; builtinVersion++; propertyLoading.value = false; builtinLoading.value = false
    if (!relation.value) void loadObject()
  }
  function changeObjectType(type:string) {
    if (!canChangeObject.value || type === objectType.value) return
    objectId.value = ''; objectName.value = ''
    objectType.value = type
  }
  function changeObject() {
    if (!canChangeObject.value) return
    statistics.close(); choosingObject.value = true
    if (currentMember.value) changeObjectType('device')
    void loadObjectTypes()
  }
  async function loadObjectTypes() {
    const token = ++objectTypesVersion
    objectTypesError.value = false
    try { const types = await loadMetricObjectTypes(); if (request.value && token === objectTypesVersion) objectTypes.value = types }
    catch { if (token === objectTypesVersion) objectTypesError.value = true }
  }
  function useOwner() {
    const context = request.value?.context
    if (!context) return
    objectType.value = inherited.value ? 'member' : context.ownerType
    void selectObject(context.ownerId,context.label)
  }
  function selectMethod(item:SourceMethod,restoring=false) {
    if (!methods.value.includes(item)) return
    restore = false
    const sameMethod=methodKey.value===item.key
    const nextKey=items.value.find(value=>value.methods.some(value=>value.key === item.key))?.key || item.key
    const compatiblePath=nextKey===selectedKey.value && metricSourceFields(item.valueType).some(field=>
      JSON.stringify(field.path)===JSON.stringify(valuePath.value) && (request.value?.purpose==='declaration' || !!request.value && metricSourceMatchesInput(request.value.input,field)))
    const previousPath=compatiblePath ? [...valuePath.value] : []
    selectedKey.value = nextKey
    methodKey.value = item.key; category.value = item.kind; propertyId.value = item.id
    valuePath.value = restoring ? [...(request.value?.mapping?.valuePath || [])] : previousPath
    if ((item.kind === 'businessEvent' || item.kind === 'businessQuery') && (restoring || !sameMethod || business.selected.value?.key !== item.key)) business.select(item,restoring)
    if (request.value?.purpose !== 'declaration' && item.kind === 'builtin' && builtins.value.find(value=>value.id === item.id)?.configurationRequired && !restoring) statistics.open()
  }
  /** 简单来源一次选择即完成；需要参数、字段或读取方式时才保留确认步骤。 */
  function chooseMethod(item:SourceMethod,fieldPath?:string[]) {
    if (!methods.value.includes(item)) return
    selectMethod(item)
    if (fieldPath) valuePath.value = [...fieldPath]
    if (!requiresConfirmation.value) confirm()
  }
  /** 重开按完整来源身份定位；同名属性、事件、查询或输出不会串选。 */
  watch(methods,values=>{
    if(!request.value)return
    if(recipeActive.value && !choosingObject.value && !selectedKey.value && (!request.value.mapping || !restore)){
      const recipe=defaultRecipe.value!
      if(businessObject.value.type!==recipe.objectType)return
      const mapping=request.value.mapping
      const source=mapping?.providerSource || recipe.source
      const found=values.find(item=>sourceMethodMatches(item,source))
      if(found){
        selectMethod(found,!!mapping)
        valuePath.value=[...(mapping?.valuePath || recipe.valuePath || [])]
        if(!mapping)business.parameters.value=copy(recipe.source.configuration.parameters as Record<string,unknown> || {})
      }
      return
    }
    if (!restore || !request.value.mapping) return
    const mapping = request.value.mapping, provider = mapping.providerSource
    const kind = mappingSourceKind(mapping)
    const found = provider && (kind === 'businessEvent' || kind === 'businessQuery') ? values.find(item=>sourceMethodMatches(item,provider)) : values.find(item=>item.kind === kind && (kind === 'businessEvent' ? item.id === provider?.sourceType
      : kind === 'businessQuery' ? item.id === mapping.id && item.service === provider?.configuration.commandService
      : item.id === mapping.id && (kind !== 'metric' || item.key === `metric:${mapping.configId}:${mapping.id}`)))
    if (found) selectMethod(found,true)
  })
  watch(canConfirm,ready=>{
    if(!ready || !recipeActive.value || request.value?.mapping || request.value?.purpose==='declaration')return
    const parameters=defaultRecipe.value?.source.configuration.parameters as Record<string,unknown> | undefined
    if((method.value?.command?.inputs || []).every(input=>parameters && Object.prototype.hasOwnProperty.call(parameters,input.id) && parameters[input.id]!==undefined))confirm()
  })
  function confirmMetric(item:MetricOutputSource,label:string) {
    if (!canConfirm.value || methodKey.value !== `metric:${item.config.id}:${item.output.metricId}` || inherited.value || !metricSources.items.value.includes(item)) return
    finish({mapping:{kind:'metric',configId:item.config.id,thingType:item.config.targetType,thingId:item.config.targetId,id:item.output.metricId},label})
  }
  function confirm() {
    if (!canConfirm.value) return
    if (category.value === 'businessEvent' || category.value === 'businessQuery') { const selection = business.selection(); if (selection) finish(selection); return }
    if (category.value === 'metric') { const item = metricSources.items.value.find(item=>methodKey.value === `metric:${item.config.id}:${item.output.metricId}`); if (item) confirmMetric(item,`${object.value.name} / ${method.value?.name}`); return }
    if (category.value === 'event') {
      const item = events.value.find(item=>item.id === propertyId.value)!
      const original = request.value?.mapping
      const source = original && sameObject(original) && mappingSourceKind(original) === 'event' && original.id === item.id ? original.providerSource : undefined
      finish({mapping:{kind:'provider',thingType:currentMember.value ? targetType.value : objectType.value,...(!currentMember.value ? {thingId:objectId.value} : {}),id:item.id,providerSource:{...source,provider:source?.provider || 'device-events',sourceType:'event',configuration:{...source?.configuration,...(currentMember.value && request.value?.context.scope === 'children' ? {templateId:objectId.value} : {})}}},label:`${object.value.name} / ${item.name}`,declaration:{id:item.id,name:item.name,valueType:item.valueType,semantics:metricSourceSemantics(item.expands)}}); return
    }
    const item = selectedProperty.value
    if (item) { finish({mapping:{kind:'property',thingType:currentMember.value ? targetType.value : objectType.value,...(!currentMember.value ? {thingId:objectId.value} : {}),id:item.id},label:`${object.value.name} / ${item.name}`,declaration:{id:item.id,name:item.name,unit:item.unit,valueType:item.valueType,semantics:metricSourceSemantics(item.expands)}}); return }
    const builtin = builtins.value.find(item=>item.id === propertyId.value)!
    finish({mapping:{kind:'builtin',thingType:objectType.value,thingId:objectId.value,id:builtin.id,includeChildren:!!builtin.supportsChildren && includeChildren.value},label:`${object.value.name} / ${builtin.name}`,declaration:{id:builtin.id,name:builtin.name,unit:builtin.unit,valueType:{type:builtin.valueType || 'long'}}})
  }
  onScopeDispose(cancel)
  return {request,open,inherited,currentMember,object,objectType,objectTypes,objectId,objectName,objectSource,properties,events,builtins,builtinScope,includeChildren,
    deviceId,propertyId,category,scoped,propertyLoading,builtinLoading,builtinError,propertyError,
    choosingObject,canChangeObject,showAllSources,suggestedSources,historyInput,hasOwnerBuiltins,ownerBuiltin,canConfirm,requiresConfirmation,statistics,metricSources,business,
    items,groups,isRecommended,selected,method,selectedKey,methodKey,valuePath,fieldOptions,selectedField,issue,selectMethod,chooseMethod,pickSource,selectObject,selectDevice:selectObject,changeObjectType,changeObject,useOwner,objectTypesError,loadObjectTypes,
    relation,selectRelation,targetType,defaultRecipe,recipeActive,needsTarget,browseSources,loadObject,loadProduct:loadObject,loadBuiltins,confirmMetric,confirm,cancel,finish}
}
export type MetricSourcePickerState = ReturnType<typeof useMetricSourcePicker>
