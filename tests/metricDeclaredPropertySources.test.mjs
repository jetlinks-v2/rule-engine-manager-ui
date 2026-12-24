import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, ref, nextTick } from 'vue'
import { loadMetricTestModule } from './metricTestModule.mjs'
import { resolve } from 'node:path'
import { createMetricLoader, sourceRoot } from './helpers/metricRuntime.mjs'

let capabilities=[]
const load=createMetricLoader({
  [resolve(sourceRoot,'api/metricBusinessSources.ts')]:{loadObjectSourceCapabilities:async()=>capabilities},
  [resolve(sourceRoot,'api/metricSources.ts')]:{describeMetricProvider:async()=>{throw new Error('property discovery must use its declared model')}},
})
const {useBusinessSources}=load('components/Metric/source-picker/sources/useBusinessSources.ts')

test('声明的数据项保留类型、单位与三种读取能力，保存原提供方及点位引用',async()=>{
  const updates={eventType:'measurements:updated',subscription:{collectorId:'C1'},filter:{pointId:'P1'},updateOnly:false}
  capabilities=[{id:'collector/P1',name:'温度',kind:'property',
    reference:{provider:'objects',sourceType:'property',configuration:{providerId:'collector',property:'P1',updates}},
    metadata:{id:'P1',name:'温度',valueType:{type:'double',unit:'℃'},expands:{semanticId:'urn:plant:temperature'}},
    capabilities:['current','subscribe','history']}]
  const scope=effectScope()
  try {
    const state=scope.run(()=>useBusinessSources(ref({context:{ownerType:'space',ownerId:'S1',targetType:'space'},
      input:{id:'temperature',valueType:{type:'double'}}}),ref({type:'collector',id:'C1',name:'采集器'}),ref(true)))
    await state.load()
    assert.equal(state.failed.value,false)
    assert.equal(state.methods.value.length,1)
    const item=state.methods.value[0]
    assert.equal(item.valueType.type,'double');assert.equal(item.unit,'℃')
    assert.deepEqual(item.capabilities,['current','subscribe','history'])
    state.select(item)
    const selection=state.selection()
    assert.equal(selection.mapping.kind,'provider')
    assert.equal(selection.mapping.thingId,'C1')
    assert.equal(selection.mapping.providerSource.sourceType,'property')
    assert.equal(selection.mapping.providerSource.configuration.property,'P1')
    assert.deepEqual(selection.mapping.providerSource.configuration.updates,updates)
    assert.equal(selection.mapping.providerSource.configuration.historyCapability,undefined)
    assert.equal(selection.declaration.semantics.semanticId,'urn:plant:temperature')
  } finally {scope.stop()}
})

test('对象和数组数据项作为完整输入，不生成后端未声明的子字段读取',async()=>{
  capabilities=[{id:'source/P2',name:'坐标',kind:'property',reference:{provider:'objects',sourceType:'property',configuration:{property:'P2'}},
    metadata:{id:'P2',valueType:{type:'object',properties:[{id:'x',valueType:{type:'double'}}]}},capabilities:['current']}]
  const scope=effectScope()
  try {
    const state=scope.run(()=>useBusinessSources(ref({context:{targetType:'space'},input:{id:'position'}}),
      ref({type:'measurement-source',id:'one',name:'来源'}),ref(true)))
    await state.load()
    assert.equal(state.methods.value.length,1)
    assert.equal(state.methods.value[0].valuePath,'$')
    assert.equal(state.methods.value[0].valueType.type,'object')
  } finally {scope.stop()}
})

test('显式读取命令的数据项不再提供旁路缓存候选，旧属性与仅历史声明保持原入口',async()=>{
  const api=createMetricLoader({
    '@jetlinks-web/core':{request:{get:async()=>({status:200,result:{properties:[
      {id:'declared',valueType:{type:'double'},expands:{dataAccess:{current:'latest'}}},
      {id:'legacy',valueType:{type:'long'}},
      {id:'history-only',valueType:{type:'double'},expands:{dataAccess:{history:'history'}}},
    ]}})}},
    [resolve(sourceRoot,'components/Metric/api.ts')]:{metricApi:{}},
    [resolve(sourceRoot,'api/metricBusinessSources.ts')]:{queryMetricBusinessObjects:async()=>({data:[],total:0})},
  })('api/metricSources.ts')
  assert.deepEqual((await api.loadMetricObjectSources('any-type','one')).properties.map(item=>item.id),['legacy','history-only'])
})

test('重开同一对象的第二个数据项保持原绑定，取消不返回替换后的来源',async()=>{
  globalThis.__declaredPointSources=['P1','P2'].map(id=>({id:`collector/${id}`,name:id,kind:'property',
    reference:{provider:'objects',sourceType:'property',configuration:{providerId:'collector',property:id}},
    metadata:{id,name:id,valueType:{type:'double'}},capabilities:['current']}))
  const {useMetricSourcePicker}=await loadMetricTestModule('../components/Metric/source-picker/useMetricSourcePicker.ts',{
    '../../../api/metricBusinessSources':'export const loadMetricObjectTypes=async()=>[{id:"collector",name:"采集器"}];export const queryMetricNavigationObjects=async()=>{throw new Error("object directory must not query when reopening a source")};export const queryMetricBusinessObjects=async()=>{throw new Error("member statistics must not query when reopening a source")};',
    '../../../../api/metricBusinessSources':'export const loadObjectSourceCapabilities=async()=>globalThis.__declaredPointSources;export const loadTypeSourceCapabilities=async()=>{throw new Error("instance discovery only")};',
    '../../../../api/metricSources':'export const describeMetricProvider=async()=>({schema:{},capabilities:[]});',
    '../../../api/metricSources':`export const loadMetricObjectSources=async()=>({properties:[],events:[]});
      export const loadMetricTypeSources=async()=>{throw new Error('must use original collector instance')};
      export const loadMetricBuiltins=async()=>[];export const loadMetricInheritedOutputs=async()=>[];
      export const queryMetricDevices=async()=>{throw new Error('must use original collector source')};
      export const queryMetricProducts=async()=>{throw new Error('must use original collector source')};
      export const loadMetricProductName=async id=>id; export const loadMetricSourceObjectName=async(type,id)=>id; export const loadMetricStatisticsCapabilities=async()=>[];`,
    './useMetricOutputSources':'export const useMetricOutputSources=()=>({loading:{value:false},error:{value:false},items:{value:[]}})',
  })
  const scope=effectScope(),state=scope.run(useMetricSourcePicker)
  const mapping={kind:'provider',thingType:'collector',thingId:'C1',id:'$',providerSource:{provider:'objects',sourceType:'property',
    configuration:{providerId:'collector',property:'P2',valuePath:'$'}}}
  const request={context:{ownerType:'space',ownerId:'S1',targetType:'space'},input:{id:'temperature',valueType:{type:'double'}},mapping}
  const flush=async()=>{await new Promise(resolve=>setImmediate(resolve));await nextTick()}
  try {
    const pending=state.pickSource(request)
    await flush();await flush()
    assert.equal(state.business.selected.value.capability.reference.configuration.property,'P2')
    assert.equal(state.canConfirm.value,true)
    state.confirm()
    assert.equal((await pending).mapping.providerSource.configuration.property,'P2')
    const cancelled=state.pickSource(request)
    await flush();state.cancel()
    assert.equal(await cancelled,undefined)
    assert.equal(mapping.providerSource.configuration.property,'P2')
  } finally {state.cancel();scope.stop();delete globalThis.__declaredPointSources}
})
