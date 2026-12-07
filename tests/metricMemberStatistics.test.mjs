import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, ref, shallowRef } from 'vue'
import { loadMetricTestModule } from './metricTestModule.mjs'

const { useMetricMemberStatistics } = await loadMetricTestModule('../components/Metric/source-picker/useMetricMemberStatistics.ts', {
  '../../../api/metricSources':`export const loadMetricInheritedOutputs=(...args)=>globalThis.__memberOutputs(...args);
    export const loadMetricSourceObjectName=async(type,id)=> type + ' ' + id;
    export const loadMetricStatisticsCapabilities=(...args)=>globalThis.__memberCapabilities(...args);`,
  '../../../api/metricBusinessSources':`export const loadMetricObjectTypes=async()=>[{id:'fleet',name:'Fleet'},{id:'member',name:'Member'},{id:'group',name:'Group'}];
    export const queryMetricBusinessObjects=(...args)=>globalThis.__memberObjects(...args);`,
})
const { supportsSnapshotSource } = await loadMetricTestModule('../components/Metric/sourcePolicy.ts')
const { addSimulationSample, sampleInputs } = await loadMetricTestModule('../components/Metric/template/simulation.ts')
const item = (id,type='double') => ({config:{id:'inherited',state:'enabled',scope:'children',ownerType:'fleet',ownerId:'p',targetType:'member'},
  template:{name:'Inherited metrics'},output:{metricId:id,valueType:type,persist:true}})
