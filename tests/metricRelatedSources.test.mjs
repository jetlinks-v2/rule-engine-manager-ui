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
    const reopened=state.pickSource({...request,mapping:selected.mapping});await flush();await flush()
    assert.deepEqual(state.relation.value,{objectType:'root',related:path.related})
    assert.equal(state.method.value.id,capability.id)
    assert.deepEqual(state.business.parameters.value,{days:3})
    assert.equal(state.canConfirm.value,true)
    assert.deepEqual(instances,[])
    state.cancel();assert.equal(await reopened,undefined)
  } finally {state.cancel();scope.stop()}
})


test('source fields wire one public relation selector and preserve reverse paths without fixed origins',async()=>{
  const types=[], currentReads=[]
  const capability={id:'related/value',name:'Value',kind:'property',capabilities:['current'],
    reference:{provider:'objects',sourceType:'property',configuration:{providerId:'values',property:'value'}},
    metadata:{valueType:{type:'double'}}}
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
      loadTypeSourceCapabilities:async type=>{types.push(type);return type==='endpoint' ? [capability] : []},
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
  for(const name of ['a-input','a-button','a-spin','a-empty','a-alert','a-select','a-select-option','a-skeleton','a-checkbox','a-radio-group','a-radio-button','AIcon']) app.component(name,passthrough(name))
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
    const tree=walk(root,node=>node.type==='navigation-tree-contract')[0]
    assert.equal(tree.props.searchable,true)
    assert.equal(tree.props.defaultExpandDepth,2)
    tree.props.choose([JSON.stringify([state.items.value.find(item=>item.methods.includes(method)).key,[]])])
    if(state.open.value) state.confirm()
    const selected=await pending
    assert.deepEqual(selected.mapping.providerSource.configuration.object,path)
    assert.equal(selected.mapping.thingId,undefined)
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
    assert.deepEqual(selectors()[0].props.options.targetTypes,['endpoint'])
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
    assert.deepEqual(selectors()[0].props.options.targetTypes,['endpoint'])
    selectors()[0].props.choose(path);await flush();await flush()
    const defaultSelection=await recipe
    assert.deepEqual(defaultSelection.mapping.providerSource.configuration.object,path)
  } finally {app.unmount();state.cancel();scope.stop()}
})
