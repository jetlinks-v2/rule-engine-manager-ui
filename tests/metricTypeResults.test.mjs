import assert from 'node:assert/strict'
import test from 'node:test'
import {defineComponent,effectScope,h,ref} from 'vue'
import {resolve} from 'node:path'
import {createMetricLoader,createMetricRenderer,flush,sourceRoot} from './helpers/metricRuntime.mjs'

const load=createMetricLoader({
  '@vueuse/core':{useDocumentVisibility:()=>ref('visible')},
  [resolve(sourceRoot,'components/Metric/api.ts')]:{metricApi:{}},
  [resolve(sourceRoot,'components/Metric/extensions/registry.ts')]:{collectMetricResources:()=>({dimensions:[]})},
})
const {loadTypeResults}=load('components/Metric/workspace/typeResultApi.ts')
const {useMetricResultCards,metricCardHistoryKey,metricCardRelatedResults}=load('components/Metric/useMetricResultCards.ts')
const template={id:'t',name:'通信质量',definitions:[],inputDefinitions:[],parameterDefinitions:[],outputs:[{metricId:'quality',label:'质量'}]}
const entry=(targetId,configId='shared',targetType='asset')=>({configId,name:'通信质量',targetType,targetId,template,outputs:['quality']})
const source=targetId=>({id:targetId,name:`对象${targetId}`,reference:{configId:'shared',outputId:'quality',targetType:'asset',targetId}})

test('产品直接配置的指标按模板输出展示，最后一批不显示加载更多',async()=>{
  const productTemplate={...template,outputs:[{metricId:'quality',label:'质量'},{metricId:'facts',label:'事实'}]}
  const page=await loadTypeResults('product','',undefined,new AbortController().signal,{
    queryObjects:async()=>({data:[{id:'product-1',name:'产品一'}],total:1}),
    command:async()=>[{items:[{configId:'product-config',name:'通信质量',targetType:'product',targetId:'product-1',template:productTemplate,outputs:['quality']}]}],
  })
  assert.deepEqual(page.items.map(item=>item.reference.outputId),['quality'])
  assert.equal(page.items[0].reference.targetId,'product-1')
  assert.equal(page.hasMore,false)
})

test('目录未返回模板时仍保留已声明的产品输出，交给结果查询复核',async()=>{
  const page=await loadTypeResults('product','',undefined,new AbortController().signal,{
    queryObjects:async()=>({data:[{id:'product-1'}],total:1}),
    command:async()=>[{items:[{configId:'product-config',name:'通信质量',targetType:'product',targetId:'product-1',outputs:['quality']}]}],
  })
  assert.deepEqual(page.items.map(item=>item.reference.outputId),['quality'])
})
test('目录缺少输出数组时按模板可见输出恢复产品指标',async()=>{
  const page=await loadTypeResults('product','',undefined,new AbortController().signal,{
    queryObjects:async()=>({data:[{id:'product-1'}],total:1}),
    command:async()=>[{items:[{configId:'product-config',name:'通信质量',targetType:'product',targetId:'product-1',template}]}],
  })
  assert.deepEqual(page.items.map(item=>item.reference.outputId),['quality'])
  assert.equal(page.hasMore,false)
})
test('全部按当前本体类型分页发现实际结果，继承来源不参与前端分支',async()=>{
  const calls=[],signal=new AbortController().signal
  const api={queryObjects:async(type,query,actualSignal)=>{calls.push({type,query});assert.equal(actualSignal,signal);return {data:query.terms.length ? [] : [{id:'A',name:'对象A'},{id:'B',name:'对象B'}]}},
    command:async(object,provider,command,input,query,actualSignal)=>{calls.push({object,provider,command,input});assert.equal(actualSignal,signal);return [{items:[entry(object.id,object.id==='A' ? 'range-from-zone' : 'range-from-folder')]}]}}
  const first=await loadTypeResults('asset','',undefined,signal,api)
  const second=await loadTypeResults('asset','',first.cursor,signal,api)
  assert.deepEqual([first.items[0].reference.targetId,second.items[0].reference.targetId],['A','B'])
  assert.equal(first.items[0].reference.configId,'range-from-zone');assert.equal(second.items[0].reference.configId,'range-from-folder')
  assert.equal(calls.filter(call=>call.query).length,1,'最后一批对象不足8个时不再重复查询')
  const end=await loadTypeResults('asset','',second.cursor,signal,api)
  assert.equal(end.hasMore,false)
  assert.equal(calls.at(-1).object.id,'B','末尾游标保留最后一个对象的结果查询')
  assert.equal(calls[0].type,'asset');assert.equal(calls[0].query.pageSize,8)
})

