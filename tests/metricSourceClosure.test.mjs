import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { effectScope, ref } from 'vue'
import { createMetricLoader, createMetricRenderer, flush, passthrough, textContent, walk } from './helpers/metricRuntime.mjs'

const reads=[], metadataReads=[]
let objectCandidates=async()=>({data:[],total:0}),deviceCandidates=async()=>{throw Error('must not enumerate devices')}
const metricOutputs=ref([])
const temperature={id:'temperature',name:'温度',valueType:{type:'double'},expands:{semanticId:'urn:temperature'}}
const query={id:'summary',name:'统计',kind:'query',configurableParameters:['limit'],bindings:{id:{source:'subjectId'}}}
let capabilities=[query], denied=false, metadata=async()=>({id:'read',name:'读取',inputs:[{id:'id'},{id:'limit',valueType:{type:'long'}}],output:{type:'object',properties:[{...temperature},{id:'count',name:'数量',valueType:{type:'long'}}]}})
const api={
  loadMetricTypeSources:async()=>({properties:[],events:[]}),
  loadMetricObjectSources:async(type,id)=>{reads.push([type,id]);if(denied)throw Error('denied');return {properties:[temperature],events:[]}},
  loadMetricBuiltins:async()=>[],loadMetricInheritedOutputs:async()=>[],loadMetricProductName:async id=>id,loadMetricSourceObjectName:async(type,id)=>id,loadMetricStatisticsCapabilities:async()=>[],
  queryMetricDevices:(...args)=>deviceCandidates(...args),queryMetricProducts:async()=>({data:[],total:0}),
  describeMetricProvider:async()=>({schema:{type:'object',properties:{active:{type:'boolean',expands:{semanticId:'urn:active'}}}},capabilities:['subscribe']}),
}
const business={
  loadTypeSourceCapabilities:async type=>typeCatalogReply(type),
  loadObjectSourceCapabilities:async(type,id)=>{reads.push(['capabilities',type,id]);if(denied)throw Error('denied');return Promise.all(capabilities.map(async capability=>({...capability,reference:{provider:'ontology',sourceType:capability.id,configuration:{}},metadata:capability.kind==='query' ? (metadataReads.push([type,id,capability.id]),await metadata(capability.id)) : {}})))},
  loadObjectSourceMetadata:async(type,id,capability)=>{metadataReads.push([type,id,capability]);return metadata(capability)},
  loadMetricObjectTypes:async()=>[],queryMetricBusinessObjects:(...args)=>objectCandidates(...args),queryMetricNavigationObjects:(...args)=>objectCandidates(...args),
}
let catalogReply
let typeCatalogReply=async()=>[]
let typeSourcesReply=async()=>({properties:[],events:[]})
api.loadMetricTypeSources=type=>typeSourcesReply(type)
const catalogSnapshot=business.loadObjectSourceCapabilities
business.loadObjectSourceCapabilities=(...args)=>catalogReply ? catalogReply(...args) : catalogSnapshot(...args)
const load=createMetricLoader({
  [fileURLToPath(new URL('../api/metricSources.ts',import.meta.url))]:api,
  [fileURLToPath(new URL('../api/metricBusinessSources.ts',import.meta.url))]:business,
  './useMetricOutputSources':{useMetricOutputSources:()=>({loading:ref(false),error:ref(false),items:metricOutputs})},
})
const {useMetricSourcePicker}=load(fileURLToPath(new URL('../components/Metric/source-picker/useMetricSourcePicker.ts',import.meta.url)))
const {sourceItems,propertyMethod,mappingSourceKind,sourceTree,sourceTreeSelectedKey}=load(fileURLToPath(new URL('../components/Metric/source-picker/sources/catalog.ts',import.meta.url)))
const {metricSourceMatchesInput}=load(fileURLToPath(new URL('../components/Metric/sourceSchema.ts',import.meta.url)))
const context={ownerType:'device',ownerId:'D1',targetType:'device',targetId:'D1',label:'当前设备'}
function fixture(){const scope=effectScope();return {scope,state:scope.run(useMetricSourcePicker)}}

test('history inputs driven by new observations require updates as well as query history',async()=>{
  const {scope,state}=fixture()
  const capability={id:'measurements/level',name:'Level',kind:'property',capabilities:['current','history'],
    reference:{provider:'objects',sourceType:'property',configuration:{providerId:'measurements',property:'level'}},
    metadata:{id:'level',valueType:{type:'double'}}}
  catalogReply=async()=>[capability]
  try{
    for(const scheduled of [false,true]){
      const pending=state.pickSource({context,input:{id:'level',valueType:{type:'double'},source:{lookback:'PT15M'}},scheduled})
      await flush();await flush()
      assert.equal(state.items.value.some(item=>item.methods.some(method=>method.capability?.id===capability.id)),scheduled)
      assert.ok(state.items.value.some(item=>item.methods.some(method=>method.kind==='property')),'native history with updates remains available')
      state.cancel();await pending
    }
  }finally{state.cancel();scope.stop();catalogReply=undefined}
})

test('整类对象按类型模型绑定历史平台属性，不固定到样例对象',async()=>{
  const {scope,state}=fixture(),types=[]
  const property={id:'$connection',name:'连接状态',platform:true,history:true,valueType:{type:'int'},
    expands:{metricSource:{capabilities:['current','subscribe','history']}}}
  typeSourcesReply=async type=>{types.push(type);return {properties:[property],events:[]}}
  const request={context:{ownerType:'asset',ownerId:'',targetType:'asset',targetId:'*',scope:'type'},
    input:{id:'connection',valueType:{type:'int'},source:{lookback:'PT1H'}}}
  try{
    const pending=state.pickSource(request);await flush();await flush()
    const method=state.items.value.flatMap(item=>item.methods).find(item=>item.id===property.id)
    assert.ok(method);state.chooseMethod(method)
    const selection=await pending
    assert.deepEqual(types,['asset']);assert.equal(selection.mapping.thingType,'asset')
    assert.equal(selection.mapping.thingId,undefined);assert.equal(selection.mapping.id,'$connection')
    assert.equal(selection.label,'当前对象 / 连接状态')
    typeSourcesReply=async()=>({properties:[{...property,history:false,expands:{metricSource:{capabilities:['current']}}}],events:[]})
    const unsupported=state.pickSource(request);await flush();await flush()
    assert.equal(state.items.value.some(item=>item.methods.some(method=>method.id===property.id)),false)
    state.cancel();await unsupported
  }finally{state.cancel();scope.stop();typeSourcesReply=async()=>({properties:[],events:[]})}
})

test('全部对象从类型目录选择告警摘要，保存相对目标并可重开，不查询样例对象',async()=>{
  const {scope,state}=fixture(),typeCalls=[]
  const summary={id:'alarmCount',name:'当前告警数',valueType:{type:'long'}}
  const capability={id:'alarms/summary',name:'当前告警摘要',kind:'property',capabilities:['current'],
    reference:{provider:'objects',sourceType:'property',configuration:{providerId:'alarms',property:'summary'}},
    metadata:{id:'summary',valueType:{type:'object',properties:[summary]}}}
  typeCatalogReply=async type=>{typeCalls.push(type);return [capability]}
  const request={context:{ownerType:'device',ownerId:'',targetType:'device',targetId:'*',scope:'type',label:'设备'},
    input:{id:'alarms',valueType:{type:'object',properties:[summary]}}}
  const before=reads.length
  try{
    const pending=state.pickSource(request);await flush();await flush()
    assert.ok(typeCalls.length);assert.ok(typeCalls.every(type=>type==='device'))
    assert.equal(reads.length,before,'不按实例读取元数据或能力')
    const method=state.items.value.flatMap(item=>item.methods).find(item=>item.capability?.id===capability.id)
    assert.ok(method);state.chooseMethod(method);assert.equal(state.canConfirm.value,true)
    state.confirm();const selected=await pending
    assert.equal(selected.mapping.thingType,'device');assert.equal(selected.mapping.thingId,undefined)
    assert.equal(selected.mapping.providerSource.subject,undefined)
    assert.equal(selected.mapping.providerSource.configuration.thingId,undefined)
    assert.equal(selected.mapping.providerSource.configuration.property,'summary')
    const reopened=state.pickSource({...request,mapping:selected.mapping});await flush();await flush()
    assert.equal(state.canConfirm.value,true);assert.equal(state.method.value.capability.id,capability.id)
    typeCatalogReply=async()=>{throw Error('denied')};await state.business.load()
    assert.equal(state.business.failed.value,true);assert.equal(state.business.methods.value.length,0)
    assert.equal(state.canConfirm.value,false)
    state.cancel();assert.equal(await reopened,undefined)
  }finally{scope.stop();typeCatalogReply=async()=>[]}
})

