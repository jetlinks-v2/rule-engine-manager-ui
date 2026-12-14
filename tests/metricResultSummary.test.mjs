import assert from 'node:assert/strict'
import test from 'node:test'
import { h, ref } from 'vue'
import { createMetricLoader, createMetricRenderer, textContent, walk } from './helpers/metricRuntime.mjs'

const StatusTag = createMetricLoader()('components/StatusTag/index.vue')
const load = createMetricLoader({ '@jetlinks-web-core/components/StatusTag/index.vue':StatusTag, 'vue-i18n': { useI18n: () => ({ t: translate, locale: ref('zh') }) } })
const { metricResultSummary, metricCardReading, metricResultFacts, metricVisibleOutputs } = load('components/Metric/resultSummary.ts')
const { metricMessages } = load('components/Metric/messages.ts')
const MetricValue = load('components/Metric/MetricValue.vue').default
const MetricStateDuration = load('components/Metric/MetricStateDuration.vue').default
const { metricCardUsesStateText } = load('components/Metric/builtinReading.ts')
function translate(key, params = {}) {
  return (metricMessages.zh[key] || key).replace(/\{(\w+)\}/g, (_, name) => params[name])
}
const stamp = Date.UTC(2026, 0, 1)
const value = (value, options = {}) => ({ metricId:'result', value, evaluationTime:stamp, status:'success', quality:{valid:true}, ...options })
const companion = (facts, options = {}) => value(facts, {metricId:'facts', ...options})
const spec = resultSummary => ({metricId:'result', options:{resultSummary}})
const disk = spec({kind:'readings',readings:[
  { key:'capacity', states:[1,3], name:{zh:'磁盘容量使用率'}, unit:'%', threshold:'limit', showThreshold:true },
  { key:'busy', states:[2,3], name:{zh:'I/O 忙率'}, unit:'%', threshold:'busyLimit' },
  { key:'queue', states:[2,3], name:{zh:'队列长度'}, threshold:'queueLimit' },
]})

test('renders a typed resource status and only the facts for the abnormal branches', () => {
  const facts = companion({capacity:98,limit:95,busy:96,busyLimit:94,queue:0,queueLimit:4})
  assert.equal(metricResultSummary(disk,value(1),facts,'zh',translate).detail,'磁盘容量使用率 98%（阈值 95%）')
  assert.equal(metricResultSummary(disk,value(3),facts,'zh',translate).detail,'磁盘容量使用率 98%（阈值 95%） · I/O 忙率 96% · 队列长度 0 · 当前读数已低于阈值，异常状态尚未解除')
  assert.equal(metricResultSummary(disk,value(0),facts,'zh',translate).detail,undefined)
  assert.equal(metricResultSummary(disk,value(2),companion({busy:NaN,queue:null}),'zh',translate).detail,undefined)
  assert.equal(metricResultSummary(disk,value(1),companion({capacity:98},{evaluationTime:stamp-60_000}),'zh',translate),undefined)
  assert.equal(metricResultSummary(disk,value(1),companion({capacity:98},{quality:{valid:true,stale:true}}),'zh',translate),undefined)
  assert.equal(metricResultSummary(disk,value(1,{thingId:'a'}),companion({capacity:98},{thingId:'b'}),'zh',translate),undefined)

  const { renderer, root } = createMetricRenderer()
  renderer.render(h(MetricValue, { inline:true, hideFeedback:true, output:{...disk,valueType:'enum'}, labels:[{value:1,name:'空间不足'}], value:value(1), resultFacts:facts }),root)
  try {
    assert.match(textContent(root), /空间不足/)
    assert.match(textContent(root), /磁盘容量使用率 98%（阈值 95%）/)
  } finally { renderer.render(null,root) }
})

test('prefixes the existing duration with the matched platform state, never inventing a duration', () => {
  const output = spec({kind:'connectionDuration',state:'connection'})
  assert.equal(metricResultSummary(output,value(21780),companion({connection:1}),'zh',translate).text,'已在线 6小时 3分')
  assert.equal(metricResultSummary(output,value(720),companion({connection:0}),'zh',translate).text,'已离线 12分')
  assert.equal(metricResultSummary(output,value(720),companion({connection:3}),'zh',translate),undefined)
  assert.equal(metricResultSummary(output,value(null),companion({connection:0}),'zh',translate),undefined)
  assert.equal(metricResultSummary(output,value(0),undefined,'zh',translate,true).text,'—')
})

test('keeps a latest-only display payload out of business outputs and scopes reporting evidence', () => {
  const output = spec({kind:'reporting',sources:['a','b','c','d'].map(key=>({state:key,last:`${key}At`,name:{zh:key}}))})
  const facts = companion({a:2,b:3,c:3,d:1,bAt:stamp-600_000,cAt:0})
  const template = { outputs:[output,{metricId:'facts'}], options:{presentation:{settings:{resultFactsOutput:'facts'}}} }
  assert.deepEqual(metricVisibleOutputs(template),[output])
  assert.equal(metricResultFacts(template,{facts}),facts)
  assert.equal(metricResultFacts({...template,options:{}},{facts}),undefined)
  const rendered = metricResultSummary(output,value(3),facts,'zh',translate,true)
  assert.match(rendered.detail,/a首次上报超时 · b停报（最后上报 .*） · 另有 1 项/)
  assert.match(rendered.fullDetail,/ · c停报$/)
  assert.doesNotMatch(rendered.fullDetail,/1970|d停报/)
  assert.equal(metricResultSummary(output,value(1),facts,'zh',translate),undefined)
})