test('对象目录游标与实际目标完整保留，过滤虚拟目标和其他类型',async()=>{
  const seen=[],signal=new AbortController().signal
  const api={queryObjects:async()=>({data:[{id:'A'}]}),command:async(object,_provider,_command,input)=>{seen.push(input.cursor);return input.cursor ? [{items:[entry('A','second')]}] : [{items:[entry('*'),entry('B','space','space'),entry('A')],nextCursor:'p:next'}]}}
  const first=await loadTypeResults('asset','',undefined,signal,api)
  assert.deepEqual(first.items.map(item=>item.reference.targetId),['A'])
  const second=await loadTypeResults('asset','',first.cursor,signal,api)
  assert.deepEqual(seen,[undefined,'p:next']);assert.equal(second.items[0].reference.configId,'second')
})

test('少于一批对象且全部没有指标时不保留加载更多游标',async()=>{
  let queries=0,commands=0
  const result=await loadTypeResults('product','',undefined,new AbortController().signal,{
    queryObjects:async()=>{queries++;return {data:[{id:'1'},{id:'2'},{id:'3'}],total:3}},
    command:async()=>{commands++;return [{items:[]}]},
  })
  assert.equal(queries,1)
  assert.equal(commands,3)
  assert.equal(result.items.length,0)
  assert.equal(result.hasMore,false)
})
test('空批次保留游标，继续加载到目录耗尽才显示最终空态',async()=>{
  let objects=0,commands=0
  const api={queryObjects:async(_type,query)=>{objects++;return {data:query.terms.length ? [] : Array.from({length:8},(_,i)=>({id:String(i)}))}},command:async()=>{commands++;return [{items:[entry('A')]}]}}
  const result=await loadTypeResults('asset','未匹配',undefined,new AbortController().signal,api)
  assert.equal(objects,1);assert.equal(commands,8);assert.equal(result.items.length,0);assert.equal(result.hasMore,true)
  assert.equal(result.cursor.after,'7')
  const last=await loadTypeResults('asset','未匹配',result.cursor,new AbortController().signal,api)
  assert.equal(objects,2);assert.equal(commands,8);assert.equal(last.items.length,0);assert.equal(last.hasMore,false)
})

test('空批次按需继续加载并返回后续指标',async()=>{
  let objects=0,commands=0
  const api={queryObjects:async(_type,query)=>{
    objects++
    if(!query.terms.length)return {data:Array.from({length:8},(_,i)=>({id:String(i)}))}
    if(objects===2)return {data:[{id:'8'}]}
    return {data:[]}
  },command:async(object)=>{commands++;return [{items:object.id==='8' ? [entry('8')] : []}]}}
  const first=await loadTypeResults('asset','',undefined,new AbortController().signal,api)
  assert.equal(first.hasMore,true);assert.equal(commands,8)
  const result=await loadTypeResults('asset','',first.cursor,new AbortController().signal,api)
  assert.deepEqual(result.items.map(item=>item.reference.targetId),['8'])
  assert.equal(objects,2);assert.equal(commands,9);assert.equal(result.hasMore,false)
})

test('同一对象多页无匹配也在八次请求后暂停，续查不跳页',async()=>{
  const cursors=[],signal=new AbortController().signal
  const api={queryObjects:async()=>({data:[{id:'A'}],total:1}),command:async(object,_provider,_command,input)=>{
    cursors.push(input.cursor)
    return [input.cursor==='8' ? {items:[entry(object.id)]} : {items:[],nextCursor:String(cursors.length)}]
  }}
  const first=await loadTypeResults('asset','',undefined,signal,api)
  assert.equal(first.hasMore,true);assert.equal(first.items.length,0);assert.equal(cursors.length,8)
  const next=await loadTypeResults('asset','',first.cursor,signal,api)
  assert.deepEqual(cursors,[undefined,'1','2','3','4','5','6','7','8'])
  assert.equal(next.hasMore,false);assert.equal(next.items[0].reference.targetId,'A')
})

