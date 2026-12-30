import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { createMetricLoader, createMetricRenderer, flush as flushRuntime } from './helpers/metricRuntime.mjs'

const flush = async () => { await new Promise(resolve => setTimeout(resolve, 0)); await flushRuntime() }

const load = createMetricLoader({ './api': { metricApi: {} } })
const { useMetricTrends } = load('components/Metric/useMetricTrends.ts')
const { useMetricPanel } = load('components/Metric/useMetricPanel.ts')
const { useMetricResult } = load('components/Metric/useMetricResult.ts')
const target = id => ({ id, key: id, outputs: ['value'], targetType: 'device', targetId: id })
const value = (number, time = Date.now()) => ({ metricId: 'value', value: number, evaluationTime: time })

function fixture(ids = ['a','b','c','d'], render = () => null) {
  const priorDocument = globalThis.document
  const priorObserver = globalThis.IntersectionObserver
  const listeners = {}, calls = [], received = []
  let intersect, model
  globalThis.document = { hidden: false, addEventListener: (event, fn) => { listeners[event] = fn }, removeEventListener() {} }
  globalThis.IntersectionObserver = class { constructor(callback) { intersect = callback } observe() {} unobserve() {} disconnect() {} }
  const targets = ref(ids.map(target)), snapshot = ref({}), interval = ref(1000), selected = ref()
  const api = { watchResults(id, request, frame, error) { const call = { id, request, frame, error, stopped: false }; calls.push(call); return () => { call.stopped = true } } }
  const view = createMetricRenderer()
  const app = view.renderer.createApp({ setup() { model = useMetricTrends(targets, selected, api, undefined, { interval, onFrame: (id,frame) => received.push([id,frame]) }); return () => render(model) } })
  app.mount(view.root)
  const elements = Object.fromEntries(targets.value.map(item => [item.id, {}]))
  for (const [id, element] of Object.entries(elements)) model.observe(id, element)
  return { model, targets, snapshot, interval, selected, calls, received, listeners,
    visible(ids) { intersect(Object.entries(elements).map(([id,element]) => ({ target: element, isIntersecting: ids.includes(id) }))) },
    close() { app.unmount(); globalThis.document = priorDocument; globalThis.IntersectionObserver = priorObserver } }
}

test('只加载可视卡片，历史逐条展示；最新变化不重读历史，滚出视区取消', async () => {
  const f = fixture()
  try {
    await flush(); assert.equal(f.calls.length, 0)
    f.visible(['a','b']); await flush(); assert.deepEqual(f.calls.map(call => call.id), ['a','b'])
    const a = f.calls[0]
    a.frame({ kind: 'reset' }); a.frame({ kind: 'history', value: value(1) })
    await flush()
    assert.equal(f.model.entries.value.a.values[0].value, 1)
    assert.equal(f.model.entries.value.a.loading, true)
    a.frame({ kind: 'ready' }); a.frame({ kind: 'latest', latest: { configId: 'a', outputs: { value: value(2) } } })
    await flush()
    assert.equal(f.model.entries.value.a.latestLoading, false)
    f.snapshot.value = { next: true }; await flush(); assert.equal(f.calls.length, 2)
    f.visible(['b','c']); await flush(); assert.equal(a.stopped, true); assert.equal(f.calls.at(-1).id, 'c')
    a.frame({ kind: 'history', value: value(99) }); assert.equal(f.model.entries.value.a, undefined)
    f.visible(['a','c']); await flush(); assert.equal(f.calls.at(-1).id, 'a')
  } finally { f.close() }
})

