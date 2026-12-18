import assert from 'node:assert/strict'
import test from 'node:test'
import { h, ref } from 'vue'
import { createMetricLoader, createMetricRenderer, textContent, walk } from './helpers/metricRuntime.mjs'

const load = createMetricLoader({ 'vue-i18n': { useI18n: () => ({ t: translate, locale: ref('zh') }) } })
const { metricResultSummary, metricCardReading, metricCardCountdown, metricResultFacts, metricVisibleOutputs } = load('components/Metric/resultSummary.ts')
const { metricMessages } = load('components/Metric/messages.ts')
const MetricValue = load('components/Metric/MetricValue.vue').default
const MetricStateDuration = load('components/Metric/MetricStateDuration.vue').default
const dots = root => walk(root, node => node.props.class === 'metric-state-text__dot')
function translate(key, params = {}) {
  return (metricMessages.zh[key] || key).replace(/\{(\w+)\}/g, (_, name) => params[name])
}
const stamp = Date.UTC(2026, 0, 1)
const value = (value, options = {}) => ({ metricId:'result', value, evaluationTime:stamp, status:'success', quality:{valid:true}, ...options })
const companion = (facts, options = {}) => value(facts, {metricId:'facts', ...options})

test('forecast countdown ticks toward the recorded target and stops on stale or mismatched evidence', () => {
  const output = { metricId:'risk', options:{cardReading:{showEstimated:true,countdown:{ output:'crossing', validityParameter:'h', defaultValidity:60_000,
    label:{zh:'预计 {duration}后到达井口'},elapsedLabel:{zh:'预计时刻已到，待实测确认'} }}} }
  const estimated = { status:'fallback', reason:'estimatedInput', inputTimeEnd:stamp-1_000, quality:{valid:true,estimated:true} }
  const state = value(2,estimated), target = value(stamp+20_000,estimated)
  const read = (now, crossing=target, parameters) => metricCardCountdown(output,state,{crossing},parameters,stamp+now,'zh-CN',translate)
  assert.equal(read(0),'预计 20秒后到达井口')
  assert.equal(read(1_000),'预计 19秒后到达井口')
  assert.equal(read(20_000),'预计时刻已到，待实测确认')
  assert.equal(read(59_000),undefined)
  assert.equal(read(10_000,target,{h:10_000}),undefined)
  assert.equal(read(0,{...target,evaluationTime:stamp-1000}),undefined)
  assert.equal(read(0,{...target,inputTimeEnd:stamp-2000}),undefined)
})

test('same-round forecast countdowns use observation deadlines without consulting configuration', () => {
  const output = {metricId:'risk', options:{cardReading:{showEstimated:true, countdown:{output:'crossing', validUntilFromFacts:true,
    validityParameter:'h', defaultValidity:60_000, label:{zh:'预计 {duration}后到达井口'}, elapsedLabel:{zh:'预计时刻已到，待实测确认'}}}}}
  const observation = {inputTimeEnd:stamp-1_000, dataVersion:'v6', thingId:'device-1'}
  const estimated = {...observation, status:'fallback', reason:'estimatedInput', quality:{valid:true,estimated:true}}
  const state = value(8,{...estimated, tags:{parameters:{h:1_000}}})
  const crossing = value(stamp+200_000,estimated)
  const expiry = value(stamp+599_000,{...observation, quality:{valid:true}})
  const read = (now, facts) => metricCardCountdown(output,state,{crossing},{h:1_000},stamp+now,'zh-CN',translate,facts)
  assert.match(read(61_000,expiry),/预计/)
  assert.equal(read(200_000,expiry),'预计时刻已到，待实测确认')
  assert.equal(read(598_999,expiry),'预计时刻已到，待实测确认')
  assert.equal(read(599_000,expiry),undefined)
  assert.equal(read(0,undefined),undefined)
  assert.equal(read(1_000,{...expiry,value:stamp+1_000}),undefined)
  for (const mismatch of [{evaluationTime:stamp-1},{inputTimeEnd:stamp-2_000},{dataVersion:'v5'},{thingId:'device-2'},
    {quality:{valid:true,stale:true}},{status:'invalid'},{value:null}]) {
    assert.equal(read(0,{...expiry,...mismatch}),undefined)
  }
})