test('card readings show the measured percent and threshold only for matching evaluations', () => {
  const output = { metricId:'cpu', options:{cardReading:{ percent:'cpu', threshold:'cr', states:[0,1],
    note:{zh:'持续高占用'}, noteWithThreshold:{zh:'阈值 {threshold}'} }} }
  const reading = (sample, facts) => metricCardReading(output, sample, facts, undefined, undefined, 'zh')
  assert.deepEqual(reading(value(0), companion({cpu:42,cr:88})),{detail:'42%',hint:'阈值 88%'})
  assert.deepEqual(reading(value(0), companion({cpu:0,cr:88})),{detail:'0%',hint:'阈值 88%'})
  assert.deepEqual(reading(value(0), companion({cpu:42,cr:88},{evaluationTime:stamp-1})),{detail:undefined,hint:'持续高占用'})
  assert.deepEqual(reading(value(2), companion({cpu:null,cr:88})),{detail:undefined,hint:'阈值 88%'})
})

test('localized output hints are available without a sample or card reading and do not replace specific notes', () => {
  const output = { metricId:'ratio', displayHint:{ zh:'仅统计已观测时段', en:'Observed periods only', ja:'観測された期間のみ' } }
  const reading = (output, locale) => metricCardReading(output, undefined, undefined, undefined, undefined, locale)
  assert.deepEqual(reading(output,'zh-CN'),{hint:'仅统计已观测时段'})
  assert.deepEqual(reading(output,'en-US'),{hint:'Observed periods only'})
  assert.deepEqual(reading(output,'ja-JP'),{hint:'観測された期間のみ'})
  assert.deepEqual(reading({...output,options:{cardReading:{note:{zh:'专用说明'}}}},'zh'),{hint:'专用说明',detail:undefined})
  assert.deepEqual(reading({metricId:'unconfigured'},'zh'),{})
})

test('card health grade uses the matched enum, not the rounded score', () => {
  const output = { metricId:'healthScore', options:{cardReading:{levelOutput:'healthLevel',note:{zh:'评分区间'}}} }
  const template = { definitions:[{id:'healthLevel',resultType:{type:'enum',elements:[{value:'attention',text:'需关注',icon:'color:#faad14'}]}}] }
  const level = {...value('attention'),metricId:'healthLevel'}
  assert.deepEqual(metricCardReading(output,value(90),undefined,template,{healthLevel:level},'zh'),{detail:'需关注',hint:'评分区间',detailColor:'#faad14'})
  assert.equal(metricCardReading(output,value(90),undefined,template,{healthLevel:{...level,evaluationTime:stamp-1}},'zh').detail,undefined)
})

test('periodic reporting hints use counts from the same evaluation and put the scale on the grade', () => {
  const ratio = { metricId:'missingRate', displayHint:{zh:'漏报比例。'}, options:{cardReading:{
    noteWithValues:{zh:'应报 {expected} 条，漏报 {missing} 条。'}, noteOutputs:{expected:'expectedCount',missing:'missingCount'},
  }} }
  const counts = { expectedCount:value(60), missingCount:value(3) }
  assert.equal(metricCardReading(ratio,value(5),undefined,undefined,counts,'zh').hint,'应报 60 条，漏报 3 条。')
  assert.equal(metricCardReading(ratio,value(5),undefined,undefined,{...counts,missingCount:value(3,{evaluationTime:stamp-1})},'zh').hint,'漏报比例。')
  const score = { metricId:'healthScore', options:{cardReading:{levelOutput:'healthLevel',levelHint:{zh:'90–100 分：健康'}}} }
  const template = { definitions:[{id:'healthLevel',resultType:{type:'enum',elements:[{value:'unknown',text:'未评估',icon:'color:#8c8c8c'}]}}] }
  const reading = metricCardReading(score,value(null,{status:'invalid'}),undefined,template,{healthLevel:value('unknown')},'zh')
  assert.equal(reading.detail,'未评估')
  assert.equal(reading.detailHint,'90–100 分：健康')
  assert.equal(reading.detailColor,'#8c8c8c')
  assert.equal(reading.hint,'')
})