const candidates = [item('seconds'),item('period'),item('coverage'),item('state','string')]
const capability = {memberType:'member',sourceTypes:['fleet'],readModes:['current'],periods:['current'],operations:['count','sum']}
function setup(extra={}) {
  const lifetime=effectScope(), request=shallowRef({context:{ownerType:'group',ownerId:'workshop'},input:{id:'count'},scheduled:true,...extra})
  const accepted=[], range=ref({type:'group',id:'workshop'}), descendants=ref(true)
  globalThis.__memberObjects=async type=>{assert.equal(type,'fleet');return {data:[{id:'p',name:'Machine'}],total:1}}
  globalThis.__memberOutputs=async(type,id,member)=>{assert.equal(type,'fleet');assert.equal(member,'member');return candidates}
  globalThis.__memberCapabilities=async(type,id,source)=>source ? [{...capability,operations:source.metricId==='state'?['count']:['count','sum']}] : [capability]
  const state=lifetime.run(()=>useMetricMemberStatistics(request,range,descendants,value=>accepted.push(value)))
  return {state,accepted,lifetime,request,range}
}
test('declared non-device owners and members drive object queries, operations and accepted mapping',async()=>{
  const {state,accepted,lifetime}=setup()
  try {
    await state.open(); assert.equal(state.canConfirm.value,false)
    assert.equal(state.spec.value.sourceType,'fleet');assert.deepEqual(state.objects.value,[{id:'p',name:'Machine'}])
    await state.selectSource('p'); await state.selectOutput(candidates[3])
    state.spec.value.value='repair'
    assert.deepEqual(state.operations.value,['count']);assert.equal(state.canConfirm.value,true)
    state.confirm('repair members')
    assert.deepEqual(accepted[0].mapping,{kind:'metric',configId:'inherited',id:'state',thingType:'group',thingId:'workshop',includeChildren:true,
      statistics:{memberType:'member',sourceType:'fleet',sourceId:'p',operation:'count',operator:'eq',value:'repair',maxAge:'PT10M',period:'current',readMode:'current',zone:Intl.DateTimeFormat().resolvedOptions().timeZone}})
  } finally {lifetime.stop()}
})
test('positive source validity is not capped by an undeclared frontend day limit',async()=>{
  const {state,lifetime}=setup()
  try{
    await state.open();await state.selectSource('p');await state.selectOutput(candidates[0])
    state.spec.value.maxAge='PT48H';assert.equal(state.canConfirm.value,true)
    state.spec.value.maxAge='PT0S';assert.equal(state.canConfirm.value,false)
    assert.ok(state.problems.value.includes('statisticsInvalidAge'))
  }finally{lifetime.stop()}
})
test('legacy cutoff and calendar remain visible but cannot be confirmed with a current-only source',async()=>{
  const {state,lifetime}=setup()
  try {
    const mapping={kind:'metric',configId:'inherited',id:'seconds',statistics:{memberType:'member',sourceType:'fleet',sourceId:'p',operation:'sum',maxAge:'PT30M',period:'day',zone:'UTC',periodMetricId:'period',coverageMetricId:'coverage'}}
    await state.open(mapping)
    assert.equal(state.sourceLabel.value,'fleet p');assert.equal(state.spec.value.readMode,undefined)
    assert.equal(state.spec.value.period,'day');assert.equal(state.spec.value.maxAge,'PT30M')
    assert.equal(state.canConfirm.value,false);assert.ok(state.problems.value.includes('statisticsUnsupportedReadMode'))
    state.spec.value.readMode='current'
    assert.ok(state.problems.value.includes('statisticsUnsupportedPeriod'));assert.equal(state.canConfirm.value,false)
    state.spec.value.period='current';assert.equal(state.canConfirm.value,true)
    assert.equal(mapping.statistics.readMode,undefined);assert.equal(mapping.statistics.period,'day')
  } finally {lifetime.stop()}
})
test('current statistics ignore hidden calendar zones while calendar periods validate them',async()=>{
  const {state,lifetime}=setup()
  globalThis.__memberCapabilities=async()=>[{...capability,periods:['current','day']}]
  try {
    await state.open();await state.selectSource('p');await state.selectOutput(candidates[0])
    state.spec.value.periodMetricId='period';state.spec.value.coverageMetricId='coverage'
    for(const zone of [undefined,'not-a-zone']) {
      state.spec.value.zone=zone;state.spec.value.period='current'
      assert.equal(state.canConfirm.value,true)
      state.spec.value.period='day'
      assert.ok(state.problems.value.includes('statisticsInvalidZone'));assert.equal(state.canConfirm.value,false)
    }
    state.spec.value.zone='UTC';assert.equal(state.canConfirm.value,true)
  } finally {lifetime.stop()}
})
test('calendar is offered only when declared and requires distinct public coverage and start outputs',async()=>{
  const {state,lifetime}=setup()
  globalThis.__memberCapabilities=async()=>[{...capability,periods:['current','day'],readModes:['current','asOf']}]
  try {
    await state.open();await state.selectSource('p');await state.selectOutput(candidates[0])
    assert.deepEqual(state.periods.value,['current','day']);state.spec.value.period='day';assert.equal(state.canConfirm.value,false)
    state.spec.value.periodMetricId='period';state.spec.value.coverageMetricId='period';assert.equal(state.canConfirm.value,false)
    state.spec.value.coverageMetricId='coverage';assert.equal(state.canConfirm.value,true)
    state.operation('sum');state.predicate(undefined);assert.equal(state.canConfirm.value,true)
  } finally {lifetime.stop()}
})
test('schedule and history inputs cannot accept scalar statistics',async()=>{
  const {state,request,lifetime}=setup()
  try {
    await state.open();await state.selectSource('p');await state.selectOutput(candidates[0]);assert.equal(state.canConfirm.value,true)
    request.value={...request.value,scheduled:false};assert.equal(state.canConfirm.value,false)
    request.value={...request.value,scheduled:true,input:{id:'count',source:{lookback:'PT1H'}}};assert.equal(state.canConfirm.value,false)
  } finally {lifetime.stop()}
})
test('switching source and closing ignore late output responses; failures retain no previous candidates',async()=>{
  const {state,lifetime}=setup()
  let release
  try {
    await state.open()
    globalThis.__memberOutputs=(_type,id)=>id==='old'?new Promise(resolve=>{release=resolve}):Promise.resolve([item('new')])
    const old=state.selectSource('old');await state.selectSource('new');release(candidates);await old
    assert.deepEqual(state.outputs.value.map(item=>item.output.metricId),['new'])
    const pending=state.selectSource('old');state.close();release(candidates);await pending;assert.equal(state.active.value,false)
    globalThis.__memberOutputs=async()=>{throw new Error('denied')}
    await state.selectSource('denied');assert.equal(state.error.value,true);assert.equal(state.outputs.value.length,0);assert.equal(state.canConfirm.value,false)
  } finally {lifetime.stop()}
})
test('description failures block confirmation and retry without silently changing source or semantics',async()=>{
  const {state,lifetime}=setup()
  try {
    await state.open();await state.selectSource('p')
    globalThis.__memberCapabilities=async()=>{throw new Error('source temporarily unavailable')}
    await state.selectOutput(candidates[0]);assert.equal(state.error.value,true);assert.equal(state.canConfirm.value,false)
    assert.equal(state.spec.value.sourceId,'p');assert.equal(state.selectedKey.value,'inherited/seconds')
    globalThis.__memberCapabilities=async()=>[capability]
    await state.selectSource('p',true);assert.equal(state.error.value,false);assert.equal(state.canConfirm.value,true)
  } finally {lifetime.stop()}
})
test('unsupported or inaccessible source types do not get a guessed fallback',async()=>{
  const {state,lifetime}=setup()
  globalThis.__memberCapabilities=async()=>[{...capability,sourceTypes:['not-visible']}]
  try {await state.open();assert.deepEqual(state.sourceChoices.value,[]);assert.deepEqual(state.objects.value,[]);assert.equal(state.canConfirm.value,false)}
  finally {lifetime.stop()}
})
test('initializing a new scope before opening does not close the editor on the next Vue tick',async()=>{
  const {state,range,lifetime}=setup()
  try {range.value={type:'group',id:'another'};await state.open();assert.equal(state.active.value,true)}
  finally {lifetime.stop()}
})
test('an unassembled source reports unavailable without mislabelling the saved calculation or changing its time',async()=>{
  const {state,lifetime}=setup()
  globalThis.__memberCapabilities=async()=>[]
  try {
    await state.open({kind:'metric',configId:'inherited',id:'seconds',statistics:{memberType:'member',sourceType:'fleet',sourceId:'p',operation:'sum',maxAge:'PT10M',period:'current',zone:'UTC'}})
    assert.deepEqual(state.problems.value,['statisticsUnavailable']);assert.equal(state.canConfirm.value,false)
    assert.equal(state.spec.value.readMode,undefined)
  } finally {lifetime.stop()}
})

