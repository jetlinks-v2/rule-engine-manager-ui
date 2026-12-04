import assert from 'node:assert/strict'
import test from 'node:test'
import {effectScope,ref} from 'vue'
import {resolve} from 'node:path'
import {createMetricLoader,flush,sourceRoot} from './helpers/metricRuntime.mjs'

let query,calls=[]
const headers=ref({user:'one'})
const load=createMetricLoader({
  '@jetlinks-web-core/utils/request-context':{getRequestHeaders:()=>headers.value},
  [resolve(sourceRoot,'api/metricBusinessSources.ts')]:{queryMetricBusinessObjects:(...args)=>{calls.push(args);return query(...args)}},
})
const {useObjectMetricNavigator}=load('components/Metric/workspace/useObjectMetricNavigator.ts')

test('通用导航沿原对象分页和精确ID查询恢复选择，名称不作为身份',async()=>{
  calls=[];headers.value={user:'one'}
  query=async(type,keyword,page,terms)=>terms.length ? {data:[{id:'saved',name:'同名对象'}],total:1}
    : {data:[{id:page ? 'two' : 'one',name:'同名对象'}],total:40}
  const scope=effectScope(),events=[]
  const state=scope.run(()=>useObjectMetricNavigator(ref('machine'),ref('saved'),(value,origin)=>events.push({value,origin})))
  try{
    await flush()
    assert.deepEqual(events.at(-1),{value:{ownerId:'saved',label:'同名对象'},origin:'validation'})
    assert.equal(calls.some(args=>args[3][0]?.column==='id' && args[3][0]?.value==='saved'),true)
    assert.deepEqual(state.rows.value.map(row=>row.id),['saved','one'])
    await state.loadMore();await flush()
    assert.deepEqual(state.rows.value.map(row=>row.id),['saved','one','two'])
    state.select('two')
    assert.deepEqual(events.at(-1),{value:{ownerId:'two',label:'同名对象'},origin:'user'})
  }finally{scope.stop()}
})

test('旧身份和卸载后的精确查询不能恢复已失效的对象',async()=>{
  calls=[];headers.value={user:'one'}
  const pending=[]
  query=(type,keyword,page,terms,signal)=>terms.length ? new Promise(resolve=>pending.push({resolve,signal}))
    : Promise.resolve({data:[],total:0})
  const scope=effectScope(),events=[]
  scope.run(()=>useObjectMetricNavigator(ref('machine'),ref('old'),value=>events.push(value)))
  try{
    await flush()
    headers.value={user:'two'};await flush()
    assert.equal(pending[0].signal.aborted,true)
    pending[1].resolve({data:[],total:0});await flush()
    pending[0].resolve({data:[{id:'old',name:'旧身份对象'}],total:1});await flush()
    assert.equal(events.some(value=>value?.ownerId==='old'),false)
    headers.value={user:'three'};await flush();scope.stop()
    assert.equal(pending[2].signal.aborted,true)
    pending[2].resolve({data:[{id:'old',name:'卸载后返回'}],total:1});await flush()
    assert.equal(events.some(value=>value?.ownerId==='old'),false)
  }finally{scope.stop()}
})

test('确认失败可重试，类型或身份切换清除旧的重试对象',async()=>{
  calls=[];headers.value={user:'one'}
  let fail=true
  query=async(type,keyword,page,terms)=>{
    if(terms.length && fail)throw new Error('unavailable')
    return {data:terms.length ? [{id:terms[0].value,name:'对象'}] : [],total:terms.length ? 1 : 0}
  }
  const scope=effectScope(),type=ref('machine'),id=ref('saved'),events=[]
  const state=scope.run(()=>useObjectMetricNavigator(type,id,value=>{
    events.push(value);if(!value)id.value=undefined
  }))
  try{
    await flush();assert.equal(state.selectionError.value,true)
    fail=false;state.retry();await flush()
    assert.equal(events.at(-1)?.ownerId,'saved')
    id.value='missing';fail=true;await flush()
    assert.equal(state.selectionError.value,true)
    type.value='another';await flush()
    assert.equal(state.selectionError.value,false)
    const start=calls.length
    state.retry();await flush()
    assert.equal(calls.slice(start).some(args=>args[3].length),false,'切换类型后不重试旧对象ID')
  }finally{scope.stop()}
})