test('推荐只标记物模型属性 ID 精确命中，保留顺序、类型过滤和手动选择',async()=>{
  const {scope,state}=fixture()
  const other={...temperature,id:'temperature2'}
  try {
    const pending=state.pickSource({context,input:{id:'reading',valueType:{type:'double'}},hint:{recommendedPropertyId:'temperature'}})
    await flush()
    state.properties.value=[other,temperature,{...temperature,id:'invalid',valueType:{type:'string'}}]
    state.events.value=[temperature]
    state.builtins.value=[{id:'temperature',name:'内置读数',valueType:'double'}]
    const candidates=()=>state.groups.value.flatMap(group=>group.items)
    const tree=sourceTree(state.groups.value,schema=>metricSourceMatchesInput(state.request.value.input,{valueType:schema}))
    const roots=tree.flatMap(node=>node.item ? [node] : node.children || [])
    assert.deepEqual(roots.map(node=>node.item.key),['property:temperature2','property:temperature','event:temperature','builtin:temperature','businessQuery:summary:$'])
    const queryRoot=roots.at(-1)
    assert.equal(queryRoot.selectable,false,'the structured query is only an ancestor for a numeric input')
    assert.deepEqual(queryRoot.children.map(node=>node.fieldPath),[['temperature'],['count']])
    assert.ok(queryRoot.children.every(node=>node.selectable))
    assert.deepEqual(candidates().filter(state.isRecommended).map(item=>item.key),['property:temperature'])
    assert.equal(state.selectedKey.value,'')
    state.chooseMethod(candidates()[0].methods[0])
    assert.equal((await pending).mapping.id,other.id)

    for (const hint of [undefined,{recommendedPropertyId:'Temperature'},{recommendedPropertyId:'invalid'}]) {
      const retry=state.pickSource({context,input:{id:'reading',valueType:{type:'double'}},hint})
      await flush()
      state.properties.value=[temperature,{...temperature,id:'invalid',valueType:{type:'string'}}]
      assert.deepEqual(candidates().filter(state.isRecommended),[])
      assert.equal(candidates().some(item=>item.key === 'property:invalid'),false)
      state.cancel();await retry
    }
  } finally {scope.stop()}
})

test('平台物模型属性可以推荐，声明输入时不显示绑定推荐',async()=>{
  const {scope,state}=fixture()
  const request={context,input:{id:'connection',valueType:{type:'int'}},hint:{sources:['builtin'],recommendedPropertyId:'$online'}}
  try {
    for (const purpose of ['binding','declaration']) {
      const pending=state.pickSource({...request,purpose})
      await flush()
      state.properties.value=[{id:'$online',name:'平台连接状态',platform:true,history:true,valueType:{type:'int'}}]
      const candidates=state.groups.value.flatMap(group=>group.items)
      assert.deepEqual(candidates.map(item=>item.key),['builtin:$online'])
      assert.equal(state.isRecommended(candidates[0]),purpose === 'binding')
      if (purpose === 'binding') {
        state.chooseMethod(candidates[0].methods[0])
        const selection=await pending
        assert.equal(selection.mapping.id,'$online')
        assert.equal(selection.mapping.kind,'property')
      } else {state.cancel();await pending}
    }
  } finally {scope.stop()}
})

test('树标题保留推荐标签，说明留在选择后的参数区，不增加第二个选择按钮',()=>{
  const row = createMetricLoader({
    'vue-i18n': {useI18n:({messages})=>({t:key=>messages.zh[key],locale:ref('zh')})},
    [fileURLToPath(new URL('../components/Metric/MetricValue.vue',import.meta.url))]: {__esModule:true,default:{}},
  })('components/Metric/source-picker/sources/SourceItemRow.vue').default
  const item=sourceItems([propertyMethod({...temperature,description:'观测温度'})])[0]
  for (const recommended of [false,true]) {
    const view=createMetricRenderer()
    const app=view.renderer.createApp(row,{item,selected:false,recommended})
    app.component('AIcon',{render:()=>null})
    app.component('a-tag',passthrough('a-tag'))
    app.mount(view.root)
    try {
      const tags=walk(view.root,node=>node.type === 'a-tag')
      assert.deepEqual(tags.map(textContent),recommended ? ['推荐'] : [])
      const descriptions=walk(view.root,node=>node.props.class === 'source-row__description')
      assert.deepEqual(descriptions,[])
      assert.equal(walk(view.root,node=>node.type === 'button').length,0)
    } finally {app.unmount()}
  }
  for (const sample of [
    {name:'系统 CPU 使用率 %',unit:'%',expected:['%']},
    {name:'温度',unit:'℃',expected:['℃']},
    {name:'status',unit:'s',expected:['s']},
  ]) {
    const view=createMetricRenderer()
    const app=view.renderer.createApp(row,{item:sourceItems([propertyMethod({...temperature,name:sample.name,unit:sample.unit})])[0],selected:false,unit:sample.unit,capability:'当前值 · 实时上报 · 历史序列'})
    app.component('AIcon',{render:()=>null})
    app.component('a-tag',passthrough('a-tag'))
    app.mount(view.root)
    try {
      assert.deepEqual(walk(view.root,node=>node.props.class === 'source-row__unit').map(textContent),sample.expected)
      assert.equal(textContent(walk(view.root,node=>node.props.class === 'source-row__name')[0]),sample.name.replace(/\s*(?:\(|（)?%\)?$/, '').trim() || sample.name)
      assert.equal(walk(view.root,node=>node.props.class === 'source-row__icon').length,1)
      assert.equal(textContent(walk(view.root,node=>node.props.class === 'source-row__meta')[0]),'当前值 · 实时上报 · 历史序列')
    } finally {app.unmount()}
  }
})

test('数值输入选择对象叶子，物理来源不变且重开能恢复路径',async()=>{
  const {scope,state}=fixture()
  const property={id:'telemetry',name:'遥测',valueType:{type:'object',properties:[{id:'motor.rpm',name:'电机',valueType:{type:'object',properties:[{id:'a/b',name:'转速',valueType:{type:'double',unit:'rpm'}}]}}]}}
  const request={context,input:{id:'rpm',valueType:{type:'double'}}}
  try {
    const pending=state.pickSource(request)
    await flush();state.properties.value=[property];await flush()
    const root=state.items.value.flatMap(item=>item.methods).find(item=>item.id === 'telemetry')
    assert.ok(root);state.chooseMethod(root)
    assert.equal(state.open.value,true);assert.equal(state.canConfirm.value,false);assert.equal(state.selectedField.value,undefined)
    state.chooseMethod(state.method.value,['motor.rpm','a/b']);const selection=await pending
    assert.equal(selection.mapping.id,'telemetry');assert.deepEqual(selection.mapping.valuePath,['motor.rpm','a/b'])
    assert.equal(selection.declaration.unit,'rpm');assert.match(selection.label,/电机 \/ 转速/)
    const reopened=state.pickSource({...request,mapping:selection.mapping})
    await flush();state.properties.value=[property];await flush()
    assert.equal(state.canConfirm.value,true);assert.deepEqual(state.selectedField.value.path,['motor.rpm','a/b'])
    state.cancel();await reopened
  } finally {scope.stop()}
})

