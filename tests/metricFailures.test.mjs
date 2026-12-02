import assert from 'node:assert/strict'
import test from 'node:test'
import {resolve} from 'node:path'
import {effectScope,ref} from 'vue'
import {createMetricLoader,flush,sourceRoot} from './helpers/metricRuntime.mjs'

test('失败批次按游标续读，重试不丢已加载数据，关闭后拒绝迟到响应',async()=>{
  const calls=[]
  let next
  const {useMetricFailures}=createMetricLoader({[resolve(sourceRoot,'components/Metric/overview/api.ts')]:{
    queryFailures:(selection,cursor,signal)=>new Promise((resolve,reject)=>{calls.push({selection,cursor,signal});next={resolve,reject}}),
  }})('components/Metric/overview/useMetricFailures.ts')
  const selection=ref({scope:{types:['device'],from:0,to:60000,phase:'evaluation'},ruleId:'inherited'})
  const scope=effectScope()
  const query=scope.run(()=>useMetricFailures(selection,ref([]),ref('alice')))
  const row={id:'one',time:0,objectType:'device',objectId:'visible',ruleId:'inherited',failed:'9007199254740993'}
  next.resolve({from:0,to:60000,complete:true,rows:[row],labels:{},nextCursor:{time:0,id:'one'}})
  await flush()
  assert.equal(query.data.value.rows[0].failed,'9007199254740993')
  let operation=query.load(true)
  assert.deepEqual(calls.at(-1).cursor,{time:0,id:'one'})
  next.reject(new Error('temporarily unavailable'));await operation
  assert.equal(query.data.value.rows.length,1)
  assert.equal(query.error.value,'temporarily unavailable')
  operation=query.load(true)
  next.resolve({from:0,to:60000,complete:true,rows:[row,{...row,id:'two'}],labels:{}});await operation
  assert.deepEqual(query.data.value.rows.map(row=>row.id),['one','two'])
  operation=query.load()
  const signal=calls.at(-1).signal
  selection.value=undefined;await flush()
  assert.equal(signal.aborted,true)
  next.resolve({rows:[row],labels:{},complete:true});await operation
  assert.equal(query.data.value,undefined)
  assert.equal(query.loading.value,false)
  scope.stop()
})

test('切换账号清理旧失败身份及对象名称',async()=>{
  let resolvePage
  const {useMetricFailures}=createMetricLoader({[resolve(sourceRoot,'components/Metric/overview/api.ts')]:{
    queryFailures:()=>new Promise(resolve=>{resolvePage=resolve}),
  }})('components/Metric/overview/useMetricFailures.ts')
  const account=ref('alice'),scope=effectScope(),selection=ref({scope:{types:['device'],from:0,to:60000,phase:'evaluation'}})
  const query=scope.run(()=>useMetricFailures(selection,ref([]),account))
  resolvePage({rows:[{id:'old'}],labels:{},complete:true});await flush()
  account.value='bob';await flush()
  assert.equal(query.data.value,undefined)
  resolvePage({rows:[],labels:{},complete:true});await flush()
  assert.equal(query.data.value.rows.length,0)
  scope.stop()
})