test('readings use only declared enum and boolean colors and skip stale, estimated or absent results', () => {
  const { renderer, root } = createMetricRenderer()
  const labels = [{value:0, name:'正常', icon:'color:#52c41a'}, {value:true, name:'状态成立', icon:'color:#fa8c16'}]
  const color = () => walk(root, node => node.props.class?.includes('has-state-color'))[0]?.props.style['--metric-state-color']
  try {
    for (const [sample, expected] of [
      [value(0), '#52c41a'], [value(true, {status:'partial'}), '#fa8c16'],
      [value(1), undefined], [value('0'), undefined], [value(null), undefined],
      [value(0, {quality:{valid:true,stale:true}}), undefined], [value(true, {status:'fallback'}), undefined],
      [value(0, {quality:{valid:true,estimated:true}}), undefined], [value(0, {status:'invalid'}), undefined],
    ]) {
      renderer.render(h(MetricValue, { inline:true, hideFeedback:true, labels, value:sample }),root)
      assert.equal(color(), expected)
    }
  } finally { renderer.render(null,root) }
})

test('the pilot uses state text for built-ins and previously saved copies only', () => {
  assert.equal(metricCardUsesStateText({id:'iot-communication-observation'}),true)
  assert.equal(metricCardUsesStateText({id:'iot-edge-gateway-operational-health-1a2b34cd'}),true)
  assert.equal(metricCardUsesStateText({id:'iot-periodic-reporting-quality-1a2b34cd'}),true)
  assert.equal(metricCardUsesStateText({id:'my-health',options:{authoring:{reference:{builtin:true,id:'iot-edge-gateway-operational-health'}}}}),true)
  assert.equal(metricCardUsesStateText({id:'iot-edge-gateway-operational-health-report'}),false)
  assert.equal(metricCardUsesStateText({id:'iot-state-duration'}),false)
})

test('state-first cards label observed and known durations without changing detail mode', () => {
  const { renderer, root } = createMetricRenderer()
  const labels = [{value:0,name:'连接正常',icon:'color:#52c41a'}]
  const sample = (startKnown, validUntil = stamp + 5000) => value(0, {state:{
    currentInterval:{id:'current',value:0,startKnown,startTime:stamp-40_000,validUntil},
    readView:{time:stamp,duration:startKnown ? 40 : undefined},
  }})
  const draw = (value, props = {}) => renderer.render(h(MetricStateDuration,{value,labels,compact:true,stateFirst:true,...props},
    {'result-action':()=>h('button','诊断')}),root)
  try {
    draw(sample(false))
    const [reading] = walk(root,node=>node.props.class === 'state-duration__reading')
    assert.match(textContent(reading),/连接正常已观测 40秒诊断/)
    assert.doesNotMatch(textContent(root),/至少/)
    assert.equal(walk(root,node=>node.props.class?.includes('has-state-color'))[0].props.style['--metric-state-color'],'#52c41a')
    draw(sample(true))
    assert.match(textContent(root),/连接正常已持续 40秒诊断/)
    draw(undefined)
    assert.match(textContent(root),/等待观测/)
    assert.doesNotMatch(textContent(root),/0秒/)
    draw(sample(false,stamp-1))
    assert.match(textContent(root),/状态暂无法确认/)
    assert.equal(walk(root,node=>node.props.class?.includes('has-state-color')).length,0)
    draw(sample(false),{detail:true})
    assert.match(textContent(root),/至少40秒/)
  } finally { renderer.render(null,root) }
})

test('colored state readings use the exact enum colors used by state charts', () => {
  const {renderer,root}=createMetricRenderer()
  const labels = ['#52c41a','#ff4d4f','#8c8c8c','#fa8c16','#1677ff','#faad14'].map((color,index)=>({value:index,name:`state${index}`,icon:`color:${color}`}))
  const status = () => walk(root,node=>node.props.class?.includes('status-tag--text'))[0]
  try {
    for (const [index,tone] of ['success','error','disabled','warning','info','default'].entries()) {
      renderer.render(h(MetricValue,{inline:true,hideFeedback:true,stateText:true,labels,value:value(index)}),root)
      assert.match(status().props.class,new RegExp(`status-tag--${tone}`))
      assert.equal(status().props.style['--status-tag-color'],labels[index].icon.slice('color:'.length))
    }
    renderer.render(h(MetricValue,{inline:true,hideFeedback:true,stateText:true,labels,value:value(0,{quality:{valid:true,stale:true}})}),root)
    assert.equal(status(),undefined)
  } finally { renderer.render(null,root) }
})

test('only the paired connection state colors a displayed duration', () => {
  const output = spec({kind:'connectionDuration',state:'connection',stateOutput:'connection'})
  const template = { definitions:[{id:'connection',resultType:{type:'enum',elements:[
    {value:0,text:'离线',icon:'color:#ff4d4f'}, {value:1,text:'在线',icon:'color:#52c41a'},
  ]}}] }
  const summary = (sample, facts) => metricResultSummary(output,sample,facts,'zh',translate,true,false,template)
  assert.deepEqual(summary(value(720),companion({connection:0})),{text:'已离线 12分',color:'#ff4d4f'})
  assert.deepEqual(summary(value(720),companion({connection:1})),{text:'已在线 12分',color:'#52c41a'})
  assert.deepEqual(summary(value(720),companion({connection:1},{evaluationTime:stamp-1})),{text:'—'})
  assert.deepEqual(summary(value(720),companion({connection:1},{quality:{valid:true,estimated:true}})),{text:'—'})
})
