import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, ref } from 'vue'
import { resolve } from 'node:path'
import { createMetricLoader, sourceRoot } from './helpers/metricRuntime.mjs'

const capability={id:'device-runtime/parserMetrics',name:'报文分帧观测',kind:'query',capabilities:['current'],
  reference:{provider:'objects',sourceType:'query',configuration:{providerId:'device-runtime',commandId:'parserMetrics'}},
  metadata:{id:'parserMetrics',description:'读取当前连接，不提供历史。',inputs:[],output:{type:'object',properties:[
    {id:'value',name:'运行快照',valueType:{type:'object',properties:[
      {id:'inputBytes',name:'输入字节数',description:'累计输入字节，不是设备消息数量。',valueType:{type:'long',unit:'B'},expands:{metric:{kind:'counter'},metricSource:{group:'收发与产出',category:'traffic'}}},
      {id:'availability',name:'读数可用性',valueType:{type:'object',properties:[
        {id:'inputBytes',name:'输入字节数',description:'本次是否读取成功，不表示设备健康。',valueType:{type:'boolean'},expands:{metricSource:{group:'读数可用性',category:'availability'}}},
      ]}},
      {id:'instanceId',name:'运行实例',description:'重连后变化，不跨实例求差。',valueType:{type:'string'},expands:{metricSource:{group:'采样与来源',category:'context'}}},
    ]}},
  ]}}}
const load=createMetricLoader({
  '@jetlinks-web/core':{request:{}},
  [resolve(sourceRoot,'api/metricSources.ts')]:{describeMetricProvider:async()=>{throw new Error('query discovery must use declared metadata')}},
  [resolve(sourceRoot,'api/metricBusinessSources.ts')]:{loadObjectSourceCapabilities:async()=>[capability]},
})
const {useBusinessSources}=load('components/Metric/source-picker/sources/useBusinessSources.ts')

test('运行观测按来源及语义分类，保留字段说明、类型和完整绑定',async()=>{
  const scope=effectScope()
  try {
    const state=scope.run(()=>useBusinessSources(ref({context:{targetType:'device'},input:{id:'bytes'}}),
      ref({type:'device',id:'D1',name:'设备'}),ref(true)))
    await state.load()
    assert.equal(state.failed.value,false)
    const bytes=state.methods.value.find(item=>item.valuePath==='value.inputBytes')
    const readable=state.methods.value.find(item=>item.valuePath==='value.availability.inputBytes')
    const instance=state.methods.value.find(item=>item.valuePath==='value.instanceId')
    assert.equal(bytes.group,'报文分帧观测 / 收发与产出')
    assert.equal(readable.group,'报文分帧观测 / 读数可用性')
    assert.equal(instance.group,'报文分帧观测 / 采样与来源')
    assert.equal(bytes.description,'累计输入字节，不是设备消息数量。')
    assert.equal(readable.description,'本次是否读取成功，不表示设备健康。')
    assert.equal(bytes.valueType.type,'long');assert.equal(bytes.unit,'B')
    assert.equal(readable.valueType.type,'boolean');assert.equal(instance.valueType.type,'string')
    assert.notEqual(bytes.key,readable.key)
    assert.deepEqual(bytes.capabilities,['current'])
    state.select(bytes)
    const selection=state.selection()
    assert.equal(selection.mapping.providerSource.configuration.providerId,'device-runtime')
    assert.equal(selection.mapping.providerSource.configuration.commandId,'parserMetrics')
    assert.equal(selection.mapping.providerSource.configuration.valuePath,'value.inputBytes')
  } finally {scope.stop()}
})