test('数值来源树过滤不兼容字段，祖先仅导航，确认也不能绕过叶子类型',async()=>{
  const {scope,state}=fixture()
  const property={id:'reading',name:'读数',valueType:{type:'object',properties:[
    {id:'location',name:'位置',valueType:{type:'object',properties:[
      {id:'longitude',valueType:{type:'double'}},{id:'name',valueType:{type:'string'}},
    ]}},
    ...['string','boolean','date','array','file','geoPoint'].map(type=>({id:type,valueType:{type}})),
    {id:'unknown',valueType:{}},{id:'rain',valueType:{type:'double',unit:'mm'}},
  ]}}
  try {
    const pending=state.pickSource({context,input:{id:'rain',valueType:{type:'double'},unit:'mm'}})
    await flush();state.properties.value=[property];await flush()
    const tree=sourceTree(state.groups.value,schema=>metricSourceMatchesInput(state.request.value.input,{valueType:schema}))
    const leaves=[]
    function visit(nodes){for(const node of nodes){if(node.item?.methods.some(method=>method.id===property.id)){if(node.selectable)leaves.push(node.fieldPath);else assert.ok(node.children?.length)}if(node.children)visit(node.children)}}
    visit(tree)
    assert.deepEqual(leaves.filter(path=>path.length),[['location','longitude'],['rain']])
    const method=state.items.value.flatMap(item=>item.methods).find(item=>item.id===property.id)
    state.chooseMethod(method)
    assert.equal(state.canConfirm.value,false,'an object ancestor is not a numeric value')
    for(const id of ['string','boolean','date','array','file','geoPoint','unknown']){
      state.chooseMethod(method,[id]);state.confirm()
      assert.equal(state.canConfirm.value,false);assert.equal(state.open.value,true)
    }
    state.chooseMethod(method,['rain'])
    assert.deepEqual((await pending).mapping.valuePath,['rain'])
  }finally{state.cancel();scope.stop()}
})

test('扩展来源通过管理目录反显，不按本体或其他提供者名称分支',()=>{
  for(const provider of ['ontology','objects','custom-domain']) {
    assert.equal(mappingSourceKind({kind:'provider',providerSource:{provider,sourceType:'domain-query',configuration:{}}}),'businessQuery')
  }
})

test('固定对象仅向公共目录提供既有设备范围，其他类型使用默认目录',async()=>{
  const {scope,state}=fixture(),calls=[]
  objectCandidates=async(type,query,signal)=>{calls.push({type,query,signal});return {data:[],total:0}}
  try{
    const pending=state.pickSource({context:{ownerType:'deviceGroup',ownerId:'G1'},input:{id:'metric'},purpose:'reference'})
    await flush();state.changeObject()
    assert.equal(state.objectSource.value,undefined)
    state.changeObjectType('device')
    const signal=new AbortController().signal
    const query={paging:true,pageIndex:3,pageSize:20,terms:[{column:'id',termType:'eq',value:'selected'}]}
    await state.objectSource.value.query(query,signal)
    assert.equal(calls[0].type,'device');assert.equal(calls[0].signal,signal)
    assert.deepEqual(calls[0].query,{...query,terms:[{column:'id',termType:'dev-group',value:'G1'},...query.terms]})
    state.scoped.value=false;assert.equal(state.objectSource.value,undefined)
    state.changeObjectType('product');assert.equal(state.objectSource.value,undefined)
    state.cancel();await pending
  }finally{objectCandidates=async()=>({data:[],total:0});scope.stop()}
})
test('对象类型切换不把旧对象标识交给另一类型的公共目录',async()=>{
  const {scope,state}=fixture()
  try{
    const pending=state.pickSource({context,input:{id:'reading',valueType:{type:'double'}}})
    await flush();assert.equal(state.objectId.value,'D1')
    state.changeObject();state.changeObjectType('area')
    assert.equal(state.objectType.value,'area');assert.equal(state.objectId.value,'');assert.equal(state.objectName.value,'')
    assert.equal(state.choosingObject.value,true);state.cancel();await pending
    const inherited=state.pickSource({context:{ownerType:'product',ownerId:'P1',targetType:'device',scope:'children'},input:{id:'reading',valueType:{type:'double'}}})
    await flush();assert.equal(state.currentMember.value,true)
    state.changeObject();assert.equal(state.objectType.value,'device');assert.equal(state.objectId.value,'')
    state.cancel();await inherited
  }finally{scope.stop()}
})

test('关联输出只列指标且允许其公开类型，不读取对象物模型',async()=>{
  const {scope,state}=fixture()
  const before=reads.length
  metricOutputs.value=[{config:{id:'C1',targetType:'device',targetId:'D1'},template:{id:'T1',inputDefinitions:[],parameterDefinitions:[],outputs:[],definitions:[{id:'online',resultType:{type:'boolean'}}]},output:{metricId:'online'}}]
  try{
    const pending=state.pickSource({context,input:{id:'metric',source:{kind:'metric'}},purpose:'reference',hint:{sources:['metric']}})
    await flush();assert.equal(state.canChangeObject.value,true)
    assert.equal(state.objectId.value,'');assert.equal(state.choosingObject.value,true);assert.equal(state.canConfirm.value,false)
    await state.selectObject('D1');await flush()
    assert.equal(reads.length,before);assert.equal(state.items.value.length,1)
    state.chooseMethod(method(state,'online'))
    assert.equal(state.open.value,true,'selection remains a draft until explicit confirmation')
    assert.equal(state.requiresConfirmation.value,true);assert.equal(state.canConfirm.value,true)
    state.confirm()
    const value=await pending;assert.equal(value.mapping.thingId,'D1');assert.equal(value.mapping.configId,'C1')
  }finally{metricOutputs.value=[];scope.stop()}
})

test('每次添加已有指标先选来源，取消和上次选择不绑定承接对象',async()=>{
  const {scope,state}=fixture()
  try{
    for(const owner of [context,{ownerType:'space',ownerId:'S1'}, {ownerType:'product',ownerId:'P1',targetType:'device',targetId:'*',scope:'children'}]){
      const pending=state.pickSource({context:owner,input:{id:'metric',source:{kind:'metric'}},purpose:'reference'})
      await flush();assert.equal(state.objectId.value,'');assert.equal(state.choosingObject.value,true);assert.equal(state.canConfirm.value,false)
      await state.selectObject('chosen');state.cancel();assert.equal(await pending,undefined)
    }
  }finally{scope.stop()}
})
const method=(state,id,path)=>state.items.value.flatMap(item=>item.methods).find(item=>item.id===id && (path===undefined || item.valuePath===path))

test('已有指标来源保留显式枚举和对象声明，不退化为顶层type或默认double',async()=>{
  const schema={type:'enum',valueType:{type:'int'},elements:[{value:0,text:'停止'},{value:1,text:'运行'}]}
  const spec={id:'source',name:'来源',inputDefinitions:[],parameterDefinitions:[],definitions:[{id:'state',resultType:schema}],outputs:[]}
  metricOutputs.value=[{config:{id:'C1'},template:spec,output:{metricId:'state',valueType:'enum'}}]
  const {scope,state}=fixture()
  try{
    const pending=state.pickSource({context,input:{id:'value',valueType:schema}});await flush()
    assert.deepEqual(JSON.parse(JSON.stringify(method(state,'state').valueType)),schema)
    state.cancel();await pending
    spec.definitions[0]={id:'state'};metricOutputs.value=[{config:{id:'C1'},template:spec,output:{metricId:'state'}}]
    const unknown=state.pickSource({context,input:{id:'value',valueType:{type:'double'}}});await flush()
    assert.equal(method(state,'state'),undefined)
    state.cancel();await unknown
  }finally{metricOutputs.value=[];scope.stop()}
})

