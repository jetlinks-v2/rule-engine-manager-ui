import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { defineComponent, effectScope, h, ref } from 'vue'
import { createMetricLoader, createMetricRenderer, flush, passthrough, walk, textContent } from './helpers/metricRuntime.mjs'

test('related sources discover only current object properties and queries without resolving instances',async()=>{
  const calls=[]
  const reference={provider:'objects',sourceType:'property',configuration:{property:'forecast'}}
  const capabilities=[
    {id:'forecast',name:'Forecast',kind:'property',capabilities:['current','history','subscribe'],reference,metadata:{valueType:{type:'double'}}},
    {id:'updates',name:'Updates',kind:'event',capabilities:['current','subscribe'],reference,metadata:{}},
    {id:'past',name:'Past',kind:'query',capabilities:['history'],reference,metadata:{}},
    {id:'other',name:'Other',kind:'property',capabilities:['current'],reference:{...reference,provider:'other'},metadata:{}},
  ]
  const load=createMetricLoader({
    [fileURLToPath(new URL('../api/metricSources.ts',import.meta.url))]:{describeMetricProvider:async()=>{throw Error('current relation discovery must not describe events')}},
    [fileURLToPath(new URL('../api/metricBusinessSources.ts',import.meta.url))]:{
      loadTypeSourceCapabilities:async type=>{calls.push(type);return capabilities},
      loadObjectSourceCapabilities:async(type,id)=>{calls.push([type,id]);return capabilities.filter(item=>item.kind==='property')},
    },
  })
  const {useBusinessSources}=load(fileURLToPath(new URL('../components/Metric/source-picker/sources/useBusinessSources.ts',import.meta.url)))
  const request=ref({purpose:'input',context:{ownerType:'root',targetType:'root',scope:'type'},input:{},mapping:{providerSource:{...reference,configuration:{...reference.configuration,valuePath:'$',updates:true,historyCapability:'past',objectId:'stale',objectSource:{source:'fixed',value:'stale'},parameters:{}}}}})
  const relation=ref({objectType:'root',objectId:'forbidden',related:{objectType:'intermediate',relation:'first',next:{objectType:'endpoint',relation:'second'}}})
  const object=ref({type:'endpoint',id:'',name:'Related'})
  const scope=effectScope()
  const state=scope.run(()=>useBusinessSources(request,object,ref(true),relation))
  try {
    await flush()
    assert.deepEqual(calls,['endpoint'])
    assert.deepEqual(state.methods.value.map(method=>method.id),['forecast'])
    assert.deepEqual(state.methods.value[0].capabilities,['current'])
    state.select(state.methods.value[0])
    const selected=state.selection().mapping
    assert.equal(selected.thingType,'root')
    assert.equal(selected.thingId,undefined)
    assert.deepEqual(selected.providerSource.configuration.object,{objectType:'root',related:relation.value.related})
    assert.equal(selected.providerSource.configuration.objectId,undefined)
    assert.equal(selected.providerSource.configuration.objectSource,undefined)
    assert.equal(selected.providerSource.configuration.updates,undefined)
    assert.equal(selected.providerSource.configuration.historyCapability,undefined)
    // Switching away must not inherit the old dynamic-object reference.
    request.value.mapping.providerSource.configuration.object={objectType:'root',related:relation.value.related}
    request.value.context.scope='object'
    object.value={type:'endpoint',id:'fixed-id',name:'Fixed'}
    relation.value=undefined
    await flush()
    state.select(state.methods.value[0])
    assert.equal(state.selection().mapping.providerSource.configuration.object,undefined)
    assert.equal(state.selection().mapping.thingId,'fixed-id')
    assert.deepEqual(calls.at(-1),['endpoint','fixed-id'])
  } finally {scope.stop()}
})