test('24小时详情不分页并保留全部10001条记录，关闭恢复轻量查询且隔离迟到帧',async()=>{
  const f=fixture(['a'])
  try {
    f.model.customRange.value=[0,86400000]
    f.visible(['a']);await flush();const card=f.calls[0]
    assert.equal(card.request.query.pageSize,200)
    card.frame({kind:'ready'});await flush()
    f.selected.value={configId:'a',outputId:'value'};await flush()
    assert.equal(card.stopped,true)
    const detail=f.calls.at(-1);assert.equal(detail.request.query.paging,false)
    assert.equal(detail.request.query.terms[0].termType,'btw','时间范围沿公共查询协议传递')
    assert.deepEqual(detail.request.query.terms[0].value,[0,86400000])
    for(let i=0;i<10001;i++)detail.frame({kind:'history',value:{...value(i,86400000-i),resultId:String(i)}})
    await flush();assert.equal(f.model.entries.value.a.values.length,10001)
    assert.equal(f.model.entries.value.a.loading,true)
    detail.frame({kind:'ready'});await flush()
    assert.equal(f.model.entries.value.a.loading,false);assert.equal(f.model.entries.value.a.paging,false)
    f.selected.value=undefined;await flush()
    assert.equal(detail.stopped,true);assert.equal(f.calls.at(-1).request.query.paging,true)
    assert.equal(f.calls.at(-1).request.query.pageSize,200)
    detail.frame({kind:'history',value:value(90000)});await flush()
    assert.equal(f.model.entries.value.a.values.some(item=>item.value===90000),false)
  }finally{f.close()}
})

test('详情只读取所选输出，切换同一配置的输出取消旧流，关闭详情恢复原概览输出',async()=>{
  const f=fixture(['a'])
  try {
    f.targets.value[0].outputs=['value','state'];f.targets.value[0].intervalOutputs=['state']
    f.visible(['a']);await flush()
    const card=f.calls.at(-1)
    assert.deepEqual(card.request.outputs,['value','state'])
    f.selected.value={configId:'a',outputId:'value'};await flush()
    const detail=f.calls.at(-1)
    assert.equal(card.stopped,true)
    assert.deepEqual(detail.request.outputs,['value']);assert.deepEqual(detail.request.intervalOutputs,[])
    detail.frame({kind:'ready'})
    detail.frame({kind:'latest',latest:{configId:'a',outputs:{value:value(1),state:{...value(0),metricId:'state'}}}})
    await flush()
    assert.deepEqual(f.model.entries.value.a.values.map(item=>item.metricId),['value'])
    assert.ok(f.received.at(-1)[1].latest.outputs.state,'其他输出仍接收实时读数')
    f.selected.value={configId:'a',outputId:'state'};await flush()
    const state=f.calls.at(-1)
    assert.equal(detail.stopped,true)
    assert.deepEqual(state.request.outputs,['state']);assert.deepEqual(state.request.intervalOutputs,['state'])
    assert.equal(state.request.intervalQuery.paging,false)
    state.frame({kind:'reset'});state.frame({kind:'history',value:{...value(0),metricId:'state'}})
    detail.frame({kind:'history',value:value(99)});await flush()
    assert.deepEqual(f.model.entries.value.a.values.map(item=>item.metricId),['state'])
    f.selected.value=undefined;await flush()
    assert.equal(state.stopped,true)
    assert.deepEqual(f.calls.at(-1).request.outputs,['value','state']);assert.equal(f.calls.at(-1).request.query.paging,true)
  }finally{f.close()}
})

test('完整明细随滚动时段移出过期点，保留仍与范围相交的完整状态区间',async()=>{
  const f=fixture(['a']),now=Date.now()
  try {
    f.targets.value[0].outputs=['value','state'];f.targets.value[0].intervalOutputs=['state']
    f.selected.value={configId:'a',outputId:'value'};f.visible(['a']);await flush()
    const request=f.calls.at(-1)
    assert.equal(request.request.query.paging,false);assert.equal(request.request.intervalQuery.paging,false)
    request.frame({kind:'history',value:{...value(1,now-7200000),resultId:'old'}})
    request.frame({kind:'history',value:{...value(2,now-10000),resultId:'recent'}})
    request.frame({kind:'ready'});request.frame({kind:'latest',latest:{configId:'a',outputs:{value:{...value(3,now),resultId:'new'}}}})
    await flush()
    assert.deepEqual(new Set(f.model.entries.value.a.values.map(item=>item.resultId)),new Set(['recent','new']))
    f.selected.value={configId:'a',outputId:'state'};await flush()
    const state=f.calls.at(-1)
    const interval=(id,endTime)=>({...value(0,now-7200000),metricId:'state',resultId:id,state:{closedInterval:{
      id,startTime:now-7200000,endTime,validUntil:now,startKnown:true,endKnown:true,value:0,
    }}})
    state.frame({kind:'reset'})
    state.frame({kind:'history',value:interval('expired',now-3700000)})
    state.frame({kind:'history',value:interval('overlap',now-10000)})
    state.frame({kind:'ready'});state.frame({kind:'latest',latest:{configId:'a',outputs:{value:value(3,now)}}})
    await flush()
    assert.deepEqual(f.model.entries.value.a.values.map(item=>item.resultId),['overlap'])
  }finally{f.close()}
})