test('绑定默认实际目标，但可切换独立来源并保留完整对象身份；声明导入仍可选对象',async()=>{
  const {scope,state}=fixture();reads.length=0
  try{
    const pending=state.pickSource({context:{...context,ownerType:'space',ownerId:'S1'},input:{id:'value',valueType:{type:'double'}}});await flush()
    assert.equal(state.objectId.value,'D1');assert.equal(state.objectType.value,'device');assert.equal(state.canChangeObject.value,true)
    state.changeObject();state.changeObjectType('device');await state.selectObject('other');await flush()
    assert.equal(state.objectId.value,'other');assert.equal(state.choosingObject.value,false)
    assert.deepEqual(reads[0],['device','D1'])
    state.chooseMethod(method(state,'temperature'));assert.equal((await pending).mapping.thingId,'other')
    const declaration=state.pickSource({context,input:{id:'value'},purpose:'declaration'});await state.selectObject('example');await flush()
    assert.equal(state.canChangeObject.value,true);state.chooseMethod(method(state,'temperature'));await declaration
  }finally{scope.stop()}
})

test('产品成员引用保持相对目标，模型来自归属对象，不枚举或误用产品汇总',async()=>{
  const {scope,state}=fixture();reads.length=0
  try{
    const pending=state.pickSource({context:{ownerType:'product',ownerId:'P1',targetType:'device',targetId:'*',scope:'children'},input:{id:'value',valueType:{type:'double'}}});await flush()
    assert.equal(state.currentMember.value,true);assert.deepEqual(reads[0],['product','P1'])
    assert.equal(reads.some(([kind])=>kind==='capabilities'),false)
    assert.equal(state.business.methods.value.length,0)
    state.chooseMethod(method(state,'temperature'));const result=await pending
    assert.equal(result.mapping.thingType,'device');assert.equal(result.mapping.thingId,undefined)
  }finally{scope.stop()}
})

test('声明目录排除动作；查询输出保留类型语义，参数只开放显式配置项',async()=>{
  const {scope,state}=fixture();capabilities=[query,{id:'start',name:'启动',kind:'action'}];metadataReads.length=0
  try{
    const pending=state.pickSource({context,input:{id:'value',valueType:{type:'double'},semantics:{semanticId:'urn:temperature'}}});await flush()
    assert.deepEqual(metadataReads,[['device','D1','summary']])
    assert.deepEqual(state.business.methods.value.find(item=>item.valuePath==='temperature').command.inputs.map(item=>item.id),['limit'])
    const tree=sourceTree(state.groups.value,schema=>metricSourceMatchesInput(state.request.value.input,{valueType:schema}))
    const queryRoot=tree.flatMap(node=>node.item ? [node] : node.children || []).find(node=>node.item.methods.some(method=>method.kind==='businessQuery'))
    assert.ok(queryRoot)
    assert.equal(queryRoot.item.methods[0].valuePath,'$')
    assert.equal(queryRoot.selectable,false,'structured metadata does not become a selectable numeric value')
    assert.deepEqual(queryRoot.children.map(node=>node.fieldPath),[['temperature'],['count']])
    assert.ok(queryRoot.children.every(node=>node.selectable))
    assert.equal(state.items.value.flatMap(item=>item.methods).some(item=>item.capability?.kind==='action'),false)
    state.chooseMethod(method(state,'summary','temperature'));state.business.parameters.value={limit:0};state.confirm()
    const result=await pending
    assert.equal(result.mapping.providerSource.provider,'ontology');assert.equal(result.mapping.providerSource.sourceType,'summary')
    assert.equal(result.mapping.providerSource.configuration.valuePath,'temperature');assert.equal(result.mapping.providerSource.configuration.parameters.limit,0)
  }finally{capabilities=[query];scope.stop()}
})

test('本体绑定按能力与字段恢复，保留零值参数和未编辑扩展',async()=>{
  const {scope,state}=fixture()
  try{
    const mapping={kind:'provider',thingType:'device',thingId:'D1',id:'temperature',custom:false,providerSource:{provider:'ontology',sourceType:'summary',configuration:{valuePath:'temperature',parameters:{limit:0},custom:0}}}
    const pending=state.pickSource({context,input:{id:'value',valueType:{type:'double'}},mapping});await flush()
    assert.equal(state.method.value.valuePath,'temperature');assert.equal(state.canConfirm.value,true)
    assert.equal(state.business.parameters.value.limit,0);state.confirm();const result=await pending
    assert.equal(result.mapping.custom,false);assert.equal(result.mapping.providerSource.configuration.custom,0)
  }finally{scope.stop()}
})

test('重开受限来源提示下的业务查询、事件和声明属性映射均恢复并可确认',async()=>{
  const {scope,state}=fixture()
  const originalDescribe=api.describeMetricProvider
  api.describeMetricProvider=async()=>({schema:{type:'boolean'},capabilities:['subscribe']})
  const queryCapability={id:'summary',name:'统计',kind:'query',configurableParameters:['limit'],bindings:{id:{source:'subjectId'}},
    reference:{provider:'ontology',sourceType:'summary',configuration:{}},
    metadata:{id:'read',name:'读取',inputs:[],output:{type:'double'}}}
  const eventCapability={id:'changed',name:'变更事件',kind:'event',
    reference:{provider:'events',sourceType:'event',configuration:{}},metadata:{valueType:{type:'double'}}}
  const declarationCapability={id:'declared',name:'声明属性',kind:'property',
    reference:{provider:'ontology',sourceType:'property',configuration:{}},metadata:{id:'declared',valueType:{type:'double'}}}
  try{
    for(const {capability,hint,mapping,kind,valueType} of [
      {capability:queryCapability,hint:{sources:['property']},mapping:{kind:'provider',thingType:'device',thingId:'D1',id:'summary',providerSource:{provider:'ontology',sourceType:'summary',configuration:{}}},kind:'businessQuery',valueType:{type:'double'}},
      {capability:eventCapability,hint:{sources:['property']},mapping:{kind:'provider',thingType:'device',thingId:'D1',id:'changed',providerSource:{provider:'events',sourceType:'event',configuration:{}}},kind:'businessEvent',valueType:{type:'boolean'}},
      {capability:declarationCapability,hint:{sources:['event']},mapping:{kind:'provider',thingType:'device',thingId:'D1',id:'declared',providerSource:{provider:'ontology',sourceType:'property',configuration:{}}},kind:'businessQuery',valueType:{type:'double'}},
    ]){
      catalogReply=async()=>[capability]
      const input={id:'value',valueType}
      const pending=state.pickSource({context,input,hint,mapping,purpose:kind==='businessQuery'&&capability.kind==='property'?'declaration':undefined})
      await flush();await flush()
      assert.equal(state.method.value?.kind,kind,`${capability.id} mapping is restored`)
      assert.equal(state.canConfirm.value,true,`${capability.id} mapping can be confirmed (${state.method.value?.kind}, category=${state.category.value}, selectedField=${JSON.stringify(state.selectedField.value)}, business selected=${state.business.selected.value?.kind}, loading=${state.business.loading.value}, target=${state.business.canConfirm.value})`)
      state.cancel();await pending
    }
  }finally{catalogReply=undefined;api.describeMetricProvider=originalDescribe;scope.stop()}
})

test('实时和历史读取需求按声明准入，不把当前摘要当历史或订阅',async()=>{
  const {scope,state}=fixture()
  try{
    for(const options of [{scheduled:false},{input:{id:'value',valueType:{type:'double'},source:{lookback:'1h'}}}]){
      const pending=state.pickSource({context,input:{id:'value',valueType:{type:'double'}},...options});await flush()
      assert.equal(method(state,'summary','count'),undefined)
      state.chooseMethod(state.business.methods.value.find(item=>item.valuePath==='count'));state.confirm()
      assert.equal(state.canConfirm.value,false);assert.equal(state.open.value,true)
      state.cancel();await pending
    }
    capabilities=[{...query,id:'history',bindings:{from:{source:'from'},to:{source:'to'}},evidenceMapping:{observedAt:'timestamp'}}]
    const pending=state.pickSource({context,input:{id:'value',valueType:{type:'double'},source:{lookback:'1h'}}});await flush()
    state.chooseMethod(method(state,'history','count'));state.confirm()
    assert.equal((await pending).mapping.providerSource.configuration.historyCapability,'history')
  }finally{capabilities=[query];scope.stop()}
})

