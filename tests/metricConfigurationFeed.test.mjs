import assert from 'node:assert/strict'
import test from 'node:test'
import {resolve} from 'node:path'
import {effectScope,ref} from 'vue'
import {until} from '@vueuse/core'
import {createMetricLoader,flush,sourceRoot} from './helpers/metricRuntime.mjs'
const visibility=ref('visible')
const load=createMetricLoader({'@vueuse/core':{useDocumentVisibility:()=>visibility,until},[resolve(sourceRoot,'components/Metric/configuration/api.ts')]:{configurationApi:{}}})
const {useMetricConfigurationFeed}=load('components/Metric/workspace/useMetricConfigurationFeed.ts')
const item=id=>({configuration:{id}})
const first=Array.from({length:20},(_,i)=>item(String(i)))
function setup(query){
  visibility.value='visible'
  const scope=effectScope(),selection=ref({type:'device',keyword:''})
  const feed=scope.run(()=>useMetricConfigurationFeed(selection,ref('user/project'),{query}))
  return {feed,selection,close:()=>scope.stop()}
}
test('指标目录按需追加并去重，刷新保持已加载范围，读取追加结果不重复请求',async()=>{
  const calls=[],view=setup(async query=>{calls.push(query);return query.cursor ? {data:[item('19'),item('20')],total:21} : {data:first,nextCursor:'19',total:21}})
  try{
    assert.equal(calls.length,0)
    assert.equal((await view.feed.read()).data.length,20);assert.equal(calls.length,1)
    assert.equal(view.feed.hasMore.value,true)
    assert.equal(await view.feed.append(),true)
    assert.equal((await view.feed.read()).data.length,21);assert.equal(calls.length,2)
    assert.deepEqual(calls.map(query=>query.cursor),[undefined,'19'])
    assert.equal(view.feed.hasMore.value,false)
    assert.equal((await view.feed.read()).data.length,21)
    assert.equal(calls.length,4,'刷新重新核验已加载两批，不遍历未加载范围')
    assert.ok(calls.every(query=>query.limit===20 && query.types.length===1 && query.types[0]==='device'))
  }finally{view.close()}
})
test('追加失败保留卡片，重试同一游标且不推进加载状态',async()=>{
  let fail=true
  const cursors=[],view=setup(async query=>{
    cursors.push(query.cursor)
    if(!query.cursor)return{data:first,nextCursor:'19',total:21}
    if(fail)throw new Error('temporary')
    return {data:[item('20')],total:21}
  })
  try{
    await view.feed.read();assert.equal(await view.feed.append(),false)
    assert.equal(view.feed.items.value.length,20);assert.equal(view.feed.hasMore.value,true)
    assert.equal(view.feed.error.value.message,'temporary')
    fail=false;assert.equal(await view.feed.append(),true)
    assert.equal((await view.feed.read()).data.length,21);assert.deepEqual(cursors,[undefined,'19','19'])
  }finally{view.close()}
})
test('搜索或类型切换取消旧请求，迟到数据不能混入当前类型',async()=>{
  let finish,oldSignal
  const calls=[],view=setup(async(query,signal)=>{
    calls.push(query)
    if(!query.keyword && query.types[0]==='device'){oldSignal=signal;return new Promise(resolve=>{finish=resolve})}
    return {data:[item(query.types[0]+'-'+query.keyword)],total:1}
  })
  try{
    const old=view.feed.read();await flush()
    view.selection.value={type:'space',keyword:'test'};await flush()
    assert.equal(oldSignal.aborted,true)
    finish({data:[item('old')],total:1});await old
    assert.deepEqual((await view.feed.read()).data.map(item=>item.configuration.id),['space-test'])
    assert.deepEqual(calls.at(-1).types,['space'])
  }finally{view.close()}
})

test('页面恢复时等待公共流加载完成，不清空已恢复的卡片或重复发起首批查询',async()=>{
  const waiting=[]
  const view=setup(()=>new Promise(resolve=>waiting.push(resolve)))
  try{
    const initial=view.feed.read();await flush()
    visibility.value='hidden';await initial
    visibility.value='visible';await flush()
    const resumed=view.feed.read();let settled=false
    void resumed.then(()=>{settled=true})
    await flush();assert.equal(settled,false);assert.equal(waiting.length,2)
    waiting[1]({data:first,total:20})
    assert.equal((await resumed).data.length,20)
    waiting[0]({data:[item('stale')],total:1});await flush()
    assert.equal(view.feed.items.value.some(item=>item.configuration.id==='stale'),false)
  }finally{view.close()}
})
