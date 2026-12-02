import assert from 'node:assert/strict'
import test from 'node:test'
import {resolve} from 'node:path'
import {effectScope,reactive,ref} from 'vue'
import {createMetricLoader,flush,sourceRoot} from './helpers/metricRuntime.mjs'

const pending=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject}}
const runtimeResult=(success='0')=>({readTime:1,from:0,to:60000,resolution:60000,phase:'evaluation',complete:true,rows:[{success,failed:'0',cancelled:'0',waiting:'0',measured:success,p95Nanos:null}]})
let runtime=async()=>runtimeResult(),current=async()=>({readTime:1,complete:true,summaryComplete:true,summary:[],rows:[]}),records=async()=>({readTime:1,complete:true,total:'0',groups:[]})
let objects=async()=>[],templates=async()=>[],configurations=async()=>({data:[]})
const load=createMetricLoader({[resolve(sourceRoot,'components/Metric/overview/api.ts')]:{
  RUNTIME_RESOLUTION:60000,RUNTIME_WINDOWS:{'1h':3600000,'24h':86400000,'7d':604800000,'31d':2678400000},
  queryRuntime:(...args)=>runtime(...args),queryCurrent:(...args)=>current(...args),queryRecords:(...args)=>records(...args),
  queryOverview:(...args)=>configurations(...args),searchOverviewObjects:(...args)=>objects(...args),searchOverviewTemplates:(...args)=>templates(...args),
}})
const {useMetricOverview}=load('components/Metric/overview/useMetricOverview.ts')
const location=load('components/Metric/location.ts')
const presentation=load('components/Metric/overview/presentation.ts')
const dimension=type=>({moduleId:'business',provider:{ownerType:type,label:type,resolveObjects:async ids=>ids.map(ownerId=>({ownerId,label:'Object '+ownerId}))}})
const initial=()=>({window:'24h',phase:'evaluation',keyword:'',ownerType:''})
function fixture(value=initial()) {
  const scope=effectScope(),input=ref(value),identity=ref('user-a')
  const view=scope.run(()=>useMetricOverview(ref([dimension('device'),dimension('product')]),identity,input))
  return{scope,input,identity,view}
}
test('运行时间与阶段在下钻返回后恢复，旧配置清单参数安全迁移',()=>{
  const original={metricOverview:'inventory',metricWindow:'7d',metricPhase:'computation',metricSearch:'TCP',metricOverviewType:'product',keep:'value'}
  const linked=location.metricWorkspaceQuery(original,{ownerType:'product',ownerId:'p1'})
  assert.deepEqual(location.metricOverviewFromQuery(linked),{window:'7d',phase:'computation',keyword:'TCP',ownerType:'product'})
  const cleaned=location.metricOverviewQuery(linked,location.metricOverviewFromQuery(linked))
  assert.equal(cleaned.metricOverview,undefined);assert.equal(cleaned.keep,'value')
  assert.equal(location.metricOverviewFromQuery({metricWindow:'invalid'}).window,'24h')
})
test('大整数计数保持精度，未知耗时不呈现为零',()=>{
  assert.equal(presentation.addCounts('9007199254740993','3'),'9007199254740996')
  assert.equal(presentation.percentage('9007199254740993','18014398509481986'),'50.00%')
  assert.equal(presentation.percentage('0','0'),undefined)
  assert.equal(presentation.latencyMs(null,'zh'),'—')
})
test('不完整观测不能显示健康零值，已发现的异常只作为下界',()=>{
  assert.equal(presentation.observableCount('0',false,'zh'),'—')
  assert.equal(presentation.observableCount('2',false,'zh'),'≥ 2')
  assert.equal(presentation.observableCount('0',true,'zh'),'0')
  assert.equal(presentation.observableCount('2',true,'zh'),'2')
  assert.equal(presentation.observableCount(undefined,false,'zh'),'—')
  assert.equal(presentation.observableCount('9007199254740993',false,'en'),'≥ 9,007,199,254,740,993')
  assert.equal(presentation.issueEmptyMessage(false,'all'),'currentUnknown')
  assert.equal(presentation.issueEmptyMessage(false,'waiting'),'currentUnknown')
  assert.equal(presentation.issueEmptyMessage(true,'all'),'noIssues')
  assert.equal(presentation.issueEmptyMessage(true,'waiting'),'noFilteredIssues')
})
test('历史分组优先显示模板与输出译文，缺少定义时保留身份',()=>{
  const row={objectType:'device',templateId:'communication-v1',templateName:'通信健康',outputId:'rate',outputName:'成功率',records:'7',texts:{
    name:{en:'Communication health',ja:'通信状態'},'output.rate.label':{en:'Success rate',ja:'成功率'},
  }}
  assert.equal(presentation.recordLabel(row,{device:'Device'},'en'),'Device · Communication health · Success rate')
  assert.equal(presentation.recordLabel(row,{device:'デバイス'},'ja-JP'),'デバイス · 通信状態 · 成功率')
  assert.equal(presentation.recordLabel(row,{device:'设备'},'zh'),'设备 · 通信健康 · 成功率')
  assert.equal(presentation.recordLabel({objectType:'device',templateId:'removed',records:'1'},{device:'设备'},'zh'),'设备 · removed')
})
test('运行图表共用时间桶和刻度，缺失测量保持断点且孤立读数可见',()=>{
  const {useRuntimeTrend}=createMetricLoader({
    'vue-i18n':{useI18n:()=>({t:key=>key,locale:ref('zh')})},
    'ant-design-vue':{theme:{useToken:()=>({token:ref({})})}},
  })('components/Metric/overview/useRuntimeTrend.ts')
  const row=(time,p95Nanos)=>({time,success:'7',failed:'0',p95Nanos})
  const props=reactive({data:{...runtimeResult(),to:360000,rows:[row(0,1000000),row(120000,2000000),row(180000,3000000),row(300000,4000000)]}})
  const counts=useRuntimeTrend(props)
  const latency=useRuntimeTrend({get data(){return props.data},latency:true})
  assert.deepEqual(counts.value.xAxis.data,[0,60000,120000,180000,240000,300000])
  assert.deepEqual(counts.value.xAxis.data,latency.value.xAxis.data)
  assert.deepEqual(counts.value.series[0].data,[7,null,7,7,null,7])
  assert.deepEqual(latency.value.series[0].data.map(point=>point.value),[1,null,2,3,null,4])
  assert.deepEqual(latency.value.series[0].data.map(point=>point.symbolSize),[4,0,0,0,0,4])
  assert.equal(latency.value.series[0].connectNulls,false)
  assert.equal(latency.value.tooltip.valueFormatter(.8085626292314785),'0.809')
  props.data.rows[0].success='9007199254740993'
  assert.equal(counts.value.series[0].tooltip.valueFormatter(9007199254740992,0),'9,007,199,254,740,993')
  for(let index=0;index<6;index++)assert.equal(counts.value.xAxis.axisLabel.interval(index),latency.value.xAxis.axisLabel.interval(index))
  props.data.rows[0].failed='2'
  assert.equal(counts.value.series.length,2)
  assert.equal(counts.value.series[1].data[0],2)
  props.data.rows[0].failed='0'
  assert.equal(counts.value.series.length,1)
})
test('各区块独立失败，默认只查近期且时间按统计精度对齐',async()=>{
  const calls=[]
  runtime=async(block,request)=>{calls.push({block,request});return runtimeResult('9007199254740993')}
  records=async request=>{calls.push({block:'records',request});throw Error('records unavailable')}
  const {scope,view}=fixture()
  try{
    await flush();assert.equal(view.summary.value.data.rows[0].success,'9007199254740993')
    assert.match(view.records.value.error,/records unavailable/);assert.equal(view.summary.value.error,'')
    const request=calls.find(call=>call.block==='records').request
    assert.equal(request.retained,false);assert.ok(request.from>0);assert.equal(request.to%60000,0)
    assert.deepEqual(request.types,['device','product'])
  }finally{scope.stop();records=async()=>({complete:true,total:'0',groups:[]})}
})
test('范围和身份切换取消旧统计，迟到数据不能覆盖新范围',async()=>{
  const old=pending(),calls=[]
  runtime=(block,request,signal)=>{calls.push({block,request,signal});return block==='summary' && calls.length===1?old.promise:Promise.resolve(runtimeResult('2'))}
  const {scope,view,input,identity}=fixture()
  try{
    input.value={...initial(),ownerType:'product'};await flush()
    assert.equal(calls[0].signal.aborted,true)
    assert.equal(view.summary.value.data.rows[0].success,'2')
    old.resolve(runtimeResult('999'));await flush();assert.equal(view.summary.value.data.rows[0].success,'2')
    identity.value='';await flush();assert.equal(view.summary.value.data,undefined)
    assert.equal(calls.at(-1).signal.aborted,true)
  }finally{scope.stop()}
})
test('全部留存只由明确动作触发，取消终止请求，范围切换恢复近期',async()=>{
  const calls=[],full=pending()
  records=(request,signal)=>{calls.push({request,signal});return request.retained?full.promise:Promise.resolve({complete:true,total:'0',groups:[]})}
  const {scope,view,input}=fixture()
  try{
    await flush();assert.equal(calls.length,1);view.loadRecords(true);await flush()
    assert.equal(calls[1].request.from,0);view.cancelRecords();assert.equal(calls[1].signal.aborted,true)
    full.resolve({complete:true,total:'999',groups:[]});await flush();assert.equal(view.records.value.data,undefined)
    input.value={...initial(),window:'1h'};await flush();assert.equal(calls.at(-1).request.retained,false)
  }finally{scope.stop()}
})
test('全局搜索独立取消，部分来源失败仍保留其余结果，不中断运行区块',async()=>{
  const slow=pending(),calls=[]
  runtime=(block,request,signal)=>{calls.push({block,signal});return block==='summary'?slow.promise:Promise.resolve(runtimeResult())}
  objects=async type=>{if(type==='product')throw Error('product unavailable');return[{ownerType:type,ownerId:'visible',label:'Visible'}]}
  templates=async()=>[{id:'template',name:'TCP'}]
  const {scope,view,input}=fixture()
  try{
    input.value={...initial(),keyword:'TCP'};await flush()
    assert.equal(calls[0].signal.aborted,false);assert.equal(view.search.value.data.objects.length,1)
    assert.equal(view.search.value.data.templates.length,1);assert.match(view.search.value.error,/product unavailable/)
    slow.resolve(runtimeResult('3'));await flush();assert.equal(view.summary.value.data.rows[0].success,'3')
  }finally{scope.stop();objects=async()=>[]}
})
test('重试异常同时更新当前摘要与列表，取消旧状态且不重新读取历史量',async()=>{
  const old=pending(),calls=[]
  current=(request,details,signal)=>{calls.push({details,signal});return calls.length===1?old.promise:Promise.resolve({readTime:2,complete:true,summaryComplete:true,summary:[{state:'*',configurations:'1',targets:'1'}],rows:[{state:'waiting',configurations:'1',targets:'1'}]})}
  const {scope,view}=fixture()
  try{
    await flush();const recordsBefore=view.records.value
    view.retryBlock('issues');await flush()
    assert.equal(calls.length,2);assert.equal(calls[0].signal.aborted,true);assert.ok(calls.every(call=>call.details))
    assert.equal(view.current.value.data.complete,true);assert.equal(view.issues.value.data.rows[0].state,'waiting')
    assert.equal(view.current.value.data.rows[0].state,'*')
    assert.equal(view.records.value,recordsBefore)
    old.resolve({readTime:1,complete:false,rows:[]});await flush()
    assert.equal(view.current.value.data.readTime,2);assert.equal(view.issues.value.data.readTime,2)
  }finally{scope.stop();current=async()=>({readTime:1,complete:true,summaryComplete:true,summary:[],rows:[]})}
})