test('首帧重置只延迟同一查询的刷新，目标版本变化仍立即清空',async()=>{
  const f=fixture(['a'])
  try {
    f.visible(['a']);await flush()
    f.calls[0].frame({kind:'reset'});await flush()
    assert.equal(f.received.at(-1)[1].kind,'reset','initial reads have no previous authorized result to retain')
    f.calls[0].frame({kind:'ready'});f.calls[0].frame({kind:'latest',latest:{configId:'a',outputs:{value:value(1)}}});await flush()
    f.model.refresh();await flush()
    const before=f.received.length
    f.calls.at(-1).frame({kind:'reset'});await flush();assert.equal(f.received.length,before)
    f.targets.value=[{...target('a'),key:'a-version-two'}];await flush()
    f.calls.at(-1).frame({kind:'reset'});await flush()
    assert.equal(f.received.at(-1)[1].kind,'reset')
    assert.equal(f.received.length,before+1,'a new query identity must not retain values from its predecessor')
  }finally{f.close()}
})

test('停录后保留已读取的历史，实时读数继续到达且不再累积为历史点', async () => {
  const f = fixture(['a'])
  try {
    f.targets.value[0].recordingOutputs=[]
    f.visible(['a']); await flush()
    const current=f.calls[0],old=value(1,Date.now()-1000)
    current.frame({kind:'history',value:old});current.frame({kind:'ready'})
    current.frame({kind:'latest',latest:{configId:'a',outputs:{value:value(2)}}})
    await flush()
    assert.deepEqual(f.model.entries.value.a.values.map(item=>item.value),[1])
    assert.equal(f.received.at(-1)[1].latest.outputs.value.value,2)
  } finally { f.close() }
})

test('实时更新保留零合并间隔，切换时取消旧订阅并继续接收新结果', async () => {
  const f = fixture(['a'])
  try {
    f.visible(['a']); await flush()
    const previous = f.calls[0]
    previous.frame({ kind: 'ready' })
    f.interval.value = 0; await flush()
    assert.equal(previous.stopped, true)
    const current = f.calls.at(-1)
    assert.equal(current.request.interval, 0)
    current.frame({ kind: 'ready' })
    const time = Date.now() - 10
    for (const number of [1, 2, 3]) current.frame({ kind: 'latest', latest: { configId: 'a', outputs: { value: value(number, time + number) } } })
    await flush()
    assert.deepEqual(f.received.filter(([, frame]) => frame.kind === 'latest').map(([, frame]) => frame.latest.outputs.value.value), [1, 2, 3])
    assert.deepEqual(f.model.entries.value.a.values.map(item => item.value), [3, 2, 1])
    assert.equal(f.calls.length, 2)
  } finally { f.close() }
})

test('初始历史最多三个在途，长连接不占已完成历史的队列额度', async () => {
  const f = fixture()
  try {
    f.visible(['a','b','c','d']); await flush(); assert.equal(f.calls.length, 3)
    f.calls[1].frame({ kind: 'ready' }); await flush(); assert.equal(f.calls.length, 4)
    assert.equal(f.calls[1].stopped, false)
    f.calls[0].error(new Error('failed')); await flush(); assert.equal(f.model.entries.value.a.error, 'failed')
    assert.equal(f.calls[2].stopped, false)
    globalThis.document.hidden = true; f.listeners.visibilitychange(); assert.ok(f.calls.every(call => call.stopped))
    globalThis.document.hidden = false; f.listeners.visibilitychange(); await flush(); assert.equal(f.calls.length, 7)
  } finally { f.close() }
})