test('同一事件的不同字段分开选择，仅相同路径的显式关联查询提供读取方式',()=>{
  const count={key:'event:changed:count',kind:'businessEvent',id:'changed',name:'次数',valuePath:'count',capabilities:['subscribe']}
  const timestamp={...count,key:'event:changed:timestamp',name:'时间',valuePath:'timestamp'}
  const queryCount={...count,key:'query:summary:count',kind:'businessQuery',id:'summary',capabilities:['current'],command:{expands:{metricSource:{eventType:'changed'}}}}
  const unrelated={...queryCount,key:'query:other:count',id:'other',command:{}}
  const items=sourceItems([count,timestamp,queryCount,unrelated])
  assert.equal(items.length,3)
  assert.deepEqual(items.find(item=>item.name==='次数').methods,[count,queryCount])
  assert.deepEqual(items.find(item=>item.name==='时间').methods,[timestamp])
  assert.deepEqual(items.find(item=>item.key===unrelated.key).methods,[unrelated])
})

test('结构化事件字段保留语义声明，可绑定事件字段',async()=>{
  const {scope,state}=fixture();capabilities=[{id:'changed',name:'状态变化',kind:'event',event:{transport:'structuredEvent',definitionId:'changed'}}]
  try{
    const pending=state.pickSource({context,scheduled:false,input:{id:'value',valueType:{type:'boolean'},semantics:{semanticId:'urn:active'}}});await flush()
    const candidate=method(state,'changed','active');assert.ok(candidate)
    state.chooseMethod(candidate);state.confirm()
    const result=await pending
    assert.equal(result.mapping.providerSource.sourceType,'changed');assert.equal(result.mapping.providerSource.configuration.valuePath,'active')
  }finally{capabilities=[query];scope.stop()}
})

test('有时间窗但缺观测时间的查询不冒充当前值',async()=>{
  const {scope,state}=fixture();capabilities=[{...query,bindings:{from:{source:'from'},to:{source:'to'}}}]
  try{
    const pending=state.pickSource({context,input:{id:'value',valueType:{type:'double'}}});await flush()
    assert.equal(method(state,'summary','count'),undefined)
    const unavailable=state.business.methods.value.find(item=>item.valuePath==='count')
    assert.equal(state.issue(unavailable),'sourceNoCurrent');state.chooseMethod(unavailable)
    assert.equal(state.canConfirm.value,false)
    state.cancel();await pending
  }finally{capabilities=[query];scope.stop()}
})

test('显式subject反显保留来源对象及运行目标',async()=>{
  const {scope,state}=fixture()
  try{
    const subject={type:'fleet',id:'F1'}
    const mapping={kind:'provider',thingType:'device',thingId:'D1',id:'count',providerSource:{provider:'ontology',sourceType:'summary',subject,configuration:{valuePath:'count',parameters:{limit:0}}}}
    const pending=state.pickSource({context,input:{id:'value',valueType:{type:'long'}},mapping});await flush()
    assert.equal(state.objectType.value,'fleet');assert.equal(state.objectId.value,'F1')
    state.confirm();const result=await pending
    assert.deepEqual(result.mapping.providerSource.subject,subject);assert.equal(result.mapping.thingType,'device');assert.equal(result.mapping.thingId,'D1')
  }finally{scope.stop()}
})

test('属性建议直接显示地区声明的当前气温，保留原来源映射和读取限制',async()=>{
  const {scope,state}=fixture()
  const weather={id:'weather/temperatureC',name:'气温',kind:'property',capabilities:['current'],
    reference:{provider:'objects',sourceType:'property',configuration:{providerId:'weather',property:'temperatureC'}},
    metadata:{id:'temperatureC',name:'气温',valueType:{type:'double',unit:'°C'}}}
  const ordinaryQuery={id:'weather/summary',name:'其他查询',kind:'query',capabilities:['current'],
    reference:{provider:'objects',sourceType:'query',configuration:{providerId:'weather',commandId:'summary'}},
    metadata:{id:'summary',output:{type:'double'}}}
  const visible=()=>state.groups.value.flatMap(group=>group.items).flatMap(item=>item.methods)
  const request={context,input:{id:'temperature',valueType:{type:'double'}},hint:{sources:['property']},scheduled:true}
  try{
    catalogReply=async type=>type==='area'?[weather,ordinaryQuery]:[]
    const pending=state.pickSource(request);await flush()
    state.changeObject();state.changeObjectType('area');await state.selectObject('CQ','重庆');await flush()
    assert.equal(state.showAllSources.value,false)
    const selected=visible().find(item=>item.id===weather.id)
    assert.ok(selected,'声明的属性默认可见，无需查看全部来源')
    assert.equal(selected.unit,'°C')
    assert.equal(visible().some(item=>item.id===ordinaryQuery.id),false,'不把任意业务查询当成属性推荐')
    state.chooseMethod(selected);await flush();assert.equal(state.canConfirm.value,true);state.confirm()
    const {mapping}=await pending
    assert.equal(mapping.kind,'provider');assert.equal(mapping.thingType,'area');assert.equal(mapping.thingId,'CQ')
    assert.equal(mapping.providerSource.provider,'objects');assert.equal(mapping.providerSource.sourceType,'property')
    assert.equal(mapping.providerSource.configuration.property,'temperatureC')
    for (const variant of [{...request,input:{...request.input,source:{lookback:'PT1H'}}},{...request,scheduled:false}]) {
      const waiting=state.pickSource({...variant,mapping});await flush()
      assert.equal(visible().some(item=>item.id===weather.id),false,'仅当前值不充当历史或订阅来源')
      state.cancel();await waiting
    }
  }finally{state.cancel();scope.stop();catalogReply=undefined}
})

test('统一来源目录只请求一次，取消后迟到快照不回填',async()=>{
  const {scope,state}=fixture();let complete,calls=0
  try{
    catalogReply=()=>{calls++;return new Promise(resolve=>{complete=resolve})}
    const pending=state.pickSource({context,input:{id:'value',valueType:{type:'double'}}});await flush();assert.equal(calls,1)
    state.cancel();await pending;complete([{...query,reference:{provider:'objects',sourceType:'query',configuration:{commandId:'read'}},metadata:{output:{type:'long'}}}]);await flush()
    assert.equal(state.business.methods.value.length,0);assert.equal(calls,1)
  }finally{catalogReply=undefined;scope.stop()}
})

test('权限撤销后目录及选择清空，重试不复用旧授权',async()=>{
  const {scope,state}=fixture()
  try{
    const pending=state.pickSource({context,input:{id:'value',valueType:{type:'double'}}});await flush();state.selectMethod(method(state,'summary','count'))
    denied=true;await Promise.all([state.loadObject(),state.business.load()]);await flush()
    assert.equal(state.business.methods.value.length,0);assert.equal(state.business.failed.value,true);assert.equal(state.canConfirm.value,false)
    denied=false;await Promise.all([state.loadObject(),state.business.load()]);await flush();assert.ok(method(state,'temperature'))
    state.cancel();await pending
  }finally{denied=false;scope.stop()}
})

test('未声明类型不额外过滤目录，导入声明保留原语义',async()=>{
  const {scope,state}=fixture()
  try{
    const pending=state.pickSource({context,input:{id:'value',valueType:{},semantics:{}}});await flush()
    assert.ok(method(state,'temperature'))
    state.showAllSources.value=true;await flush();assert.ok(state.groups.value.length > 0)
    state.propertyId.value='temperature';state.confirm();assert.equal(state.canConfirm.value,false);assert.equal(state.open.value,true)
    state.cancel();await pending
    const reference=state.pickSource({context,input:{id:'value'},purpose:'declaration'});await state.selectObject('D1');await flush()
    assert.ok(method(state,'temperature'))
    state.chooseMethod(method(state,'temperature'))
    assert.deepEqual((await reference).declaration.semantics,{semanticId:'urn:temperature'})
  }finally{scope.stop()}
})

