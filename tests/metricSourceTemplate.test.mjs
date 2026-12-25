import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, ref } from 'vue'
import { createMetricLoader, flush } from './helpers/metricRuntime.mjs'

const load = createMetricLoader({ './api': { metricApi: {} } })
const { metricSourceTemplate, semanticValueText } = load('components/Metric/valueSemantics.ts')
const { useMetricSourceTemplate } = load('components/Metric/useMetricSourceTemplate.ts')
const { useMetricSourceConfiguration } = load('components/Metric/useMetricSourceConfiguration.ts')
const { evidenceValue } = load('components/Metric/evidence.ts')
const { executionFormula } = load('components/Metric/template/formula/execution.ts')
const t = key => key
const template = () => ({ id:'generic', inputDefinitions:[{id:'at',valueType:{type:'long'}},{id:'count',valueType:{type:'long'}},
  {id:'state',valueType:{type:'enum',elements:[{value:1,text:'One'}]}},{id:'duration',valueType:{type:'double',unit:'s'}}],
  definitions:[{id:'age',inputs:[{id:'stamp',metricId:'at'}],expression:'stamp + 1'}],outputs:[],parameterDefinitions:[],parameters:{} })

test('真实来源的日期类型补齐旧long模板，普通数值和显式状态保留，展示投影不修改原声明', () => {
  const raw = template(), before = JSON.stringify(raw)
  const date = {valueType:{type:'date'}}
  const view = metricSourceTemplate(raw,{at:date,count:{valueType:{type:'long'}},state:date,duration:{valueType:{type:'double',unit:'s'}}})
  assert.equal(view.inputDefinitions[0].valueType.type,'date')
  assert.equal(view.inputDefinitions[1].valueType.type,'long')
  assert.equal(view.inputDefinitions[2].valueType.type,'enum')
  assert.equal(view.inputDefinitions[3].valueType.type,'double')
  assert.equal(JSON.stringify(raw),before)
  const at = new Date(2026,10,7,9,8,13).getTime()
  assert.equal(semanticValueText(at,{schema:view.inputDefinitions[0].valueType},t),'2026-11-07 09:08:13')
  assert.notEqual(semanticValueText(at,{schema:view.inputDefinitions[1].valueType},t),'2026-11-07 09:08:13')
})

test('来源语义同时用于依据明细，公式代入保留记录的原始毫秒，来源失败不猜类型', () => {
  const raw = template(), at = new Date(2026,10,7,9,8,13).getTime()
  const view = metricSourceTemplate(raw,{at:{valueType:{type:'date'}}})
  const leaf = {id:'stamp',kind:'input',path:'/value',type:'number',value:String(at),state:'available'}
  const value = {metricId:'age',value:1,evidence:{execution:{values:[leaf]}}}
  assert.equal(evidenceValue(leaf,'at',view,'en',t).text,'2026-11-07 09:08:13')
  assert.equal(executionFormula(view,view.definitions[0],value,[],t).text,`(${at} + 1)`)
  assert.equal(metricSourceTemplate(raw,{at:{valueType:{type:'date'},error:'denied'}}).inputDefinitions[0].valueType.type,'long')
  raw.inputDefinitions[0].valueType = {type:'date',format:'yyyy-MM-dd HH:mm'}
  assert.equal(evidenceValue(leaf,'at',metricSourceTemplate(raw,{at:{valueType:{type:'date'}}}),'zh',t).text,'2026-11-07 09:08')
})

test('详情来源元数据仅在打开时读取，实时结果/同身份配置刷新不重查，关闭隔离迟到响应', async () => {
  const scope = effectScope(), pending = []
  const raw = ref(template()), config = ref({id:'c',inputMappings:{at:{kind:'property',id:'timestamp',thingId:'one'}}})
  const context = ref({ownerType:'device',ownerId:'one',targetType:'device',targetId:'one'}), active = ref(false)
  const picker = ref(Object.assign(async()=>undefined,{describe:(...args)=>new Promise((resolve,reject)=>pending.push({args,resolve,reject}))}))
  const view = scope.run(()=>useMetricSourceTemplate(raw,config,context,active,picker))
  try {
    await flush(); assert.equal(pending.length,0)
    active.value=true; await flush(); assert.equal(pending.length,1)
    config.value=JSON.parse(JSON.stringify(config.value)); await flush()
    assert.equal(pending.length,1)
    pending[0].resolve({at:{valueType:{type:'date'}}}); await flush()
    assert.equal(view.value.inputDefinitions[0].valueType.type,'date')
    context.value={...context.value,ownerId:'two',targetId:'two'}; await flush()
    assert.equal(pending.length,2); assert.equal(view.value.inputDefinitions[0].valueType.type,'long')
    assert.equal(pending[1].args[0].targetId,'two')
    active.value=false; await flush()
    pending[1].resolve({at:{valueType:{type:'date'}}}); await flush()
    assert.equal(view.value.inputDefinitions[0].valueType.type,'long')
    active.value=true; await flush(); assert.equal(pending.length,3)
    pending[2].reject(new Error('unavailable')); await flush()
    assert.equal(view.value.inputDefinitions[0].valueType.type,'long')
  } finally {scope.stop()}
})