test('配置列表先展示每个占位卡片，慢模板不阻塞已就绪模板且不读取整批最新值', async () => {
  const previous = globalThis.document
  globalThis.document = { hidden: true, addEventListener() {}, removeEventListener() {} }
  let resolveSlow, model
  const configs = ['slow','fast'].map(id => ({ id, templateId: id, templateVersion: '1', state: 'enabled', ownerType: 'device', ownerId: 'one' }))
  const view = createMetricRenderer()
  const app = view.renderer.createApp({ setup() {
    model = useMetricPanel(ref({ ownerType: 'device', ownerId: 'one' }), {
      byOwner: async () => configs,
      resultTemplate(...args) { return this.configTemplate(...args) },
      configTemplate: id => id === 'slow' ? new Promise(resolve => { resolveSlow = resolve }) : Promise.resolve({ id, definitions: [], outputs: [{ metricId: 'value' }] }),
      watchResults() {}, latest: () => assert.fail('stream loads values only for visible cards')
    }); return () => null
  } })
  try {
    app.mount(view.root); const pending = model.refresh(); await flush()
    assert.equal(model.configurations.value.length, 2); assert.equal(model.cardGroups.value.length, 2)
    assert.equal(model.templates.value.fast.id, 'fast'); assert.equal(model.templates.value.slow, undefined)
    assert.equal(model.loading.value, false)
    resolveSlow({ id: 'slow', definitions: [], outputs: [{ metricId: 'value' }] }); await pending
  } finally { app.unmount(); globalThis.document = previous }
})

test('500项指标只建立可视卡片的流，高频更新保持历史容器有界',async()=>{
  const f=fixture(Array.from({length:500},(_,index)=>String(index)))
  try{
    f.visible(['0','1']);await flush();assert.equal(f.calls.length,2)
    const stream=f.calls[0],now=Date.now()
    stream.frame({kind:'ready'})
    for(let index=0;index<1000;index++)stream.frame({kind:'latest',latest:{configId:'0',outputs:{value:value(index,now-1000+index)}}})
    await flush()
    assert.equal(f.model.entries.value['0'].values.length,400);assert.equal(f.calls.length,2)
    assert.equal(Object.keys(f.model.entries.value).length,2)
  }finally{f.close()}
})

test('独立详情走同一结果流，切换时段保留当前值，卸载释放订阅',async()=>{
  const calls=[],view=createMetricRenderer()
  let model
  const api={getResultConfig(...args) { return this.getConfig(...args) },getConfig:async()=>({id:'one',state:'enabled',targetType:'device',targetId:'one',dataVersion:'v1',enabledAt:1}),
    latest:()=>assert.fail('no extra latest query'),history:()=>assert.fail('no extra history query'),
    watchResults(id,request,frame){const stream={id,request,frame,stopped:false};calls.push(stream);return()=>{stream.stopped=true}}}
  const app=view.renderer.createApp({setup(){model=useMetricResult(ref({configId:'one',outputId:'value'}),api);return()=>null}})
  try{
    app.mount(view.root);await flush();assert.equal(calls.length,1)
    const current={...value(3),thingType:'device',thingId:'one',dataVersion:'v1',tags:{configId:'one',enabledAt:1}}
    calls[0].frame({kind:'history',value:current});calls[0].frame({kind:'ready'});calls[0].frame({kind:'latest',latest:{configId:'one',outputs:{value:current}}})
    await flush()
    assert.equal(model.current.value.value,3);assert.equal(model.values.value[0].value,3)
    model.customRange.value=[10,20];await flush();assert.equal(calls[0].stopped,true);assert.equal(calls.length,2)
    assert.equal(model.current.value.value,3);assert.deepEqual(calls[1].request.query.terms[0].value,[10,20])
    calls[1].frame({kind:'reset'});await flush()
    assert.equal(model.current.value.value,3,'subscription startup retains the previous reading until its replacement arrives')
    calls[1].frame({kind:'latest',latest:{configId:'one',outputs:{}}});await flush()
    assert.equal(model.current.value,undefined,'an empty replacement clears the previous reading')
    calls[1].frame({kind:'latest',latest:{configId:'one',outputs:{value:current}}});await flush()
    calls[1].frame({kind:'reset'});await flush()
    assert.equal(model.current.value,undefined,'a later authorization reset still clears immediately')
  }finally{app.unmount();assert.ok(calls.every(call=>call.stopped))}
})

