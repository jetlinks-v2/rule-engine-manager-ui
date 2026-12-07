import assert from 'node:assert/strict'
import test from 'node:test'
import { h, ref } from 'vue'
import { createMetricLoader, createMetricRenderer, textContent } from './helpers/metricRuntime.mjs'

const load = createMetricLoader({ 'vue-i18n': { useI18n: () => ({ t: translate, locale: ref('zh') }) } })
const { metricResultSummary, metricResultFacts, metricVisibleOutputs } = load('components/Metric/resultSummary.ts')
const { metricMessages } = load('components/Metric/messages.ts')
const MetricValue = load('components/Metric/MetricValue.vue').default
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