test('命令错误与停滞游标不能变成无指标，取消不再读取后续对象',async()=>{
  const controller=new AbortController(),api={queryObjects:async()=>({data:[{id:'A'},{id:'B'}]}),command:async()=>{throw Error('denied')}}
  await assert.rejects(loadTypeResults('asset','',undefined,controller.signal,api),/denied/)
  await assert.rejects(loadTypeResults('asset','',{objects:[{id:'A'}],outputCursor:'same'},controller.signal,{...api,command:async()=>[{items:[],nextCursor:'same'}]}),/advance/)
  let calls=0
  await loadTypeResults('asset','',undefined,controller.signal,{...api,command:async()=>{calls++;controller.abort();return [{items:[]}]}})
  assert.equal(calls,1)
})

function mount(sources,api){let state;const {renderer,root}=createMetricRenderer();const app=renderer.createApp(defineComponent({setup(){state=useMetricResultCards(sources,ref('zh'),api);return()=>h('div')}}));app.mount(root);return {state,close:()=>app.unmount()}}
const config={id:'shared',state:'enabled',dataVersion:'v1',enabledAt:10}
const value=(targetId,reading)=>({metricId:'quality',value:reading,evaluationTime:100,thingType:'asset',thingId:targetId,dataVersion:'v1',tags:{enabledAt:10,configId:'shared'}})
test('同一真实配置在多个对象上结果与撤权独立，仅调用结果投影',async()=>{
  const reads=[],sources=ref([source('A'),source('B')])
  const fixture=mount(sources,{watchResults:()=>()=>{},getConfig:()=>{throw Error('management forbidden')},configTemplate:()=>{throw Error('management forbidden')},
    getResultConfig:async(id,target)=>{reads.push([id,target]);return config},resultTemplate:async()=>template})
  try{
    await flush();assert.equal(reads.length,2)
    const idA=metricCardHistoryKey(source('A')),idB=metricCardHistoryKey(source('B'))
    fixture.state.receiveResult(idA,{kind:'latest',latest:{configId:'shared',outputs:{quality:value('A',1)}}})
    fixture.state.receiveResult(idB,{kind:'latest',latest:{configId:'shared',outputs:{quality:value('B',9)}}})
    assert.deepEqual(fixture.state.cards.value.map(card=>card.value.value),[1,9])
    fixture.state.receiveResult(idA,{kind:'latest',latest:{configId:'shared',outputs:{quality:value('B',88)}}})
    assert.equal(fixture.state.cards.value[0].value.value,1,'拒绝串入另一实际对象的值')
    sources.value=[...sources.value,source('C')];await flush()
    assert.equal(reads.length,3,'追加只读取新增目标，不重读既有卡片')
    fixture.state.receiveResult(idA,{kind:'inaccessible'})
    assert.equal(fixture.state.cards.value[0].value,undefined);assert.equal(fixture.state.cards.value[0].config,undefined);assert.equal(fixture.state.cards.value[0].source,undefined)
    assert.equal(fixture.state.cards.value[1].value.value,9)
  }finally{fixture.close()}
})

test('健康结果伴随事实沿真实对象隔离，展示数据不成为独立卡片',async()=>{
  const healthTemplate={...template,options:{presentation:{settings:{resultFactsOutput:'facts'}}},outputs:[...template.outputs,{metricId:'facts',latestOnly:true}]}
  const page=await loadTypeResults('asset','',undefined,new AbortController().signal,{
    queryObjects:async()=>({data:[{id:'A',name:'对象A'}]}),
    command:async()=>[{items:[{...entry('A'),template:healthTemplate,outputs:['quality','facts']}]}],
  })
  assert.deepEqual(page.items.map(item=>item.reference.outputId),['quality'])
  const fixture=mount(ref([source('A'),source('B')]),{watchResults:()=>()=>{},getResultConfig:async()=>config,resultTemplate:async()=>healthTemplate})
  const facts=(target,number)=>({...value(target,number),metricId:'facts'})
  try{
    await flush()
    const id=metricCardHistoryKey(source('A')),accepted=facts('A',1)
    fixture.state.receiveResult(id,{kind:'latest',latest:{configId:'shared',outputs:{quality:value('A',1),facts:accepted}}})
    assert.deepEqual(fixture.state.cards.value[0].resultFacts,accepted)
    assert.equal(fixture.state.cards.value[1].resultFacts,undefined)
    fixture.state.receiveResult(id,{kind:'latest',latest:{configId:'shared',outputs:{facts:facts('B',9)}}})
    assert.deepEqual(fixture.state.cards.value[0].resultFacts,accepted,'another target cannot replace the display evidence')
    fixture.state.receiveResult(id,{kind:'inaccessible'})
    assert.equal(fixture.state.cards.value[0].resultFacts,undefined,'revocation clears the companion along with the reading')
  }finally{fixture.close()}
})

