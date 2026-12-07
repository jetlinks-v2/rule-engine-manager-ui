import assert from 'node:assert/strict'
import test from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { resolve } from 'node:path'
import { effectScope, reactive, ref } from 'vue'
import { createMetricLoader, flush, sourceRoot } from './helpers/metricRuntime.mjs'

const load = createMetricLoader({
  'lodash-es':{isEqual:isDeepStrictEqual},
  [resolve(sourceRoot,'components/Metric/api.ts')]:{metricApi:{}},
  '@jetlinks-web-core/utils/module-registry':{moduleRegistry:{getAllModules:()=>new Map(),onChange:()=>()=>{}}},
})
const {batchConfiguration,batchContext,batchMatches,canUseOwnInput,runMetricBatch} = load('components/Metric/batch/batch.ts')
const {useMetricBatch} = load('components/Metric/batch/useMetricBatch.ts')
const template = {id:'temperature',version:'1',name:'温度越限',inputDefinitions:[],parameterDefinitions:[],parameters:{},definitions:[],outputs:[]}
const context = {ownerType:'device',ownerId:'a',targetType:'device',targetId:'a',label:'设备 A',editable:true}
const config = () => ({ownerType:'device',ownerId:'a',targetType:'device',targetId:'a',scope:'single',slot:'shared-draft',
  templateId:'temperature',templateVersion:'1',templateRevision:2,parameters:{limit:0,alarm:false},inputMappings:{},revision:0,state:'disabled'})

test('各对象自身来源只映射明确属性，固定来源、Provider和值路径保持原意，重建保留slot',()=>{
  const configuration = config()
  configuration.inputMappings = {
    local:{kind:'property',thingType:'device',thingId:'a',id:'a.b',valuePath:['x.y']},
    fixed:{kind:'property',thingType:'device',thingId:'elsewhere',id:'reading'},
    provider:{kind:'provider',thingType:'device',thingId:'a',id:'reading',providerSource:{provider:'custom',sourceType:'query',configuration:{thingId:'a'}}},
  }
  const group = {key:'group',context,configuration,template,ownInputs:['local','provider']}
  const target = batchContext({...context,inheritance:{targetType:'device',label:'children'}},{ownerId:'b',label:'设备 B'})
  const first = batchConfiguration(group,target),second = batchConfiguration(group,target,first)
  assert.equal(target.inheritance,undefined);assert.equal(first.scope,'single');assert.equal(first.targetId,'b')
  assert.equal(first.inputMappings.local.thingId,'b');assert.deepEqual(first.inputMappings.local.valuePath,['x.y'])
  assert.equal(first.inputMappings.fixed.thingId,'elsewhere');assert.deepEqual(first.inputMappings.provider,configuration.inputMappings.provider)
  assert.equal(configuration.inputMappings.local.thingId,'a');assert.equal(canUseOwnInput(configuration.inputMappings.provider,context),false)
  assert.equal(first.slot,second.slot);assert.deepEqual(first.parameters,{limit:0,alarm:false})
  const saved = {...first,id:'server',revision:4,dataVersion:'version',inputMappings:{...first.inputMappings,local:{...first.inputMappings.local,sourceDataVersion:'server'}}}
  assert.equal(batchMatches(saved,first),true)
  assert.equal(batchMatches({...saved,parameters:{limit:9}},first),false)
})

test('请求链最大并发4，停止后不再调度，其余已发出项正常结束',async()=>{
  let active = 0, maximum = 0, stop = false
  const started = [],done = [],releases = []
  const work = runMetricBatch(Array.from({length:12},(_,i)=>i),async item=>{
    started.push(item);active++;maximum = Math.max(maximum,active)
    await new Promise(resolve=>releases.push(resolve));done.push(item);active--
  },()=>stop)
  assert.equal(started.length,4);stop = true;releases.forEach(resolve=>resolve());await work
  assert.equal(maximum,4);assert.equal(done.length,4);assert.equal(active,0)
})

function setup(api) {
  const scope = effectScope(),owner = ref({...context})
  const state = scope.run(()=>useMetricBatch(owner,ref(undefined),key=>key,api))
  return {scope,owner,state,async prepare(){
    state.objects.value = ['a','b','c'].map(ownerId=>({ownerId,label:ownerId}))
    state.edit();state.prepared(config(),template);await flush();await flush()
  }}
}

