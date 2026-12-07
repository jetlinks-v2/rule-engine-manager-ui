import assert from 'node:assert/strict'
import test from 'node:test'
import {resolve} from 'node:path'
import {effectScope,ref} from 'vue'
import {createMetricLoader,flush,sourceRoot} from './helpers/metricRuntime.mjs'
const {typePanelApi}=createMetricLoader()('components/Metric/workspace/typePanelApi.ts')
const single={id:'one',ownerType:'device',ownerId:'A',targetType:'device',targetId:'A',scope:'single'}
const inherited={id:'all',ownerType:'metricConfig',ownerId:'all',targetType:'device',targetId:'*',scope:'type'}
const children={id:'children',ownerType:'product',ownerId:'P',targetType:'device',targetId:'P',scope:'children'}

test('全部卡片保留配置身份，范围配置不发送虚拟目标的读取或订阅',async()=>{
  const reads=[],streams=[],templates=[]
  const api=typePanelApi({latest:async(ids,target)=>{reads.push({ids,target});return ids.map(configId=>({configId,outputs:{value:{value:7}}}))},
    watchLatest:(...args)=>{streams.push(args);return()=>{}},setFeatured:()=>{},orderConfigs:()=>{},
    configTemplate:async(...args)=>{templates.push(args);return {name:'same'}}},async()=>[single,inherited,children],()=>({state:'loaded'}))
  assert.deepEqual(await api.byOwner('device',''),[single,inherited,children])
  assert.equal(api.watchResults,undefined);assert.equal(api.setFeatured,undefined);assert.equal(api.orderConfigs,undefined)
  const result=await api.latest(['all','children'])
  assert.equal(reads.length,0);assert.deepEqual(result.map(item=>item.outputs),[{},{}])
  api.watchLatest(['all','children'],undefined,1000,()=>{},()=>{})()
  assert.equal(streams.length,0)
  const target={targetType:'device',targetId:'A'}
  await api.latest(['one'],target);api.watchLatest(['one'],target,1000,()=>{},()=>{})()
  assert.deepEqual(reads,[{ids:['one'],target}]);assert.deepEqual(streams[0].slice(0,2),[['one'],target])
  await api.configTemplate('all',{targetType:'device',targetId:'*'})
  assert.deepEqual(templates,[['all']])
})

test('全部卡片复用可见结果通道，不再并行打开按对象HTTP持续流',()=>{
  const watch=()=>{}
  const api=typePanelApi({watchResults:watch,watchLatest:()=>{throw new Error('HTTP stream must not start')}},async()=>[],()=>undefined)
  assert.equal(api.watchResults,watch)
  assert.equal(api.watchLatest,undefined)
})

test('全部卡片的编辑归属、业务能力和批量上下文沿真实对象，目录只手动加载',async()=>{
  const queries=[]
  const load=createMetricLoader({
    [resolve(sourceRoot,'components/Metric/api.ts')]:{metricApi:{}},
    [resolve(sourceRoot,'components/Metric/configuration/api.ts')]:{configurationApi:{query:async query=>{queries.push(query);return {data:[{configuration:single}],total:1}},names:async()=>({data:[{id:'A',properties:{name:'设备A'}}]})}},
    [resolve(sourceRoot,'components/Metric/source-picker/useMetricSourceAdapter.ts')]:{useMetricSourceAdapter:()=>({pickSource:async()=>undefined})},
  })
  const scope=effectScope(),provider={ownerType:'device',canEdit:()=>true},providers=ref([provider,{ownerType:'product',canEdit:()=>false}]),activeProvider=ref(provider)
  const panel=scope.run(()=>load('components/Metric/workspace/useMetricTypePanel.ts').useMetricTypePanel(ref([{id:'device',name:'设备',expands:{metricConfigurationScopes:['type']}},{id:'space',name:'空间'}]),activeProvider,providers,ref(true),ref('session')))
  try{
    await flush();assert.equal(queries.length,0);assert.equal(panel.work.supportsType.value,true)
    await panel.api.byOwner('device','');await flush();assert.deepEqual(queries[0].types,['device'])
    assert.equal(panel.configurationContext(single).ownerId,'A');assert.equal(panel.configurationContext(single).label,'设备A')
    assert.equal(panel.configurationContext(inherited).scope,'type');assert.equal(panel.configurationContext(inherited).ownerId,'')
    assert.equal(panel.canEdit(children),false);assert.equal(panel.batchContext.value.scope,undefined);assert.equal(panel.batchContext.value.targetId,undefined)
    panel.work.refresh();await flush();assert.equal(queries.length,1)
    activeProvider.value={ownerType:'space',canEdit:()=>true};await flush()
    await panel.api.byOwner('space','')
    assert.deepEqual(queries.at(-1).types,['space'],'切换页签仅查询当前类型，不发送全部类型集合')
    assert.equal(queries.at(-1).cursor,undefined);assert.equal(panel.work.supportsType.value,false)
  }finally{scope.stop()}
})

test('卡片来源详情按需读取实际对象，单独调整沿原来源与固定模板',async()=>{
  const projections=[],source={...inherited,revision:3,applicationKey:'shared',state:'enabled',templateId:'communication',templateVersion:'1'}
  const cell={key:source.id,status:'inherited',current:[{configuration:source,manageable:false,settings:[]}],sources:[],restricted:false}
  const load=createMetricLoader({
    [resolve(sourceRoot,'components/Metric/api.ts')]:{metricApi:{byOwner:async()=>[source],resultTemplate:async()=>({name:'通信质量'}),configTemplate:async()=>({name:'通信质量'})}},
    [resolve(sourceRoot,'components/Metric/configuration/api.ts')]:{configurationApi:{objects:async query=>{projections.push(query);return{data:[{id:'A',cells:[cell]}]}}}},
  })
  const scope=effectScope(),detail=scope.run(()=>load('components/Metric/configuration/useMetricObjectConfiguration.ts').useMetricObjectConfiguration(ref('设备')))
  try{
    await flush();assert.equal(projections.length,0)
    await detail.inspect(source,{ownerType:'device',ownerId:'A',label:'设备A',editable:true})
    assert.equal(projections[0].objectId,'A');assert.deepEqual(projections[0].configurations,['all'])
    assert.equal(detail.work.detail.value.row.name,'设备A')
    await detail.work.adjust()
    assert.equal(detail.work.editor.value.context.ownerId,'A');assert.equal(detail.work.editor.value.configuration.scope,'single')
    assert.deepEqual(detail.work.editor.value.adjustment,{id:'all',revision:3})
    assert.equal(detail.work.editor.value.template.name,'通信质量')
    detail.close();assert.equal(detail.work.editor.value,undefined);assert.equal(detail.work.detail.value,undefined)
  }finally{scope.stop()}
})