test('history frames publish once per animation frame, retain order and cancel obsolete queued results', async t => {
  const previousFrame = globalThis.requestAnimationFrame, previousCancel = globalThis.cancelAnimationFrame
  const frames = new Map()
  let sequence = 0, renders = 0
  globalThis.requestAnimationFrame = callback => { frames.set(++sequence, callback); return sequence }
  globalThis.cancelAnimationFrame = id => frames.delete(id)
  const f = fixture(['a'], state => { renders++; return h('span', state.entries.value.a?.values.length ?? 0) })
  t.after(() => { f.close(); globalThis.requestAnimationFrame = previousFrame; globalThis.cancelAnimationFrame = previousCancel })
  const frame = async () => {
    const callbacks = [...frames.values()]; frames.clear()
    callbacks.forEach(callback => callback()); await nextTick()
  }
  f.visible(['a']); await flush()
  const before = renders
  for (let index = 0; index < 200; index++) {
    f.calls[0].frame({ kind: 'history', value: value(index) }); await nextTick()
  }
  assert.equal(renders, before)
  assert.equal(frames.size, 1)
  await frame()
  assert.equal(renders, before + 1)
  assert.deepEqual(f.model.entries.value.a.values.map(item => item.value), Array.from({ length: 200 }, (_, i) => i))
  assert.equal(f.received.length, 200)
  f.calls[0].frame({ kind: 'history', value: value(999) })
  f.visible([]); await flush()
  assert.equal(frames.size, 0)
  await frame(); assert.equal(f.model.entries.value.a, undefined)
})

test('stream failure delivers queued history before failure and releases its source', async () => {
  const f = fixture(['a'])
  try {
    f.visible(['a']); await flush()
    f.calls[0].frame({ kind: 'history', value: value(7) })
    f.calls[0].error(new Error('disconnected'))
    assert.deepEqual(f.model.entries.value.a.values.map(item => item.value), [7])
    assert.equal(f.model.entries.value.a.error, 'disconnected')
    assert.equal(f.calls[0].stopped, true)
  } finally { f.close() }
})

function interrupt(call) {
  call.frame({ kind: 'latest', latest: { configId: call.id, outputs: { value: value(1) } } })
  call.frame({ kind: 'ready' })
  call.error(new Error('service lost'))
}

test('只恢复中断的可见卡片，沿用历史队列上限，首次失败不重试', async t => {
  const f = fixture(['a','b','c','d','e','f'])
  try {
    f.visible(['a','b','c','d','e','f']); await flush()
    t.mock.timers.enable({ apis: ['setTimeout'] })
    f.calls.slice(0, 3).forEach(interrupt)
    await nextTick()
    assert.equal(f.calls.length, 6)
    t.mock.timers.tick(1000)
    assert.equal(f.calls.length, 6, '其余三项正在读历史')
    const [d,e,g] = f.calls.slice(3)
    d.error(new Error('denied'))
    await nextTick()
    assert.equal(f.calls.length, 7)
    const resumed = f.calls[6]
    assert.equal(resumed.id, 'a')
    assert.equal(f.calls[0].stopped, true)
    resumed.frame({ kind: 'reset' })
    resumed.frame({ kind: 'latest', latest: { configId:'a', outputs:{value:value(2)} } })
    resumed.frame({ kind: 'ready' })
    t.mock.timers.tick(0); await nextTick()
    assert.equal(f.received.at(-2)[1].latest.outputs.value.value, 2)
    assert.equal(f.model.entries.value.a.error, '')
    assert.equal(e.stopped || g.stopped, false)
    assert.equal(f.calls.filter(c => c.id === 'd').length, 1)
    assert.equal(f.calls.filter(c => c.id === 'a' && !c.stopped).length, 1)
  } finally { f.close() }
})