test('结果配置隐藏来源映射时，详情按目标补读完整配置；不把缺失映射误显示为未绑定', async () => {
  const scope = effectScope(), calls = []
  const reference = ref({ configId:'c', outputId:'value', targetType:'device', targetId:'one' })
  const raw = ref(template())
  const resultConfiguration = ref({ id:'c', inputMappings:{} })
  const full = input => ({ id:'c', inputMappings:Object.fromEntries(raw.value.inputDefinitions.map(item => [item.id, { kind:'property', thingId:input, id:item.id }])) })
  const view = scope.run(() => useMetricSourceConfiguration(reference, raw, resultConfiguration, {
    getConfig: async (id, target) => { calls.push([id, target]); return full(target.targetId) },
  }))
  try {
    await flush()
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0], ['c', { targetType:'device', targetId:'one' }])
    assert.equal(view.configuration.value.inputMappings.at.thingId, 'one')
    reference.value = { ...reference.value, targetId:'two' }
    await flush()
    assert.equal(calls.length, 2)
    assert.equal(view.configuration.value.inputMappings.at.thingId, 'two')
  } finally { scope.stop() }
})

test('完整配置读取失败时来源详情进入不可用状态，不回退为未绑定', async () => {
  const scope = effectScope(), raw = ref(template())
  const view = scope.run(() => useMetricSourceConfiguration(
    ref({ configId:'c', outputId:'value' }), raw, ref({ id:'c', inputMappings:{} }), { getConfig: async () => { throw new Error('denied') } },
  ))
  try {
    await flush()
    assert.equal(view.configuration.value, undefined)
    assert.equal(view.unavailable.value, true)
  } finally { scope.stop() }
})


test('改绑只按数据版本重读，丢弃迟到或版本不匹配的映射并支持重试', async () => {
  const scope = effectScope(), pending = []
  const raw = ref(template()), result = ref({ id:'c', dataVersion:'v1', inputMappings:{} })
  const reference = ref({configId:'c', outputId:'value', targetType:'device', targetId:'one'})
  const active = ref(true)
  const full = (version, source) => ({ id:'c', dataVersion:version, inputMappings:Object.fromEntries(raw.value.inputDefinitions.map(item=>[item.id,{kind:'property',id:source}])) })
  const view = scope.run(()=>useMetricSourceConfiguration(reference,raw,result,
    {getConfig:()=>new Promise((resolve,reject)=>pending.push({resolve,reject}))},active))
  try {
    pending[0].resolve(full('v1','old')); await flush()
    assert.equal(view.configuration.value.inputMappings.at.id,'old')
    result.value={...result.value,revision:2}; reference.value={...reference.value,outputId:'another'}; await flush()
    assert.equal(pending.length,1,'普通修订及切换同一模板的输出不重读映射')
    result.value={...result.value,dataVersion:'v2'}; await flush()
    assert.equal(view.configuration.value,undefined); assert.equal(view.loading.value,true)
    result.value={...result.value,dataVersion:'v3'}; await flush()
    pending[1].resolve(full('v2','late')); await flush()
    assert.equal(view.configuration.value,undefined); assert.equal(view.loading.value,true)
    pending[2].resolve(full('v2','cached')); await flush()
    assert.equal(view.unavailable.value,true)
    const retry = view.retry(); pending[3].reject(new Error('denied')); await retry
    assert.equal(view.unavailable.value,true); assert.equal(view.loading.value,false)
    const recover = view.retry(); pending[4].resolve(full('v3','new')); await recover
    assert.equal(view.configuration.value.inputMappings.at.id,'new'); assert.equal(view.unavailable.value,false)
    result.value={...result.value,dataVersion:'v4'}; await flush()
    active.value=false; await flush(); pending[5].resolve(full('v4','hidden')); await flush()
    assert.equal(view.configuration.value,undefined); assert.equal(view.loading.value,false)
  } finally { scope.stop() }
})

test('无输入时不补读；完整配置允许可选来源未绑定', async () => {
  const scope = effectScope(), raw = ref({...template(),inputDefinitions:[]}); let reads = 0
  const result = ref({ id:'c', inputMappings:{} })
  const view = scope.run(()=>useMetricSourceConfiguration(ref({configId:'c',outputId:'value'}),raw,result,
    {getConfig:async()=>{reads++; return {id:'c',inputMappings:{}}}}))
  try {
    await flush(); assert.equal(reads,0); assert.equal(view.unavailable.value,false)
    raw.value={...raw.value,inputDefinitions:[{id:'optional',presence:'optional'}]}; await flush()
    assert.equal(reads,1); assert.deepEqual(view.configuration.value.inputMappings,{}); assert.equal(view.unavailable.value,false)
  } finally { scope.stop() }
})