test('snapshot policy checks direct consumers and simulation distinguishes conditions for the same output', () => {
  const input={id:'count'}, template={inputDefinitions:[input],definitions:[{id:'ratio',dependsOn:['count'],window:{emitPolicy:'onSchedule'}}]}
  assert.equal(supportsSnapshotSource(template,input),true)
  assert.equal(supportsSnapshotSource({...template,definitions:[...template.definitions,{dependsOn:['count']}]},input),false)
  assert.equal(supportsSnapshotSource(template,{...input,source:{lookback:'PT1H'}}),false)
  const statistics={memberType:'device',sourceType:'product',sourceId:'p',operation:'count',operator:'gt',value:0,maxAge:'PT10M',period:'current',zone:'UTC'}
  const facts={configuration:{targetType:'space',targetId:'line',inputMappings:{count:{kind:'metric',configId:'c',id:'seconds',includeChildren:true,statistics}}},samples:[]}
  const next=addSimulationSample(template,facts,'count',1000), sample=next.samples[0]
  assert.deepEqual(sampleInputs(template,next,sample),['count'])
  assert.deepEqual(sampleInputs(template,next,{...sample,statistics:Object.fromEntries(Object.entries(statistics).reverse())}),['count'])
  assert.deepEqual(sampleInputs(template,next,{...sample,statistics:{...statistics,value:1}}),[])
  assert.deepEqual(sampleInputs(template,next,{...sample,includeChildren:false}),[])
})