test('部分失败保留成功项，启用失败重试使用已保存身份，统一修改不覆盖单行差异',async()=>{
  const calls = [],records = new Map();let failEnable = true
  const api = {byOwner:async()=>[],saveConfig:async value=>{
    calls.push(structuredClone(value))
    if(value.ownerId === 'b' && value.state === 'enabled' && failEnable){failEnable = false;throw new Error('enable failed')}
    const saved = {...structuredClone(value),id:value.id || `config-${value.ownerId}`,revision:value.revision + 1}
    records.set(value.ownerId,saved);return saved
  }}
  const {scope,state,prepare} = setup(api)
  try {
    await prepare();assert.equal(calls.length,0);assert.equal(state.rows.value.length,3)
    const row = state.rows.value[2],group = state.groups.value[0]
    state.edit(undefined,row);state.prepared({...row.configuration,parameters:{limit:85}},template)
    await flush()
    state.edit(group);state.prepared({...group.configuration,parameters:{limit:80}},template);await flush();await flush()
    assert.deepEqual(state.rows.value.map(row=>row.configuration.parameters.limit),[80,80,85])
    state.resetRow(row);assert.equal(row.configuration.parameters.limit,80);assert.equal(row.individual,false)
    state.edit(undefined,row);state.prepared({...row.configuration,parameters:{limit:85}},template)
    await flush()
    const slots = state.rows.value.map(row=>row.configuration.slot)
    await state.save(true)
    assert.deepEqual(state.rows.value.map(row=>row.status),['saved','activationFailed','saved'])
    const before = calls.length;await state.save(true)
    assert.equal(calls.length,before + 1);assert.equal(calls.at(-1).id,'config-b');assert.equal(calls.at(-1).state,'enabled')
    assert.deepEqual(state.rows.value.map(row=>row.configuration.slot),slots)
    assert.equal(state.completed.value,3)
  } finally {scope.stop()}
})

test('启用失败后仅保存保留停用状态，复用已保存身份且不重建成功项',async()=>{
  const calls=[]
  const api={byOwner:async()=>[],saveConfig:async value=>{
    calls.push(structuredClone(value))
    if(value.ownerId==='b' && value.state==='enabled')throw new Error('enable failed')
    return {...structuredClone(value),id:value.id || `config-${value.ownerId}`,revision:value.revision+1}
  }}
  const {scope,state,prepare}=setup(api)
  try {
    await prepare();await state.save(true)
    const row=state.rows.value.find(row=>row.context.ownerId==='b'),slot=row.configuration.slot
    assert.equal(row.status,'activationFailed');assert.equal(row.configuration.state,'disabled')
    const before=calls.length;await state.save(false)
    assert.deepEqual(calls.slice(before).map(value=>({id:value.id,state:value.state})),[{id:'config-b',state:'disabled'}])
    assert.equal(row.status,'saved');assert.equal(row.activate,false);assert.equal(row.configuration.slot,slot)
    assert.equal(state.completed.value,3)
  }finally{scope.stop()}
})

test('保存超时保留未知状态，经稳定slot读取完整配置核实，不重新新增',async()=>{
  const records = new Map();let writes = 0
  const api = {byOwner:async(_type,id)=>records.has(id) ? [records.get(id)] : [],getConfig:async id=>[...records.values()].find(row=>row.id === id),saveConfig:async value=>{
    writes++;const saved = {...structuredClone(value),id:`config-${value.ownerId}`,revision:1};records.set(value.ownerId,saved)
    if(value.ownerId === 'b')throw Object.assign(new Error('timeout'),{code:'ECONNABORTED'})
    return saved
  }}
  const {scope,state,prepare} = setup(api)
  try {
    await prepare();await state.save(false)
    const row = state.rows.value[1];assert.equal(row.status,'unknown')
    await state.save(false);assert.equal(writes,3)
    await state.reconcile(row);assert.equal(row.status,'saved');assert.equal(row.configuration.id,'config-b');assert.equal(writes,3)
  } finally {scope.stop()}
})

test('启用响应丢失先核实实际状态，确认前不重写，核实后沿用最新修订',async()=>{
  for (const committed of [true,false]) {
    const records=new Map();let writes=0,reads=0,timeout=true
    const api={byOwner:async()=>[],getConfig:async id=>{reads++;return [...records.values()].find(value=>value.id===id)},saveConfig:async value=>{
      writes++
      const previous=records.get(value.ownerId)
      if(previous && previous.revision!==value.revision)throw new Error('revision conflict')
      const saved={...structuredClone(value),id:value.id || `config-${value.ownerId}`,revision:value.revision+1}
      if(value.ownerId==='b' && value.state==='enabled' && timeout) {
        timeout=false
        if(committed)records.set(value.ownerId,saved)
        throw Object.assign(new Error('timeout'),{code:'ECONNABORTED'})
      }
      records.set(value.ownerId,saved);return saved
    }}
    const {scope,state,prepare}=setup(api)
    try {
      await prepare();await state.save(true)
      const row=state.rows.value[1],slot=row.configuration.slot
      assert.equal(row.status,'unknown');assert.equal(row.configuration.id,'config-b')
      assert.equal(state.remaining.value.length,1);assert.equal(state.pending.value.length,0)
      const before=writes
      await state.save(true);assert.equal(writes,before,'结果未确认时不自动重试启用')
      await state.reconcile(row)
      assert.equal(reads,1);assert.equal(writes,before)
      assert.equal(row.configuration.revision,committed?2:1)
      assert.equal(row.status,committed?'saved':'activationFailed')
      if(!committed){await state.save(true);assert.equal(writes,before+1);assert.equal(row.status,'saved')}
      assert.equal(row.configuration.slot,slot);assert.equal(state.completed.value,3)
      assert.equal(state.remaining.value.length,0)
    } finally {scope.stop()}
  }
})