test('停止恢复已撤权或离开视区的卡片，用户重试与退避不重复订阅', async t => {
  const f = fixture(['a','b','c'])
  try {
    f.visible(['a','b','c']); await flush()
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const [a,b,c] = f.calls
    a.frame({kind:'latest',latest:{configId:'a', outputs:{}}})
    a.frame({kind:'inaccessible'})
    a.error(new Error('closed'))
    interrupt(b); interrupt(c)
    f.visible(['a','b']); await nextTick()
    f.model.retry('b')
    t.mock.timers.tick(60000); await nextTick()
    assert.deepEqual(f.calls.map(c=>c.id), ['a','b','c','b'])
    interrupt(f.calls.at(-1))
    globalThis.document.hidden = true; f.listeners.visibilitychange()
    t.mock.timers.tick(60000)
    assert.equal(f.calls.length, 4)
    assert.ok(f.calls.every(call => call.stopped))
  } finally { f.close() }
})

test('重试期间持续失败会退避并停止，切换目标取消恢复', async t => {
  const f = fixture(['a','b'])
  try {
    f.visible(['a','b']); await flush()
    t.mock.timers.enable({ apis: ['setTimeout'] })
    f.calls.forEach(interrupt)
    f.targets.value = [target('a'), {...target('b'),key:'new'}]
    await nextTick()
    assert.equal(f.calls.length, 3)
    for (const delay of [1000,2000,4000,8000,16000,30000]) {
      const before = f.calls.length
      t.mock.timers.tick(delay-1); assert.equal(f.calls.length, before)
      t.mock.timers.tick(1); await nextTick()
      assert.equal(f.calls.length, before+1)
      assert.equal(f.calls.at(-1).id,'a')
      f.calls.at(-1).error(new Error('offline'))
    }
    t.mock.timers.tick(120000)
    assert.equal(f.calls.length, 9)
    assert.equal(f.model.entries.value.a.error, 'offline')
    assert.equal(f.model.entries.value.a.retrying, false)
  } finally { f.close() }
})

test('重放首帧后反复中断仍退避，稳定运行后才重置次数', async t => {
  const f = fixture(['a'])
  try {
    f.visible(['a']); await flush()
    t.mock.timers.enable({ apis: ['setTimeout','Date'], now: 10000 })
    for (const delay of [1000,2000,4000]) {
      const before = f.calls.length
      interrupt(f.calls.at(-1))
      t.mock.timers.tick(delay-1); await nextTick()
      assert.equal(f.calls.length, before)
      t.mock.timers.tick(1); await nextTick()
      assert.equal(f.calls.length, before+1)
    }
    const live = f.calls.at(-1)
    live.frame({ kind:'latest', latest:{configId:'a', outputs:{value:value(1)}} })
    live.frame({kind:'ready'})
    t.mock.timers.tick(0); await nextTick()
    t.mock.timers.tick(31000)
    live.error(new Error('connection closed'))
    t.mock.timers.tick(1000); await nextTick()
    assert.equal(f.calls.length,5)
    assert.equal(f.calls.filter(c=>!c.stopped).length,1)
  } finally { f.close() }
})