test('picker selects a dynamic relation by terminal type and restores query parameters on reopen',async()=>{
  const types=[], instances=[]
  const capability={id:'forecast/query',name:'Forecast',kind:'query',capabilities:['current','subscribe'],
    configurableParameters:['days'],reference:{provider:'objects',sourceType:'query',configuration:{providerId:'forecast',commandId:'query'}},
    metadata:{inputs:[{id:'days',valueType:{type:'int'}}],output:{type:'double'}}}
  const load=createMetricLoader({
    [fileURLToPath(new URL('../api/metricSources.ts',import.meta.url))]:{
      loadMetricTypeSources:async()=>({properties:[],events:[]}),
      loadMetricObjectSources:async(type,id)=>{instances.push([type,id]);return {properties:[],events:[]}},
      loadMetricBuiltins:async()=>[],loadMetricStatisticsCapabilities:async()=>[],
      queryMetricDevices:async()=>{throw Error('must not enumerate members')},queryMetricProducts:async()=>({data:[],total:0}),
      describeMetricProvider:async()=>{throw Error('current relations do not describe events')},
    },
    [fileURLToPath(new URL('../api/metricBusinessSources.ts',import.meta.url))]:{
      loadTypeSourceCapabilities:async type=>{types.push(type);return type==='endpoint' ? [capability] : []},
      loadObjectSourceCapabilities:async(type,id)=>{instances.push([type,id]);return []},
      loadMetricObjectTypes:async()=>[],queryMetricBusinessObjects:async()=>{throw Error('must not resolve relation')},
    },
    './useMetricOutputSources':{useMetricOutputSources:()=>({loading:ref(false),error:ref(false),items:ref([])})},
  })
  const {useMetricSourcePicker}=load(fileURLToPath(new URL('../components/Metric/source-picker/useMetricSourcePicker.ts',import.meta.url)))
  const scope=effectScope(),state=scope.run(useMetricSourcePicker)
  const request={context:{ownerType:'root',ownerId:'',targetType:'root',targetId:'*',scope:'type'},input:{id:'forecast',valueType:{type:'double'}}}
  const path={objectType:'root',objectId:'must-not-save',related:{objectType:'intermediate',relation:'first',next:{objectType:'endpoint',relation:'second'}}}
  try {
    const pending=state.pickSource(request);await flush()
    assert.equal(state.canChangeObject.value,false)
    state.selectRelation(path);await flush();await flush()
    assert.equal(types.at(-1),'endpoint')
    assert.deepEqual(instances,[])
    const method=state.items.value.flatMap(item=>item.methods).find(item=>item.id===capability.id)
    assert.ok(method)
    state.chooseMethod(method)
    state.business.parameters.value={days:3}
    assert.equal(state.canConfirm.value,true)
    state.confirm()
    const selected=await pending
    assert.equal(selected.mapping.thingId,undefined)
    assert.equal(selected.mapping.thingType,'root')
    assert.deepEqual(selected.mapping.providerSource.configuration.object,{objectType:'root',related:path.related})
    assert.deepEqual(selected.mapping.providerSource.configuration.parameters,{days:3})
    // 同一查询可由不同类型提供，模板的默认对象类型不应限制显式绑定。
    const withDefault=objectType=>({...request,input:{...request.input,defaultSource:{objectType,source:capability.reference}},mapping:selected.mapping})
    const readsBefore=types.length
    const different=state.pickSource(withDefault('otherType'));await flush();await flush()
    assert.deepEqual(types.slice(readsBefore),['endpoint'])
    assert.equal(state.recipeActive.value,false)
    assert.equal(state.canConfirm.value,true)
    assert.deepEqual(state.business.parameters.value,{days:3})
    state.confirm()
    assert.deepEqual((await different).mapping,selected.mapping)

    const reopened=state.pickSource(withDefault('endpoint'));await flush();await flush()
    assert.equal(state.recipeActive.value,true)
    assert.deepEqual(state.relation.value,{objectType:'root',related:path.related})
    assert.equal(state.method.value.id,capability.id)
    assert.deepEqual(state.business.parameters.value,{days:3})
    assert.equal(state.canConfirm.value,true)
    assert.deepEqual(instances,[])
    const reads=types.length
    const other={objectType:'root',related:{...path.related,next:{objectType:'endpoint',options:{reference:{providerId:'site',property:'station'}}}}}
    state.business.parameters.value={days:7}
    state.selectRelation(other);await flush()
    assert.equal(state.canConfirm.value,true)
    assert.equal(types.length,reads)
    assert.deepEqual(state.business.parameters.value,{days:7})
    state.confirm()
    const updated=await reopened
    assert.deepEqual(updated.mapping.providerSource.configuration.object,other)
    assert.deepEqual(updated.mapping.providerSource.configuration.parameters,{days:7})
  } finally {state.cancel();scope.stop()}
})