test('语义不限制来源选择，查看全部来源仍保留类型约束',async()=>{
  const {scope,state}=fixture()
  try{
    const pending=state.pickSource({context,input:{id:'value',semantics:{semanticId:'urn:temperature'}}});await flush()
    assert.ok(method(state,'temperature'));assert.ok(method(state,'summary','temperature'));assert.ok(method(state,'summary','count'))
    state.showAllSources.value=true;await flush();assert.ok(method(state,'summary','count'))
    state.chooseMethod(method(state,'summary','temperature'));state.confirm()
    assert.deepEqual((await pending).declaration.semantics,{semanticId:'urn:temperature'})
    const invalid=state.pickSource({context,input:{id:'value',valueType:{type:'boolean'}},mapping:{kind:'property',thingType:'device',thingId:'D1',id:'temperature'}});await flush()
    assert.equal(state.method.value,undefined);assert.equal(state.canConfirm.value,false);assert.equal(state.items.value.length,0)
    state.propertyId.value='temperature';state.confirm();assert.equal(state.open.value,true)
    state.cancel();await invalid
  }finally{scope.stop()}
})


test('old flattened query field keeps provider path and parameters through tree highlight, save and reopen',async()=>{
  const {scope,state}=fixture()
  const capability={id:'forecast/query',name:'Forecast',kind:'query',capabilities:['current'],configurableParameters:['days'],
    reference:{provider:'objects',sourceType:'query',configuration:{providerId:'forecast',commandId:'query'}},
    metadata:{inputs:[{id:'days',valueType:{type:'int'}}],output:{type:'object',properties:[{id:'precipitation1hMm',name:'Rain',valueType:{type:'double',unit:'mm'}}]}}}
  const original={kind:'provider',thingType:'device',id:'precipitation1hMm',providerSource:{provider:'objects',sourceType:'query',configuration:{providerId:'forecast',commandId:'query',valuePath:'precipitation1hMm',parameters:{days:3}}}}
  const request={context:{ownerType:'device',ownerId:'',targetType:'device',targetId:'*',scope:'type'},input:{id:'rain',valueType:{type:'double'}}}
  typeCatalogReply=async()=>[capability]
  try{
    const pending=state.pickSource({...request,mapping:structuredClone(original)});await flush();await flush()
    assert.equal(state.method.value.valuePath,'precipitation1hMm')
    assert.deepEqual(state.business.parameters.value,{days:3})
    const tree=sourceTree(state.groups.value,schema=>schema.type==='double')
    const root=tree.flatMap(node=>node.item ? [node] : node.children || []).find(node=>node.item.methods.some(method=>method.valuePath==='$'))
    assert.ok(root)
    const leaf=root.children[0]
    assert.equal(sourceTreeSelectedKey(tree,state.selectedKey.value,state.valuePath.value),leaf.key)
    assert.equal(state.canConfirm.value,true)
    state.confirm();const selected=await pending
    assert.deepEqual(selected.mapping,original,'display aliases must not migrate an unedited provider configuration')
    const reopened=state.pickSource({...request,mapping:selected.mapping});await flush();await flush()
    assert.equal(state.method.value.valuePath,'precipitation1hMm')
    assert.deepEqual(state.business.parameters.value,{days:3})
    const restored=sourceTree(state.groups.value,schema=>schema.type==='double')
    assert.equal(sourceTreeSelectedKey(restored,state.selectedKey.value,state.valuePath.value),leaf.key)
    state.confirm();assert.deepEqual((await reopened).mapping,original)
  }finally{state.cancel();scope.stop();typeCatalogReply=async()=>[]}
})

test('explicit zero-hop selection restores the metric target after a fixed source of another type',async()=>{
  const {scope,state}=fixture()
  const context={ownerType:'owner',ownerId:'owner-1',targetType:'target',targetId:'target-1',label:'Current target'}
  try{
    const pending=state.pickSource({context,input:{id:'value',valueType:{type:'double'}}});await flush()
    state.changeObject();state.changeObjectType('other');await state.selectObject('other-1','Other')
    assert.equal(state.objectType.value,'other');assert.equal(state.objectId.value,'other-1')
    state.selectRelation({objectType:'target'});await flush()
    assert.equal(state.relation.value,undefined)
    assert.equal(state.objectType.value,'target');assert.equal(state.objectId.value,'target-1')
    assert.equal(state.objectName.value,'Current target')
    state.cancel();await pending
  }finally{state.cancel();scope.stop()}
})


test('switching event/query methods retains only a compatible same-item nested path and restores saved query parameters',async()=>{
  const {scope,state}=fixture(),originalDescribe=api.describeMetricProvider
  const schema={type:'object',properties:[{id:'measurements',name:'Measurements',valueType:{type:'object',properties:[{id:'rpm',name:'RPM',valueType:{type:'double'}}]}}]}
  const queryCapability=(id,output)=>({id,name:id,kind:'query',capabilities:['current'],configurableParameters:['limit'],
    reference:{provider:'objects',sourceType:'query',configuration:{providerId:'readings',commandId:id}},
    metadata:{id,inputs:[{id:'limit',valueType:{type:'int'}}],expands:{metricSource:{eventType:'changed'}},output}})
  const declared=[{id:'changed',name:'Reading changed',kind:'event',capabilities:['current','subscribe'],event:{transport:'structuredEvent'},
    reference:{provider:'events',sourceType:'changed',configuration:{}},metadata:{}},
    queryCapability('read',schema),
    queryCapability('incompatible',{type:'object',properties:[{id:'measurements',valueType:{type:'object',properties:[{id:'rpm',valueType:{type:'string'}}]}},{id:'other',valueType:{type:'double'}}]}),
    queryCapability('missing',{type:'object',properties:[{id:'other',valueType:{type:'double'}}]})]
  const request={context:{ownerType:'device',ownerId:'',targetType:'device',targetId:'*',scope:'type'},input:{id:'rpm',valueType:{type:'double'}}}
  typeCatalogReply=async()=>declared
  api.describeMetricProvider=async()=>({schema,capabilities:['current','subscribe']})
  const path=['measurements','rpm']
  try{
    const pending=state.pickSource(request);await flush();await flush()
    const root=id=>state.items.value.flatMap(item=>item.methods).find(method=>method.id===id && method.valuePath==='$')
    const event=root('changed'),query=root('read')
    assert.ok(event);assert.ok(query)
    state.chooseMethod(event,path)
    const group=state.selectedKey.value
    state.selectMethod(query)
    assert.equal(state.selectedKey.value,group)
    assert.deepEqual(state.valuePath.value,path)
    assert.equal(state.canConfirm.value,true)
    state.selectMethod(root('incompatible'))
    assert.deepEqual(state.valuePath.value,[],'same path with incompatible type is not carried over')
    assert.equal(state.canConfirm.value,false)
    state.chooseMethod(event,path);state.selectMethod(root('missing'))
    assert.deepEqual(state.valuePath.value,[],'missing path is not carried over')
    state.chooseMethod(event,path)
    state.properties.value=[temperature];await flush()
    state.selectMethod(state.items.value.flatMap(item=>item.methods).find(method=>method.kind==='property'))
    assert.deepEqual(state.valuePath.value,[],'a different source item starts with its whole value')
    state.chooseMethod(event,path);state.selectMethod(query)
    state.business.parameters.value={limit:2};state.confirm()
    const selected=await pending
    assert.equal(selected.mapping.providerSource.configuration.commandId,'read')
    assert.deepEqual(selected.mapping.valuePath,path)
    assert.deepEqual(selected.mapping.providerSource.configuration.parameters,{limit:2})
    const reopened=state.pickSource({...request,mapping:selected.mapping});await flush();await flush()
    assert.equal(state.method.value.id,'read')
    assert.deepEqual(state.valuePath.value,path)
    assert.deepEqual(state.business.parameters.value,{limit:2})
    assert.equal(state.canConfirm.value,true)
    state.confirm();assert.deepEqual((await reopened).mapping,selected.mapping)
  }finally{state.cancel();scope.stop();typeCatalogReply=async()=>[];api.describeMetricProvider=originalDescribe}
})