test('概览只回放实际趋势输出，保留全部实时读数和其他输出的区间明细', async () => {
  const { metricTrendTarget } = load('components/Metric/useMetricTrends.ts')
  const config = { id:'a', presentation:{ primaryOutput:'primary' } }
  const template = {
    definitions:[{ id:'state', stateTracking:true }],
    outputs:[{ metricId:'state' }, { metricId:'primary', options:{ cardTrendOutput:'value' } }, { metricId:'value' }]
  }
  const overview = metricTrendTarget(config, template, {})
  assert.deepEqual(overview.outputs, ['value'])
  const original = metricTrendTarget({ id:'a' }, template, {})
  assert.deepEqual(original.outputs, ['state'])
  assert.equal(original.key, overview.key, '同一配置只切换主图，不改变详情身份')
  const f = fixture(['a'])
  try {
    f.targets.value = [overview]
    f.visible(['a']); await flush()
    const call = f.calls[0]
    assert.deepEqual(call.request.outputs, ['value'])
    assert.deepEqual(call.request.intervalOutputs, [])
    const outputs = { value:value(1), primary:{ ...value(2), metricId:'primary' } }
    call.frame({ kind:'latest', latest:{ configId:'a', outputs } })
    call.frame({ kind:'ready' }); await flush()
    assert.deepEqual(f.received[0][1].latest.outputs, outputs)
    assert.deepEqual(f.model.entries.value.a.values.map(item => item.metricId), ['value'])
    f.selected.value = { configId:'a', outputId:'state' }; await flush()
    assert.deepEqual(f.calls[1].request.outputs, ['state'])
    assert.deepEqual(f.calls[1].request.intervalOutputs, ['state'])
    assert.equal(f.calls[1].request.query.paging, false)
    f.calls[1].frame({ kind:'history', value:{...value(0), metricId:'state'} })
    f.calls[1].frame({ kind:'ready' }); await flush()
    f.targets.value = [original]; await flush()
    assert.equal(f.calls.length, 2, '只改主图不重放同一详情')
    assert.equal(f.model.entries.value.a.values[0].value, 0)
    f.selected.value = undefined; await flush()
    assert.deepEqual(f.calls[2].request.outputs, ['state'])
    assert.deepEqual(f.calls[2].request.intervalOutputs, ['state'])
    f.targets.value = [overview]; await flush()
    assert.deepEqual(f.calls[3].request.outputs, ['value'], '在概览切换主图时只重读新输出')
    assert.equal(f.calls.filter(item => !item.stopped).length, 1)
    const property = metricTrendTarget(config, { ...template,
      inputDefinitions:[{id:'raw', valueType:{type:'double'}}],
      outputs:[{metricId:'primary', options:{cardTrendInput:'raw'}}] }, {})
    assert.deepEqual(property.outputs, [])
  } finally { f.close() }
})

test('单项退避和初次握手保留原图，历史重新到达时替换，授权重置清空', async t => {
  const f = fixture(['a'])
  try {
    f.visible(['a']); await flush()
    t.mock.timers.enable({ apis:['setTimeout'] })
    interrupt(f.calls[0])
    const state = () => f.model.entries.value.a
    assert.equal(state().retrying, true)
    t.mock.timers.tick(1000); await nextTick()
    const before = f.received.length
    f.calls[1].frame({ kind:'reset' })
    f.calls[1].error(new Error('lost during handshake'))
    assert.equal(f.received.length, before, '同一项握手中断不向卡片发送清空读数的重置')
    assert.equal(state().retrying, true)
    assert.deepEqual(state().values.map(item => item.value), [1])
    t.mock.timers.tick(2000); await nextTick()
    const resumed = f.calls[2]
    resumed.frame({ kind:'reset' }); t.mock.timers.tick(0); await nextTick()
    assert.deepEqual(state().values.map(item => item.value), [1])
    resumed.frame({ kind:'history', value:value(2) })
    resumed.frame({ kind:'ready' }); t.mock.timers.tick(0); await nextTick()
    assert.equal(state().retrying, false)
    assert.deepEqual(state().values.map(item => item.value), [2])
    resumed.frame({ kind:'reset' }); t.mock.timers.tick(0); await nextTick()
    assert.equal(f.received.at(-1)[1].kind, 'reset', '后续授权重置仍立即清空读数')
    assert.deepEqual(state().values, [])
    resumed.frame({ kind:'inaccessible' }); t.mock.timers.tick(0); await nextTick()
    assert.equal(state().retrying, false)
    assert.equal(f.calls.length, 3)
  } finally { f.close() }
})