test('继承和同模板配置默认跳过，撤权停止尚未发出的写入',async()=>{
  let writes = 0
  const api = {byOwner:async(_type,id)=>id === 'b' ? [{...config(),ownerId:'parent',scope:'children'}] : [],saveConfig:async value=>{writes++;return {...value,id:'saved',revision:1}}}
  const {scope,owner,state,prepare} = setup(api)
  try {
    await prepare();assert.equal(state.rows.value[1].status,'existing');assert.equal(state.rows.value[1].inherited,true)
    owner.value.editable = false;await state.save(true);assert.equal(writes,0)
  } finally {scope.stop()}
})

test('准备模式使用真实编辑器校验与固定修订，仅生成草稿，不调用保存',async()=>{
  const {useMetricEditor} = load('components/Metric/useMetricEditor.ts')
  const scope = effectScope();let writes = 0
  const api = {selectable:async()=>[],templateCategories:async()=>[],saveConfig:async()=>{writes++}}
  const draft = config()
  const editor = scope.run(()=>useMetricEditor(ref(context),ref(draft),ref(undefined),api,ref(template)))
  try {
    await flush();await flush()
    const prepared = editor.prepare()
    assert.equal(prepared.templateRevision,2);assert.equal(prepared.slot,draft.slot);assert.equal(writes,0)
    assert.equal(editor.selectedTemplate.value.id,template.id)
  } finally {scope.stop()}
})

test('类型配置保留相对目标，影响确认取消时不保存并保留编辑内容',async()=>{
  const {createConfig,metricDataTarget}=load('components/Metric/service.ts')
  const typeContext={ownerType:'equipment',ownerId:'',targetType:'equipment',targetId:'*',scope:'type',editable:true}
  const draft={...createConfig(typeContext),templateId:template.id,templateVersion:template.version,templateRevision:2}
  assert.equal(draft.scope,'type');assert.equal(draft.targetId,'*')
  assert.deepEqual(metricDataTarget({...draft,ownerType:'metricConfig',ownerId:'self'}, {ownerType:'equipment',ownerId:'real-1'}),{targetType:'equipment',targetId:'real-1'})
  const {useMetricEditor}=load('components/Metric/useMetricEditor.ts')
  const scope=effectScope();let writes=0,confirmations=0
  const editor=scope.run(()=>useMetricEditor(ref(typeContext),ref(draft),ref(undefined),{
    selectable:async()=>[],templateCategories:async()=>[],saveConfig:async()=>{writes++},
  },ref(template),async(config,activate)=>{confirmations++;assert.equal(config.scope,'type');assert.equal(activate,true);return false}))
  try {await flush();await editor.save(true);assert.equal(confirmations,1);assert.equal(writes,0);assert.equal(editor.saving.value,false);assert.equal(editor.draft.value.slot,draft.slot)}
  finally {scope.stop()}
})

test('未到达服务端的超时可以核实后按原slot重试，跳过项不执行',async()=>{
  let failed = false
  const writes = [],records = new Map()
  const api = {byOwner:async()=>[],saveConfig:async value=>{
    writes.push(structuredClone(value))
    if(value.ownerId === 'b' && !failed){failed = true;throw Object.assign(new Error('offline'),{code:'ERR_NETWORK'})}
    const saved = {...value,id:'saved-'+value.ownerId,revision:1};records.set(value.ownerId,saved);return saved
  }}
  const {scope,state,prepare} = setup(api)
  try {
    await prepare();state.rows.value[2].excluded = true
    await state.save(false);assert.equal(writes.length,2);assert.equal(state.rows.value[1].status,'unknown')
    const row = state.rows.value[1],slot = row.configuration.slot
    await state.reconcile(row);assert.equal(row.status,'unknown')
    row.status = 'ready';await state.save(false)
    assert.equal(row.status,'saved');assert.equal(writes.at(-1).slot,slot);assert.equal(records.size,2)
    assert.equal(state.dirty.value,false)
  } finally {scope.stop()}
})