test('结果刷新保留已加载批次和卡片，切换类型取消旧刷新并清空旧对象',async()=>{
  const {useMetricTypeResults}=load('components/Metric/workspace/useMetricTypeResults.ts')
  const scope=effectScope(),type=ref('asset'),calls=[];let finish,slow=false
  const feed=scope.run(()=>useMetricTypeResults(type,ref(''),ref('identity'),async(type,_keyword,cursor,signal)=>{
    calls.push([type,cursor,signal])
    if(slow && type==='asset' && !cursor)return new Promise(resolve=>{finish=resolve})
    return {items:[source(type+(cursor ? 'B' : 'A'))],cursor:{after:'next'},hasMore:!cursor}
  }))
  try{
    await flush();await feed.loadMore();await flush()
    assert.equal(feed.items.value.length,2)
    const before=feed.items.value
    slow=true;const refresh=feed.refresh();await flush()
    assert.strictEqual(feed.items.value,before,'刷新时保留布局与滚动内容')
    slow=false;finish({items:[source('assetA')],cursor:{after:'next'},hasMore:true});await refresh;await flush()
    assert.equal(feed.items.value.length,2);assert.equal(calls.length,4,'仅复查已加载两批')
    slow=true;const stale=feed.refresh();await flush();const oldFinish=finish,oldSignal=calls.at(-1)[2]
    type.value='space';await flush()
    assert.equal(oldSignal.aborted,true)
    oldFinish({items:[source('stale')],hasMore:false});await stale;await flush()
    assert.deepEqual(feed.items.value.map(item=>item.id),['spaceA'])
  }finally{scope.stop()}
})


test('整类与单对象卡片都展示同轮持续超限；不同轮次、目标、版本和撤权的输出不混入', async()=>{
  const {metricCardReading}=load('components/Metric/resultSummary.ts')
  const condition={metricId:'condition',label:'当前工况',valueType:'enum',options:{cardReading:{levelOutput:'risk',levelIndicator:false}}}
  const risk={metricId:'risk',label:'持续超限状态',valueType:'enum'}
  const spec={...template,outputs:[condition,risk],definitions:[{id:'risk',resultType:{type:'enum',elements:[{value:1,text:'持续超限'}]}}]}
  const sourceOf=(target,outputId)=>({...source(target),id:`${target}:${outputId}`,reference:{...source(target).reference,outputId}})
  const group=[sourceOf('A','condition'),sourceOf('A','risk')], other=sourceOf('B','risk')
  const fixture=mount(ref([...group,other]),{watchResults:()=>()=>{},getResultConfig:async()=>config,resultTemplate:async()=>spec})
  const main={...value('A',2),metricId:'condition',quality:{valid:true}}, sustained={...main,metricId:'risk',value:1}
  const detail=outputs=>metricCardReading(condition,main,undefined,spec,outputs,'zh').detail
  const batch=outputs=>fixture.state.receiveResult(metricCardHistoryKey(group[0]),{kind:'latest',latest:{configId:'shared',outputs}})
  try{
    await flush()
    batch({condition:main,risk:{...sustained,evaluationTime:99}})
    const visible=()=>metricCardRelatedResults(fixture.state.cards.value)
    assert.equal(detail(visible()),undefined)
    batch({risk:{...sustained,thingId:'B'}})
    batch({risk:{...sustained,dataVersion:'old'}})
    assert.equal(detail(visible()),undefined)
    batch({risk:sustained})
    assert.equal(detail({condition:main,risk:sustained}),'持续超限','单对象使用本次读数的关联输出')
    assert.equal(detail(visible()),'持续超限','整类使用同配置、实际目标的授权输出')
    const cards=fixture.state.cards.value
    assert.equal(detail(metricCardRelatedResults([cards[0],{...cards[1],unavailable:true}])),undefined)
    fixture.state.receiveResult(metricCardHistoryKey(group[0]),{kind:'inaccessible'})
    assert.equal(detail(visible()),undefined)
  }finally{fixture.close()}
})