test('source fields wire one public relation selector and preserve reverse paths without fixed origins',async()=>{
  const types=[], currentReads=[]
  const directory={
    '/relation/types':[{id:'middle',name:'场地'},{id:'endpoint',name:'站点'}],
    '/relation/root/relations/_all':[
      {targetType:'middle',relation:'first',name:'管辖'},
      {targetType:'middle',relation:'first',name:'管辖',reverseName:'所属',reverse:true},
    ],
    '/relation/objects/middle/providers':[{providerId:'places',name:'位置',metadata:{properties:[
      {id:'team',name:'负责团队',expands:{reference:{targetType:'team'}}},
      {id:'stationId',name:'负责站点',expands:{reference:{targetType:'endpoint'}}},
      {id:'parentStation',name:'上级站点',expands:{reference:{targetType:'endpoint'}}},
    ]}}],
  }
  const capability={id:'related/value',name:'Value',kind:'property',capabilities:['current'],
    reference:{provider:'objects',sourceType:'property',configuration:{providerId:'values',property:'value'}},
    metadata:{valueType:{type:'double'}}}
  let denied=false
  const available=[capability]
  const selector=defineComponent({
    props:['value','options'],emits:['update:value'],
    setup:(props,{emit})=>()=>h('relation-selector-contract',{
      value:props.value,options:props.options,
      choose:value=>emit('update:value',value),
    }),
  })
  const shell={__esModule:true,default:passthrough('shell')}
  const load=createMetricLoader({
    'vue-i18n':{useI18n:({messages})=>({locale:ref('zh'),t:key=>messages.zh[key] || key})},
    '@jetlinks-web/core':{request:{get:async url=>{
      if (denied && url==='/relation/objects/middle/providers') throw Error('Access denied')
      return {status:200,result:directory[url]}
    }}},
    '../utils/ndjson':{},
    '@jetlinks-web-core/components/RelationSelector/index.vue':{__esModule:true,default:selector},
    '@jetlinks-web-core/components/NavigationTree':{__esModule:true,default:defineComponent({
      props:{treeData:Array,selectedKeys:Array,searchable:Boolean,defaultExpandDepth:Number,getSearchText:Function},emits:['select'],
      setup:(props,{emit})=>()=>h('navigation-tree-contract',{...props,choose:keys=>emit('select',keys)}),
    })},
    '@jetlinks-web-core/components/ObjectNavigator':{__esModule:true,default:defineComponent({
      props:['type','value','source'],emits:['select'],
      setup:(props,{emit})=>()=>h('object-navigator-contract',{...props,choose:value=>emit('select',value)}),
    })},
    './MetricMemberStatistics.vue':shell,'./sources/BusinessSourceOptions.vue':shell,
    './sources/SourceItemRow.vue':shell,'../MetricStreamTail.vue':shell,
    [fileURLToPath(new URL('../api/metricSources.ts',import.meta.url))]:{
      loadMetricTypeSources:async type=>{currentReads.push(type);return {properties:[],events:[]}},
      loadMetricObjectSources:async()=>{throw Error('must not use an instance')},
      loadMetricBuiltins:async()=>[],loadMetricStatisticsCapabilities:async()=>[],
      queryMetricDevices:async()=>{throw Error('must not enumerate objects')},queryMetricProducts:async()=>({data:[],total:0}),
      describeMetricProvider:async()=>{throw Error('must not describe event')},
    },
    [fileURLToPath(new URL('../api/metricBusinessSources.ts',import.meta.url))]:{
      loadTypeSourceCapabilities:async type=>{types.push(type);return type==='endpoint' ? available : []},
      loadObjectSourceCapabilities:async()=>{throw Error('must not resolve relation instance')},
      loadMetricObjectTypes:async()=>[],queryMetricBusinessObjects:async()=>{throw Error('must not query relation instances')},
    },
    './useMetricOutputSources':{useMetricOutputSources:()=>({loading:ref(false),error:ref(false),items:ref([])})},
  })
  const {useMetricSourcePicker}=load(fileURLToPath(new URL('../components/Metric/source-picker/useMetricSourcePicker.ts',import.meta.url)))
  const Fields=load(fileURLToPath(new URL('../components/Metric/source-picker/MetricSourceFields.vue',import.meta.url))).default
  const scope=effectScope(),state=scope.run(useMetricSourcePicker)
  const request={context:{ownerType:'root',ownerId:'',targetType:'root',targetId:'*',scope:'type'},input:{id:'value',valueType:{type:'double'}}}
  const path={objectType:'root',related:{objectType:'middle',relation:'first',options:{reverse:true},next:{objectType:'endpoint',relation:'second',options:{reverse:true}}}}
  const pending=state.pickSource(request)
  const {renderer,root}=createMetricRenderer()
  const app=renderer.createApp({setup:()=>()=>h(Fields,{state})})
  app.component('a-select',defineComponent({setup:(_,{slots})=>()=>h('a-select',[
    slots.default?.(),slots.dropdownRender?.({menuNode:h('options')}),
  ])}))
  for(const name of ['a-input','a-button','a-spin','a-empty','a-alert','a-select-option','a-skeleton','a-checkbox','a-radio-group','a-radio-button','AIcon']) app.component(name,passthrough(name))
  app.mount(root)
  const selectors=()=>walk(root,node=>node.type==='relation-selector-contract')
  try {
    await flush();await flush()
    assert.equal(selectors().length,1)
    const origins=selectors()[0].props.options.origins
    assert.equal(origins.length,1)
    assert.deepEqual(origins[0].root,{objectType:'root'})
    selectors()[0].props.choose(path);await flush();await flush()
    assert.equal(types.at(-1),'endpoint')
    assert.deepEqual(state.relation.value,path)
    selectors()[0].props.choose(undefined);await flush();await flush()
    assert.equal(state.relation.value,undefined)
    assert.equal(state.business.methods.value.length,0)
    assert.equal(currentReads.at(-1),'root')
    selectors()[0].props.choose(path);await flush();await flush()
    selectors()[0].props.choose({objectType:'root'});await flush();await flush()
    assert.equal(state.relation.value,undefined,'zero hops returns to the current root')
    assert.equal(types.at(-1),'root')
    selectors()[0].props.choose(path);await flush();await flush()
    const method=state.items.value.flatMap(item=>item.methods).find(item=>item.id===capability.id)
    assert.ok(method)
    const catalogs=()=>walk(root,node=>node.type==='navigation-tree-contract')
    assert.equal(catalogs().length,0,'one matching option does not open a search tree')
    assert.ok(walk(root,node=>node.type==='button' && textContent(node).includes('Value')).length)
    available.push({...capability,id:'related/power',name:'Power',reference:{...capability.reference,configuration:{providerId:'values',property:'power'}}})
    await state.business.load();await flush()
    const tree=catalogs()[0]
    assert.equal(tree.props.searchable,true)
    assert.equal(tree.props.defaultExpandDepth,2)
    tree.props.choose([JSON.stringify([state.items.value.find(item=>item.methods.some(entry=>entry.key===method.key)).key,[]])])
    if(state.open.value) state.confirm()
    const selected=await pending
    assert.deepEqual(selected.mapping.providerSource.configuration.object,path)
    assert.equal(selected.mapping.thingId,undefined)
    available.pop()
    const mixed={objectType:'root',related:{...path.related,next:{objectType:'endpoint',options:{reference:{providerId:'places',property:'stationId'}}}}}
    const binding={...selected.mapping,providerSource:{...selected.mapping.providerSource,configuration:{...selected.mapping.providerSource.configuration,object:mixed}}}
    const original=JSON.stringify(binding)
    const reopen=state.pickSource({...request,mapping:binding})
    await flush();await flush()
    assert.equal(selectors().length,1,'the saved relation stays editable')
    assert.deepEqual(selectors()[0].props.value.related,{objectType:'middle',relation:'first',options:{reverse:true}})
    const field=walk(root,node=>node.type==='a-select' && node.props['aria-label']==='引用属性')[0]
    assert.deepEqual(field.props.options.map(option=>option.label),['负责站点','上级站点'])
    assert.equal(field.props.options.find(option=>option.value===field.props.value).label,'负责站点')
    assert.doesNotMatch(textContent(root),/stationId|first →|endpoint/)
    assert.equal(catalogs().length,0)
    assert.doesNotMatch(textContent(root),/继续关联|选择其他数据来源/)
    assert.equal((textContent(root).match(/Value/g) || []).length,1)
    walk(root,node=>node.type==='a-button' && textContent(node).includes('更多方式'))[0].props.onClick()
    await flush()
    assert.ok(field.props.options.some(item=>item.label==='负责团队'))
    const extra=field.props.options.find(item=>item.value==='extend')
    assert.ok(extra)
    field.props.onChange(extra.value);await flush();await flush()
    assert.equal(selectors().length,2)
    assert.equal(selectors()[1].props.options.origins[0].root.objectType,'endpoint')
    assert.deepEqual(state.relation.value,mixed,'opening another level must not edit the binding')
    walk(root,node=>node.type==='a-button' && textContent(node).includes('取消'))[0].props.onClick()
    await flush();await flush()
    assert.equal(selectors().length,1)
    field.props.onChange(undefined);await flush()
    assert.deepEqual(state.relation.value.related,{objectType:'middle',relation:'first',options:{reverse:true}})
    state.cancel();assert.equal(await reopen,undefined)
    assert.equal(JSON.stringify(binding),original)
    const fixed=state.pickSource({...request,purpose:'declaration',context:{ownerType:'root',ownerId:'',targetType:'root'}})
    state.changeObjectType('customType');await flush();await flush()
    const navigator=walk(root,node=>node.type==='object-navigator-contract')[0]
    assert.ok(navigator)
    assert.equal(navigator.props.type,'customType')
    assert.equal(navigator.props.source,undefined,'the owner presentation chooses its default tree or list')
    navigator.props.choose({type:'customType',id:'fixed',name:'Selected object'});await flush()
    assert.equal(state.objectId.value,'fixed')
    assert.equal(state.objectName.value,'Selected object')
    assert.equal(state.choosingObject.value,false)
    state.cancel();await fixed
    const input={...request.input,defaultSource:{objectType:'endpoint',source:capability.reference}}
    const single=state.pickSource({context:{ownerType:'root',ownerId:'one',targetType:'root',targetId:'one'},input})
    await flush();await flush()
    assert.equal(selectors().length,1)
    assert.equal(selectors()[0].props.options.targetTypes,undefined,'reference navigation can start from an intermediate type')
    const defaultNavigator=walk(root,node=>node.type==='object-navigator-contract')[0]
    assert.equal(defaultNavigator.props.type,'endpoint')
    assert.equal(defaultNavigator.props.source,undefined)
    const exit=walk(root,node=>node.type==='a-button' && textContent(node).includes('选择其他数据来源'))[0]
    assert.ok(exit,'the initial object choice has an escape when its default type has no selectable objects')
    exit.props.onClick();await flush()
    assert.equal(state.recipeActive.value,false)
    state.cancel();await single
    const recipe=state.pickSource({...request,input});await flush();await flush()
    assert.equal(walk(root,node=>node.type==='object-navigator-contract').length,0)
    assert.equal(selectors()[0].props.options.targetTypes,undefined)
    selectors()[0].props.choose({objectType:'root',related:{relation:'first',options:{reverse:true},objectType:'middle'}})
    await flush();await flush()
    assert.equal(state.needsTarget.value,true)
    assert.equal(state.open.value,true)
    assert.equal(state.canConfirm.value,false)
    assert.equal(state.business.methods.value.length,0)
    selectors()[0].props.choose(path);await flush();await flush()
    const defaultSelection=await recipe
    assert.deepEqual(defaultSelection.mapping.providerSource.configuration.object,path)
    const directorySource=directory['/relation/objects/middle/providers'][0]
    const [,originalLink,preferredLink]=directorySource.metadata.properties
    preferredLink.expands.reference.defaultNavigation=true
    const start={objectType:'root',related:{objectType:'middle',relation:'first',options:{reverse:true}}}
    const preferred={...start,related:{...start.related,next:{objectType:'endpoint',options:{reference:{providerId:'places',property:'parentStation'}}}}}
    const automatic=state.pickSource({...request,input});await flush()
    selectors()[0].props.choose(start);await flush();await flush()
    assert.deepEqual(state.relation.value,preferred,'a new route follows the unique default to the requested type')
    if(state.open.value) state.confirm()
    assert.deepEqual((await automatic).mapping.providerSource.configuration.object,preferred)
    const existing=state.pickSource({...request,input,mapping:binding});await flush();await flush()
    assert.deepEqual(state.relation.value,mixed,'a saved alternative takes precedence')
    const referenceControl=()=>walk(root,node=>node.type==='a-select' && node.props['aria-label']==='引用属性')[0]
    assert.equal(referenceControl().props.options.find(item=>item.value===referenceControl().props.value).label,'负责站点')
    const savedReferenceKey=referenceControl().props.value
    directorySource.metadata.properties=[originalLink,preferredLink,directorySource.metadata.properties[0]]
    referenceControl().props.onChange(undefined);await flush();await flush()
    assert.deepEqual(state.relation.value,start,'clearing a saved reference does not reapply the default')
    assert.equal(referenceControl().props.options.length,1)
    walk(root,node=>node.type==='a-button' && textContent(node).includes('更多方式'))[0].props.onClick();await flush()
    const explicit=referenceControl().props.options.find(item=>item.label==='负责站点')
    assert.equal(explicit.value,savedReferenceKey,'reordering the directory must keep the same reference identity')
    referenceControl().props.onChange(explicit.value);await flush();await flush()
    assert.deepEqual(state.relation.value,mixed)
    state.cancel();await existing
    assert.equal(JSON.stringify(binding),original)
    for(const incomplete of [false,true]){
      originalLink.expands.reference.defaultNavigation=!incomplete
      directorySource.status=incomplete ? 'unavailable' : 'available'
      const manual=state.pickSource({...request,input});await flush()
      selectors()[0].props.choose(start);await flush();await flush()
      assert.deepEqual(state.relation.value,start,incomplete ? 'incomplete models require a choice' : 'ambiguous defaults require a choice')
      assert.equal(state.canConfirm.value,false)
      state.cancel();await manual
    }
    directorySource.status='available'
    denied=true
    const restricted=state.pickSource({...request,input});await flush()
    selectors()[0].props.choose(start);await flush();await flush()
    assert.deepEqual(state.relation.value,start)
    assert.equal(state.canConfirm.value,false)
    assert.match(textContent(root),/加载失败/)
    state.cancel();await restricted
    denied=false
    const event=state.pickSource({...request,input,scheduled:false});await flush()
    assert.deepEqual(selectors()[0].props.options.targetTypes,['endpoint'],'direct relations still respect the template when references are unavailable')
    state.cancel();await event
  } finally {app.unmount();state.cancel();scope.stop()}
})
