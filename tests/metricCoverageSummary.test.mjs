import assert from 'node:assert/strict'
import test from 'node:test'
import { createMetricLoader } from './helpers/metricRuntime.mjs'

const load = createMetricLoader()
const { metricResultSummary } = load('components/Metric/resultSummary.ts')
const { metricMessages } = load('components/Metric/messages.ts')
const { metricDurationText } = load('components/Metric/presentation.ts')
const stamp = Date.UTC(2026, 0, 1)
const output = { metricId:'ratio', options:{resultSummary:{kind:'coverage',unknown:'missingSeconds'}} }
const value = (changes = {}) => ({value:75, evaluationTime:stamp, thingId:'a', status:'success', quality:{valid:true}, ...changes})
const facts = (amount, changes = {}) => value({value:{missingSeconds:amount}, ...changes})
const translate = locale => (key, params = {}) => (metricMessages[locale][key] || key).replace(/\{(\w+)\}/g, (_, name) => params[name])
const summary = (result, companion, locale = 'zh') => metricResultSummary(output,result,companion,locale,translate(locale))

test('coverage describes only a positive recorded gap, using the declared facts field and existing duration format', () => {
  for (const locale of ['zh','en','ja']) {
    const t = translate(locale)
    const duration = metricDurationText(3660,'s',t)
    assert.deepEqual(summary(value(),facts(3660),locale),{detail:t('summaryCoverageGap',{duration})})
    assert.ok(!summary(value(),facts(3660),locale).detail.includes('summaryCoverageGap'))
  }
  assert.equal(summary(value(),facts(60)).detail,'仅按已有记录计算，1分暂无记录')
  assert.equal(summary(value(),facts(60),'en').detail,'Calculated from available records only; no records for 1m')
  assert.equal(summary(value(),facts(60),'ja').detail,'記録のある期間のみで計算しています。1 分の期間は記録がありません')
  for (const amount of [0,-1,NaN,Infinity,undefined,null,'60']) assert.equal(summary(value(),facts(amount)),undefined)
  assert.equal(summary(value(),value({value:{unknownDuration:60}})),undefined)
})

test('coverage retains the existing evaluation, object and quality pairing requirements', () => {
  assert.equal(summary(value(),undefined),undefined)
  for (const changes of [
    {evaluationTime:stamp-1}, {thingId:'b'}, {status:'invalid'}, {status:'fallback'},
    {quality:{valid:false}}, {quality:{valid:true,stale:true}},
  ]) assert.equal(summary(value(),facts(60,changes)),undefined)
  for (const changes of [
    {evaluationTime:0}, {evaluationTime:NaN}, {status:'invalid'}, {status:'fallback'},
    {quality:{valid:false}}, {quality:{valid:true,stale:true}},
  ]) assert.equal(summary(value(changes),facts(60)),undefined)
  assert.ok(summary(value(),facts(60,{quality:{valid:true,estimated:false}})))
})


test('coverage explains explicit unknown time in partial estimated results without changing quality or values', () => {
  const quality = {valid:true,estimated:true,coverage:1/24}
  const result = value({status:'partial',quality})
  const companion = facts(23*3600,{status:'partial',quality})
  assert.equal(summary(result,companion).detail,'仅按已有记录计算，23小时暂无记录')
  assert.equal(summary(result,facts(.015,{status:'partial',quality})).detail,'仅按已有记录计算，15毫秒暂无记录')
  assert.equal(result.value,75)
  assert.equal(result.quality,quality)
  for (const amount of [0,-1,NaN,Infinity,undefined]) assert.equal(summary(result,facts(amount,{status:'partial',quality})),undefined)
  for (const badQuality of [{valid:false,estimated:true},{valid:true,estimated:true,stale:true}]) {
    assert.equal(summary(value({quality:badQuality}),companion),undefined)
    assert.equal(summary(result,facts(23*3600,{quality:badQuality})),undefined)
  }
})

test('estimated inputs remain excluded from other summary kinds', () => {
  const specs = [
    {kind:'connectionDuration',state:'connection'},
    {kind:'reporting',sources:[{state:'report',name:{zh:'来源'}}]},
    {kind:'readings',readings:[{key:'reading',states:[3],name:{zh:'读数'}}]},
  ]
  for (const spec of specs) {
    const otherOutput = {metricId:'result',options:{resultSummary:spec}}
    const result = value({value:3})
    const companion = value({value:{connection:1,report:3,reading:99}})
    assert.ok(metricResultSummary(otherOutput,result,companion,'zh',translate('zh')))
    assert.equal(metricResultSummary(otherOutput,{...result,quality:{valid:true,estimated:true}},companion,'zh',translate('zh')),undefined)
    assert.equal(metricResultSummary(otherOutput,result,{...companion,quality:{valid:true,estimated:true}},'zh',translate('zh')),undefined)
  }
})