test('default recipe selects its type first, discovers the exact query, and preserves explicit parameters on reopen',async()=>{
  const {scope,state}=fixture()
  const source={provider:'objects',sourceType:'query',configuration:{providerId:'readings',commandId:'forecastAt',valuePath:'$',parameters:{afterHours:1}}}
  const capability={id:'readings/forecastAt',name:'Forecast at time',kind:'query',capabilities:['current'],configurableParameters:['afterHours'],
    reference:{...source,configuration:{providerId:'readings',commandId:'forecastAt'}},
    metadata:{id:'forecastAt',inputs:[{id:'afterHours',valueType:{type:'int'}}],output:{type:'object',properties:[{id:'rain',name:'Rain',valueType:{type:'double',unit:'mm'}}]}}}
  const request={context,input:{id:'rain',valueType:{type:'double'},defaultSource:{objectType:'region',source,valuePath:['rain']}}}
  catalogReply=async(type,id)=>{assert.equal(type,'region');assert.ok(['R1','R2'].includes(id));return [capability]}
  try{
    const pending=state.pickSource(request);await flush()
    assert.equal(state.choosingObject.value,true);assert.equal(state.objectType.value,'region');assert.equal(state.objectId.value,'')
    await state.selectObject('R1','Region one');await flush();await flush()
    const selected=await pending
    assert.equal(state.open.value,false,'complete published parameters require only selecting the object')
    assert.equal(selected.mapping.thingType,'region');assert.equal(selected.mapping.thingId,'R1')
    assert.deepEqual(selected.mapping.valuePath,['rain'])
    assert.deepEqual(selected.mapping.providerSource.configuration.parameters,{afterHours:1})
    const reopened=state.pickSource({...request,mapping:selected.mapping});await flush();await flush()
    assert.equal(state.objectId.value,'R1');assert.deepEqual(state.business.parameters.value,{afterHours:1})
    assert.equal(state.open.value,true,'an explicit mapping remains editable')
    state.business.parameters.value={afterHours:3}
    state.confirm();selected.mapping=(await reopened).mapping
    assert.deepEqual(selected.mapping.providerSource.configuration.parameters,{afterHours:3})
    const moved=state.pickSource({...request,mapping:selected.mapping});await flush();await flush()
    state.changeObject();await state.selectObject('R2','Region two');await flush();await flush()
    assert.equal(state.method.value.id,capability.id)
    assert.deepEqual(state.business.parameters.value,{afterHours:3},'changing the object preserves explicit parameters instead of applying defaults again')
    state.confirm();const changed=await moved
    assert.equal(changed.mapping.thingId,'R2')
    assert.deepEqual(changed.mapping.providerSource.configuration.parameters,{afterHours:3})
  }finally{state.cancel();scope.stop();catalogReply=undefined}
})

test('成员按关系、引用和后续关系选取当前值，保留原方向和终点声明，不固定到实例',async()=>{
  const request={get:async url=>{
    assert.equal(url,'/relation/objects/site/providers')
    return {status:200,result:[{name:'位置',providerId:'site',metadata:{properties:[
      {id:'stationId',name:'普通编号'},
      {id:'observatory',name:'观测点',expands:{reference:{targetType:'station'}}},
    ]}}]}
  }}
  const {loadMetricReferences}=createMetricLoader({'@jetlinks-web/core':{request},'../utils/ndjson':{}})('api/metricReferences.ts')
  const {editRelation}=load('components/Metric/source-picker/sources/metricRelation.ts')
  const options=await loadMetricReferences('site')
  assert.equal(options.length,1)
  const first={objectType:'asset',related:{relation:'contains',objectType:'site',options:{reverse:true}}}
  const path=editRelation('asset',first).replace(1,1,options[0].step)
  assert.deepEqual(path.related.next,{objectType:'station',options:{reference:{providerId:'site',property:'observatory'}}})
  const editor=editRelation('asset',path)
  assert.equal(editor.endpoint,'station');assert.deepEqual(editor.replace(1,2),first)
  const last={relation:'reportsTo',objectType:'endpoint'}
  const chain=editor.replace(2,2,{objectType:'station',related:last})
  assert.deepEqual(editRelation('asset',chain).fields()[2].relation,{objectType:'station',related:last})
  assert.deepEqual(editRelation('asset',chain).replace(2,3),path)
  const other={objectType:'station',options:{reference:{providerId:'site',property:'other'}}}
  const switched=editRelation('asset',chain).replace(1,2,other)
  assert.deepEqual(switched.related.next,{...other,next:last})
  const longer={objectType:'asset',related:{relation:'via',objectType:'hub',next:{relation:'to',objectType:'node',next:first.related}}}
  assert.deepEqual(editRelation('asset',chain).replace(0,1,longer),longer,'a suffix cannot exceed the shared path length')
  assert.deepEqual(editRelation('asset',chain).replace(0,1,{objectType:'asset',related:last}),{objectType:'asset',related:last})
  const {scope,state}=fixture()
  const source={provider:'objects',sourceType:'property',configuration:{providerId:'readings',property:'amount',valuePath:'$'}}
  const capability={id:'readings/amount',name:'读数',kind:'property',capabilities:['current','subscribe'],reference:source,metadata:{valueType:{type:'double'}}}
  const config={context:{ownerType:'collection',ownerId:'P1',targetType:'asset',targetId:'*',scope:'children'},
    input:{id:'value',valueType:{type:'double'}},scheduled:true}
  typeCatalogReply=async type=>type==='endpoint'?[capability,{...capability,id:'past',capabilities:['history']}]:[]
  try{
    const pending=state.pickSource(config);await flush()
    state.selectRelation(chain);await flush();await flush()
    const methods=state.business.methods.value
    assert.deepEqual(methods.map(item=>item.id),[capability.id])
    assert.deepEqual(methods[0].capabilities,['current'])
    state.chooseMethod(methods[0]);if(state.open.value)state.confirm()
    const {mapping}=await pending
    assert.equal(mapping.thingType,'asset');assert.equal(mapping.thingId,undefined)
    assert.equal(mapping.providerSource.subject,undefined)
    assert.deepEqual(mapping.providerSource.configuration.object,chain)
    const reopened=state.pickSource({...config,mapping});await flush();await flush()
    assert.equal(state.method.value?.id,capability.id)
    state.selectRelation(undefined);await flush();assert.equal(state.canConfirm.value,false)
    state.cancel();await reopened
    const recipe=state.pickSource({...config,input:{...config.input,defaultSource:{objectType:'endpoint',source}}})
    state.selectRelation(path);await flush();assert.equal(state.selected.value,undefined)
    state.selectRelation(chain);await flush();await flush()
    assert.deepEqual((await recipe).mapping.providerSource.configuration.object,chain)
  }finally{state.cancel();scope.stop();typeCatalogReply=async()=>[]}
})

test('default recipes keep scoped inputs relative and allow fixed instances for individual objects',async()=>{
  const {scope,state}=fixture(),instances=[]
  const source={provider:'objects',sourceType:'property',configuration:{providerId:'readings',property:'amount',valuePath:'$'}}
  const capability={id:'readings/amount',name:'Amount',kind:'property',capabilities:['current'],reference:source,metadata:{valueType:{type:'double'}}}
  const request={context:{ownerType:'device',ownerId:'',targetType:'device',targetId:'*',scope:'type'},input:{id:'amount',valueType:{type:'double'},defaultSource:{objectType:'region',source}}}
  typeCatalogReply=async type=>type==='region' ? [capability] : []
  catalogReply=async(type,id)=>{instances.push([type,id]);return [capability]}
  const path={objectType:'device',related:{objectType:'region',relation:'locatedIn',options:{reverse:true}}}
  try{
    const pending=state.pickSource(request);await flush()
    assert.equal(state.canChangeObject.value,false)
    assert.equal(state.currentMember.value,true)
    await state.selectObject('R2','Region two');await flush()
    assert.equal(state.currentMember.value,true)
    state.selectRelation(path);await flush();await flush()
    const selected=await pending
    assert.equal(selected.mapping.thingType,'device');assert.equal(selected.mapping.thingId,undefined)
    assert.deepEqual(selected.mapping.providerSource.configuration.object,path)
    assert.deepEqual(instances,[])
    typeCatalogReply=async type=>type==='device' ? [capability] : []
    const current=await state.pickSource({...request,input:{...request.input,defaultSource:{objectType:'device',source}}})
    assert.equal(current.mapping.thingType,'device');assert.equal(current.mapping.thingId,undefined)
    assert.equal(current.mapping.providerSource.configuration.object,undefined)
    assert.deepEqual(instances,[])
    const fixed=state.pickSource({...request,context});await flush()
    assert.equal(state.canChangeObject.value,true)
    await state.selectObject('R2','Region two');await flush();await flush()
    const result=await fixed
    assert.equal(result.mapping.thingType,'region');assert.equal(result.mapping.thingId,'R2')
    assert.equal(result.mapping.providerSource.configuration.object,undefined)
    assert.deepEqual(instances,[['region','R2']])
  }finally{state.cancel();scope.stop();catalogReply=undefined;typeCatalogReply=async()=>[]}
})