test('选择模板立即生成字段草稿，单元格与选中填写不写接口，保护其他字段和单独调整',async()=>{
  const grid = {...template,inputDefinitions:[{id:'reading',name:'温度'}],
    parameterDefinitions:[{id:'limit',valueType:{type:'double'},expands:{editable:true}},
      {id:'alarm',valueType:{type:'boolean'},expands:{editable:true}},{id:'fixed',expands:{editable:false}}],parameters:{limit:8,alarm:true}}
  let writes = 0
  const api = {byOwner:async()=>[],saveConfig:async value=>{writes++;return {...value,id:'saved-'+value.ownerId,revision:1}}}
  const scope = effectScope(),state = scope.run(()=>useMetricBatch(ref(context),ref(undefined),key=>key,api))
  try {
    state.objects.value = ['a','b','c'].map(ownerId=>({ownerId,label:ownerId}))
    state.addTemplate({template:grid,revision:3});await flush();await flush()
    assert.equal(state.rows.value.length,3);assert.equal(state.incomplete.value,3)
    assert.deepEqual(state.rows.value.map(row=>row.configuration.templateRevision),[3,3,3])
    await state.save(false);assert.equal(writes,0)
    const [a,b,c] = state.rows.value,slots = state.rows.value.map(row=>row.configuration.slot)
    state.setParameter(b,'limit',12)
    state.fill([a,b],'parameter','limit',0,a.context,false,false)
    assert.equal(a.configuration.parameters.limit,0);assert.equal(b.configuration.parameters.limit,12)
    assert.equal(c.configuration.parameters.limit,undefined)
    state.fill([a,b],'parameter','alarm',false,a.context,false,false)
    assert.equal(a.configuration.parameters.alarm,false);assert.equal(b.configuration.parameters.alarm,false)
    state.setParameter(a,'fixed','cannot change');assert.equal(a.configuration.parameters.fixed,undefined)
    state.fill([b],'parameter','limit',10,a.context,false,true)
    assert.equal(b.configuration.parameters.limit,10);assert.equal(b.overrides.includes('parameter:limit'),false)
    const mapping = {kind:'property',thingType:'device',thingId:'a',id:'temperature'}
    state.fill([a,b],'input','reading',mapping,a.context,true,false)
    state.fill([c],'input','reading',mapping,a.context,false,false)
    await flush();await flush()
    assert.deepEqual(state.rows.value.map(row=>row.configuration.inputMappings.reading.thingId),['a','b','a'])
    assert.equal(state.incomplete.value,0);assert.equal(writes,0)
    state.resetRow(b)
    assert.deepEqual(b.configuration.parameters,{})
    assert.deepEqual(b.configuration.inputMappings,{})
    assert.equal(a.configuration.parameters.limit,0);assert.equal(a.configuration.inputMappings.reading.thingId,'a')
    assert.equal(writes,0,'恢复整行只修改草稿，统一填写和单独设置均被替换')
    state.objects.value.push({ownerId:'d',label:'d'});await flush();await flush()
    assert.deepEqual(state.rows.value.slice(0,3).map(row=>row.configuration.slot),slots)
    assert.equal(state.rows.value[0].configuration.parameters.limit,0)
    assert.equal(state.rows.value[3].configuration.inputMappings.reading,undefined)
  } finally {scope.stop()}
})

test('单元格来源关闭与撤权丢弃在途选择，复用原选择器的确认和取消',async()=>{
  const {useMetricBatchSource} = load('components/Metric/batch/useMetricBatchSource.ts')
  const selections = [];let finish,cancelled = 0
  const picker = Object.assign(()=>new Promise(resolve=>{finish = resolve}),{editor:{},cancel:()=>{cancelled++;finish(undefined)}})
  const props = reactive({context,input:{id:'reading'},template,picker,disabled:false})
  const scope = effectScope(),cell = scope.run(()=>useMetricBatchSource(props,value=>selections.push(value)))
  try {
    const pending = cell.choose();assert.equal(cell.open.value,true)
    props.disabled = true;await flush();await pending
    assert.equal(cell.open.value,false);assert.equal(cancelled,1);assert.deepEqual(selections,[])
    props.disabled = false;await flush()
    const next = cell.choose();finish({mapping:{kind:'property',id:'temperature'}});await next
    assert.equal(selections.length,1);assert.equal(cell.open.value,false)
  } finally {scope.stop()}
})