test('opt-in forecast cards show the declared dot and a same-observation countdown beside the state', () => {
  const risk = { metricId:'risk', valueType:'enum', persist:false, options:{ cardTrendOutput:'margin',
    cardReading:{ showEstimated:true, detailOutput:'eta', detailLabel:{ zh:'预计剩余' } } } }
  const template = { id:'custom', inputDefinitions:[], definitions:[{ id:'risk', resultType:{ type:'enum', elements:[{value:2,text:'预计即将到达井口',icon:'color:#fa8c16'}] } }],
    outputs:[risk,{ metricId:'margin', label:'距井口水位余量', valueType:'double', unit:'m', persist:true },{ metricId:'eta', unit:'min', persist:false }] }
  const estimated = { status:'fallback', reason:'estimatedInput', quality:{ valid:true, estimated:true }, inputTimeEnd:stamp-1000 }
  const state = value(2, { ...estimated, metricId:'risk' })
  const eta = value(6.56, { ...estimated, metricId:'eta' })
  const margin = value(12.3,{ metricId:'margin', unit:'m' })
  const latest = { risk:state, eta, margin }
  assert.equal(metricCardReading(risk,state,undefined,template,latest,'zh',translate).detail,'预计剩余 6分 33秒')
  for (const blocked of [{evaluationTime:stamp-60000},{inputTimeEnd:stamp-2000},{quality:{estimated:true,stale:true}},{reason:'inputMissing'}]) {
    assert.equal(metricCardReading(risk,state,undefined,template,{ ...latest, eta:{ ...eta,...blocked } },'zh',translate).detail,undefined)
  }
  const { renderer, root } = createMetricRenderer()
  try {
    renderer.render(h(MetricValue,{ template, output:risk, value:state, summary:true, hideFeedback:true,
      cardDetail:metricCardReading(risk,state,undefined,template,latest,'zh',translate).detail }),root)
    assert.equal(dots(root)[0]?.props.style.backgroundColor,'#fa8c16')
    assert.match(textContent(root),/预计剩余/)
  } finally { renderer.render(null,root) }
})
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

test('level-first cards keep the score as supporting text and never present a missing score as zero', () => {
  const output = { metricId:'score', unit:'分', options:{cardReading:{levelOutput:'level',levelFirst:true}} }
  const template = { definitions:[{id:'level',resultType:{type:'enum',elements:[
    { value:'healthy', text:'健康', icon:'color:#52c41a' }, { value:'unknown', text:'未评估', icon:'color:#8c8c8c' },
  ]}}] }
  const {renderer,root}=createMetricRenderer()
  const read = (score, level) => metricCardReading(output,score,undefined,template,{level},'zh')
  const draw = (score, level) => {
    const presentation = read(score,level)
    renderer.render(h(MetricValue,{summary:true,hideFeedback:true,value:score,output,cardPrimaryState:presentation.primaryState}),root)
  }
  try {
    assert.equal(read(value(100),value('healthy',{evaluationTime:stamp-1})).primaryState,undefined)
    assert.equal(read(value(100,{dataVersion:'v2'}),value('healthy',{dataVersion:'v1'})).primaryState,undefined)
    draw(value(100),value('healthy'))
    assert.match(textContent(root),/健康100 分/)
    assert.equal(dots(root)[0].props.style.backgroundColor,'#52c41a')
    assert.match(dots(root)[0].parent.props.class,/is-primary/)
    draw(value(null,{status:'invalid'}),value('unknown'))
    assert.equal(textContent(root),'未评估')
  } finally { renderer.render(null,root) }
})

test('the observation caption only uses a valid matching calculation and source timestamp', () => {
  const output = { metricId:'condition', options:{cardReading:{observationLabel:{zh:'当前值',en:'Reading'}}} }
  const current = value(2,{inputTimeEnd:stamp-500})
  const facts = companion(36.5,{inputTimeEnd:stamp-500,unit:'°C'})
  const read = (result, observation) => metricCardReading(output,result,observation,undefined,undefined,'zh').observation
  assert.deepEqual(read(current,facts),{label:'当前值',value:36.5,unit:'°C'})
  assert.equal(read(current,{...facts,value:0,unit:undefined}).value,0)
  assert.equal(read(current,{...facts,inputTimeEnd:facts.inputTimeEnd-1}),undefined)
  assert.equal(read(current,{...facts,evaluationTime:stamp-1}),undefined)
  assert.equal(read(current,{...facts,value:null}),undefined)
  assert.equal(read(current,{...facts,quality:{stale:true}}),undefined)
  assert.equal(read({...current,quality:{estimated:true}},facts),undefined)
  assert.equal(read({...current,reason:'inputExpired'},facts),undefined)
})