test('a default recipe never replaces an existing different provider source or its parameters',async()=>{
  const {scope,state}=fixture()
  const capability={id:'other',name:'Other',kind:'query',capabilities:['current'],configurableParameters:['limit'],
    reference:{provider:'objects',sourceType:'query',configuration:{providerId:'other',commandId:'read'}},
    metadata:{inputs:[{id:'limit',valueType:{type:'int'}}],output:{type:'double'}}}
  const mapping={kind:'provider',thingType:'asset',thingId:'A1',id:'$',providerSource:{...capability.reference,configuration:{...capability.reference.configuration,valuePath:'$',parameters:{limit:9}}}}
  const defaultSource={objectType:'region',source:{provider:'objects',sourceType:'query',configuration:{providerId:'readings',commandId:'forecastAt',valuePath:'$',parameters:{limit:1}}}}
  catalogReply=async()=>[capability]
  try{
    const pending=state.pickSource({context,input:{id:'amount',valueType:{type:'double'},defaultSource},mapping});await flush();await flush()
    assert.equal(state.recipeActive.value,false)
    assert.equal(state.objectType.value,'asset');assert.equal(state.objectId.value,'A1')
    assert.equal(state.method.value.id,'other');assert.deepEqual(state.business.parameters.value,{limit:9})
    state.confirm();assert.deepEqual((await pending).mapping,mapping)
  }finally{state.cancel();scope.stop();catalogReply=undefined}
})

test('provider declaration exports a type recipe with query parameters and literal field paths, never an instance or relation',async()=>{
  const {scope,state}=fixture()
  const capability={id:'readings/query',name:'Readings',kind:'query',capabilities:['current'],configurableParameters:['limit'],
    reference:{provider:'objects',sourceType:'query',configuration:{providerId:'readings',commandId:'read',thingId:'old',object:{objectType:'old',objectId:'old'}}},
    metadata:{inputs:[{id:'limit',valueType:{type:'int'}}],output:{type:'object',properties:[{id:'rain.total',name:'Amount',valueType:{type:'double'}}]}}}
  catalogReply=async()=>[capability]
  try{
    const pending=state.pickSource({context,input:{id:'amount',valueType:{type:'double'}},purpose:'declaration'});await flush()
    state.changeObjectType('region');await state.selectObject('R1','Region one');await flush();await flush()
    const method=state.business.methods.value.find(item=>item.valuePath==='$')
    state.chooseMethod(method,['rain.total']);state.business.parameters.value={limit:2};state.confirm()
    const result=await pending,recipe=result.declaration.defaultSource
    assert.equal(recipe.objectType,'region');assert.deepEqual(recipe.valuePath,['rain.total'])
    assert.equal(recipe.source.configuration.commandId,'read')
    assert.deepEqual(recipe.source.configuration.parameters,{limit:2})
    for(const field of ['thingId','object','objectId','objectSource','subject'])assert.equal(recipe.source.configuration[field],undefined)
    assert.equal(recipe.source.subject,undefined)
  }finally{state.cancel();scope.stop();catalogReply=undefined}
})


test('an unavailable default recipe stays editable and allows an explicit different source',async()=>{
  const {scope,state}=fixture()
  catalogReply=async()=>[]
  const defaultSource={objectType:'region',source:{provider:'objects',sourceType:'query',configuration:{providerId:'missing',commandId:'missing'}}}
  try{
    const pending=state.pickSource({context,input:{id:'value',valueType:{type:'double'},defaultSource}})
    await state.selectObject('R1','Region one');await flush();await flush()
    assert.equal(state.open.value,true);assert.equal(state.canConfirm.value,false)
    assert.equal(state.recipeActive.value,true);assert.equal(state.method.value,undefined)
    state.browseSources.value=true
    assert.equal(state.recipeActive.value,false)
    const other=state.items.value.flatMap(item=>item.methods).find(method=>method.kind==='property' && method.id==='temperature')
    assert.ok(other);state.chooseMethod(other)
    const selected=await pending
    assert.equal(selected.mapping.kind,'property');assert.equal(selected.mapping.thingId,'R1')
  }finally{state.cancel();scope.stop();catalogReply=undefined}
})


test('a recipe missing a public query parameter keeps confirmation and accepts an explicit zero',async()=>{
  const {scope,state}=fixture()
  const source={provider:'objects',sourceType:'query',configuration:{providerId:'readings',commandId:'read',valuePath:'$',parameters:{}}}
  const capability={id:'readings/read',name:'Read',kind:'query',capabilities:['current'],configurableParameters:['limit'],reference:source,
    metadata:{inputs:[{id:'limit',valueType:{type:'int'}}],output:{type:'double'}}}
  catalogReply=async()=>[capability]
  try{
    const pending=state.pickSource({context,input:{id:'value',valueType:{type:'double'},defaultSource:{objectType:'region',source}}})
    await state.selectObject('R1','Region');await flush();await flush()
    assert.equal(state.open.value,true);assert.equal(state.canConfirm.value,true)
    assert.deepEqual(state.business.parameters.value,{})
    state.business.parameters.value={limit:0};state.confirm()
    assert.deepEqual((await pending).mapping.providerSource.configuration.parameters,{limit:0})
  }finally{state.cancel();scope.stop();catalogReply=undefined}
})

test('explicit author recipe restoration discovers type capabilities and preserves fields and parameters without an instance',async()=>{
  const {scope,state}=fixture(),calls=[]
  const source={provider:'objects',sourceType:'query',configuration:{providerId:'readings',commandId:'read',valuePath:'$',parameters:{limit:4}}}
  const initialSource={objectType:'region',source,valuePath:['rain.total']}
  const capability={id:'readings/read',name:'Read',kind:'query',capabilities:['current'],configurableParameters:['limit'],reference:{...source,configuration:{providerId:'readings',commandId:'read'}},
    metadata:{inputs:[{id:'limit',valueType:{type:'int'}}],output:{type:'object',properties:[{id:'rain.total',valueType:{type:'double'}}]}}}
  typeCatalogReply=async type=>{calls.push(type);return [capability]}
  catalogReply=async()=>{throw Error('author restoration must not discover an instance')}
  try{
    const pending=state.pickSource({context,input:{id:'rain',valueType:{type:'double'},defaultSource:initialSource},purpose:'declaration',initialSource})
    await flush();await flush()
    assert.deepEqual(calls,['region'])
    assert.equal(state.objectType.value,'region');assert.equal(state.objectId.value,'')
    assert.equal(state.choosingObject.value,false)
    assert.equal(state.method.value.id,capability.id)
    assert.deepEqual(state.valuePath.value,['rain.total'])
    assert.deepEqual(state.business.parameters.value,{limit:4})
    assert.equal(state.open.value,true,'author editing never auto-completes a restored recipe')
    state.confirm();const selected=await pending
    assert.deepEqual(selected.declaration.defaultSource,initialSource)
    assert.equal(selected.mapping.thingId,undefined)
    const reference=state.pickSource({context,input:{id:'rain',valueType:{type:'double'},defaultSource:initialSource},purpose:'declaration'})
    await flush()
    assert.equal(state.defaultRecipe.value,undefined,'ordinary type reference does not silently apply the input default')
    state.cancel();await reference
  }finally{state.cancel();scope.stop();catalogReply=undefined;typeCatalogReply=async()=>[]}
})
