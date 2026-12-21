import assert from 'node:assert/strict'
import test from 'node:test'
import { createMetricLoader } from './helpers/metricRuntime.mjs'

const { metricSourceMatchesInput: selectable, metricSourceMatchesType: typeMatches, metricSourceSchema: schema } = createMetricLoader()('components/Metric/sourceSchema.ts')

test('字段路径按对象层级展开，保留点斜杠及叶子单位，不展开数组',()=>{
  const {metricSourceFields}=createMetricLoader()('components/Metric/sourceSchema.ts')
  const fields=metricSourceFields({type:'object',unit:'parent',properties:[{id:'motor.rpm',name:'电机',valueType:{type:'object',properties:[{id:'a/b',name:'转速',valueType:{type:'double',unit:'rpm'}}]}},{id:'samples',valueType:{type:'array',elementType:{type:'double'}}}]})
  const leaf=fields.find(field=>field.label === '电机 / 转速')
  assert.deepEqual(leaf.path,['motor.rpm','a/b']);assert.equal(leaf.unit,'rpm')
  assert.equal(fields.length,4)
  assert.equal(selectable({id:'rpm',valueType:{type:'double'}},leaf),true)
})

test('通用JSON Schema映射器的x扩展保留到原字段和单位',()=>{
  const converted=schema({type:'object',properties:{reading:{type:'number','x-unit':'Pa','x-semanticId':'urn:example:pressure'}}})
  assert.equal(converted.properties[0].expands.semanticId,'urn:example:pressure')
  assert.equal(converted.properties[0].valueType.unit,'Pa')
})

test('约束单位时使用宿主字典，未知单位不代替要求的单位',()=>{
  const units={celsiusDegrees:'°C',percent:'%'}
  const matches=(left,right)=>(units[left]||left).normalize('NFKC')===(units[right]||right).normalize('NFKC')
  const input={id:'v',valueType:{type:'double'},unit:'°C'}
  assert.equal(selectable(input,{valueType:{type:'double',unit:'celsiusDegrees'},unit:'℃'}),true)
  assert.equal(selectable(input,{valueType:{type:'double',unit:'Pa'}}),false)
  assert.equal(selectable(input,{valueType:{type:'double'}}),false)
  assert.equal(selectable({...input,unit:'celsiusDegrees'},{valueType:{type:'double',unit:'celsiusDegrees'},unit:'℃'},matches),true)
  assert.equal(selectable({...input,unit:undefined},{valueType:{type:'double',unit:'Pa'}}),true)
  assert.equal(selectable({id:'cpu',valueType:{type:'double',unit:'%'},unit:'%'},{valueType:{type:'double',unit:'percent'},unit:'percent'},matches),true)
  assert.equal(typeMatches({type:'object',properties:[{id:'v',valueType:{type:'double',unit:'%'}}]},
    {type:'object',properties:[{id:'v',valueType:{type:'long',unit:'percent'}}]},matches),true)
})

test('JSON Schema投影保留根及嵌套扩展、枚举编码、单位和数组结构',()=>{
  const original={type:'object',expands:{semanticTypes:['result']},properties:{
    state:{type:'integer',enum:[0,1],unit:'count',expands:{semanticId:'state'}},
    samples:{type:'array',expands:{custom:1},items:{type:'string',format:'date-time'}}}}
  const converted=schema(original)
  assert.deepEqual(converted.expands,original.expands)
  const state=converted.properties.find(item=>item.id==='state')
  assert.equal(state.valueType.type,'enum')
  assert.equal(state.valueType.valueType.type,'long')
  assert.equal(state.valueType.unit,'count')
  assert.deepEqual(state.expands,{semanticId:'state'})
  const samples=converted.properties.find(item=>item.id==='samples').valueType
  assert.deepEqual(samples.expands,{custom:1})
  assert.equal(samples.elementType.type,'date')
})

test('按最终字段校验类型与显式语义',()=>{
  assert.equal(selectable({id:'v'},{valueType:{type:'double'}}),true)
  assert.equal(selectable({id:'v',valueType:{},semantics:{}},{valueType:{type:'double'}}),true)
  for (const type of ['byte','short','integer','long','float','double','decimal']) assert.equal(selectable({id:'v',valueType:{type:'double'}},{valueType:{type}}),true)
  assert.equal(selectable({id:'v',valueType:{type:'double'}},{valueType:{type:'string'}}),false)
  assert.equal(selectable({id:'v',valueType:{type:'boolean'}},{valueType:{type:'long'}}),false)
  assert.equal(selectable({id:'v',semantics:{semanticId:'temperature'}},{expands:{semanticId:'temperature'}}),true)
  assert.equal(selectable({id:'v',valueType:{type:'double'},semantics:{semanticId:'temperature'}},{valueType:{type:'double'},expands:{semanticId:'pressure'}}),false)
  assert.equal(selectable({id:'v',valueType:{type:'double'},semantics:{semanticId:'temperature'}},{valueType:{type:'string'},expands:{semanticId:'temperature'}}),false)
})

test('投影保留字段自己的值性质，父记录不填补缺失约束',()=>{
  const {metricSourceFields}=createMetricLoader()('components/Metric/sourceSchema.ts')
  const root={type:'object',expands:{valueKind:'observed'},properties:[
    {id:'now',valueType:{type:'double'},expands:{valueKind:'observed',semanticTypes:['custom','result']}},
    {id:'later',valueType:{type:'double'},expands:{valueKind:'forecast',semanticTypes:['result']}},
    {id:'unknown',valueType:{type:'double'}}]}
  const input={id:'temperature',semantics:{valueKind:'observed',semanticTypes:['result']}}
  assert.deepEqual(metricSourceFields(root).map(field=>selectable(input,field)),[false,true,false,false])
})

test('对象匹配必要字段，数组匹配元素，枚举保留值与类型',()=>{
  const object = type=>({type:'object',properties:[{id:'reading',valueType:{type}}]})
  assert.equal(typeMatches(object('double'),{type:'object',properties:[...object('long').properties,{id:'label',valueType:{type:'string'}}]}),true)
  assert.equal(typeMatches(object('double'),{type:'object',properties:[]}),false)
  assert.equal(typeMatches(object('double'),object('boolean')),false)
  assert.equal(typeMatches({type:'array',elementType:object('double')},{type:'array',elementType:object('long')}),true)
  assert.equal(typeMatches({type:'array',elementType:{type:'double'}},{type:'array',elementType:{type:'string'}}),false)
  assert.equal(typeMatches({type:'array',elementType:{type:'double'}},{type:'array'}),false)
  const enumeration = values=>({type:'enum',elements:values.map(value=>({value}))})
  assert.equal(typeMatches(enumeration([0,1]),enumeration([1])),true)
  assert.equal(typeMatches(enumeration([0,1]),enumeration(['1'])),false)
  assert.equal(typeMatches(enumeration([0,1]),enumeration([2])),false)
  assert.equal(typeMatches({type:'double'},enumeration([0,1])),true)
  assert.equal(typeMatches({type:'double'},enumeration(['0','1'])),false)
  const platform = {...enumeration(['0','1']),valueType:{type:'int'}}
  assert.equal(typeMatches(enumeration([0,1]),platform),true)
  assert.equal(typeMatches({type:'double'},platform),true)
  assert.equal(typeMatches({type:'string'},platform),false)
  assert.equal(typeMatches(enumeration([0,1]),{...platform,valueType:{type:'string'}}),false)
  assert.equal(typeMatches(enumeration([0,1]),{...enumeration(['0','2']),valueType:{type:'int'}}),false)
})