test('card detail combines same-evaluation output values and a declared timestamp range', () => {
  const status = { metricId: 'status', options: { cardReading: {
    detailWithValues: { zh: '{actual} 条 / {period}', en: '{actual} samples / {period}', ja: '{actual} 件 / {period}' },
    detailOutputs: { actual: 'count' }, detailDurations: { period: { start: 'from', end: 'to' } },
  } } }
  const template = { outputs: [status, { metricId: 'count', valueType: 'long' },
    { metricId: 'from', valueType: 'date' }, { metricId: 'to', valueType: 'date' }],
    parameterDefinitions: [{ id: 'p', valueType: { type: 'long' }, expands: { editor: 'durationMillis', defaultValue: 300_000 } }] }
  const state = value(1, { dataVersion: 'current' })
  const count = value(60, { dataVersion: 'current' })
  const from = value(stamp - 600_000, { dataVersion: 'current' })
  const to = value(stamp, { dataVersion: 'current' })
  const read = (changes = {}, locale = 'zh', t = translate) =>
    metricCardReading(status, state, undefined, template, { count, from, to, ...changes }, locale, t).detail
  // Normal result payloads omit execution parameters. Only the observed same-round range is used.
  assert.equal(read(), '60 条 / 10 分钟')
  assert.equal(read({ count: { ...count, value: 0 } }), '0 条 / 10 分钟')
  assert.equal(read({ from: { ...from, value: stamp - 3_600_000 } }), '60 条 / 1 小时')
  assert.equal(read({}, 'en', key => metricMessages.en[key]), '60 samples / 10 minutes')
  assert.equal(read({}, 'ja', key => metricMessages.ja[key]), '60 件 / 10 分')
  assert.equal(read({ from: undefined }), undefined)
  assert.equal(read({ from: { ...from, value: stamp + 1 } }), undefined)
  assert.equal(read({ to: { ...to, evaluationTime: stamp - 1 } }), undefined)
  assert.equal(read({ count: { ...count, evaluationTime: stamp - 1 } }), undefined)
  assert.equal(read({ count: { ...count, dataVersion: 'old' } }), undefined)
  assert.equal(read({ count: { ...count, value: null } }), undefined)
  assert.equal(read({ count: { ...count, quality: { valid: true, stale: true } } }), undefined)
  assert.equal(read({ from: { ...from, quality: { valid: true, estimated: true } } }), undefined)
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
  const color = () => dots(root)[0]?.props.style.backgroundColor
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

test('state-first cards show elapsed time and retain the hint for unknown starts', () => {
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
    assert.match(textContent(reading),/连接正常已持续 40秒诊断/)
    assert.doesNotMatch(textContent(root),/至少|已观测/)
    assert.equal(walk(reading, node => /实际开始时间可能更早/.test(node.props.title || '')).length, 1)
    assert.equal(dots(root)[0].props.style.backgroundColor,'#52c41a')
    assert.match(dots(root)[0].parent.props.class,/is-primary/)
    draw(sample(true))
    assert.match(textContent(root),/连接正常已持续 40秒诊断/)
    assert.equal(walk(root, node => /实际开始时间可能更早/.test(node.props.title || '')).length, 0)
    draw(undefined)
    assert.match(textContent(root),/等待观测/)
    assert.doesNotMatch(textContent(root),/0秒/)
    draw(sample(false,stamp-1))
    assert.match(textContent(root),/状态暂无法确认/)
    assert.equal(dots(root).length,0)
    draw(sample(false),{detail:true})
    assert.match(textContent(root),/至少40秒/)
  } finally { renderer.render(null,root) }
})

test('the shared marker colors only the dot in primary and secondary readings', () => {
  const {renderer,root}=createMetricRenderer()
  const colors = ['#52c41a','#ff4d4f','#8c8c8c','#fa8c16','#1677ff','#faad14']
  const labels = colors.map((color,index)=>({value:index,name:`state${index}`,icon:`color:${color}`}))
  try {
    for (const primary of [true, false]) for (const [index,color] of colors.entries()) {
      renderer.render(h(MetricValue,{summary:primary,inline:!primary,hideFeedback:true,labels,value:value(index)}),root)
      assert.equal(dots(root).length,1)
      const [dot] = dots(root)
      assert.equal(dot.props.style.backgroundColor,color)
      assert.equal(dot.props['aria-hidden'],'true')
      assert.equal(dot.parent.props.class.includes('is-primary'),primary)
      assert.equal(dot.parent.props.style,undefined)
      assert.equal(textContent(dot.parent),`state${index}`)
    }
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
