import assert from 'node:assert/strict'
import test from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { resolve } from 'node:path'
import { defineComponent, h, reactive, ref } from 'vue'
import { createMetricLoader, createMetricRenderer, flush, walk, textContent, sourceRoot } from './helpers/metricRuntime.mjs'

const control = name=>defineComponent({inheritAttrs:false,setup:(_, {attrs,slots})=>()=>h(name,attrs,slots.default?.())})
const valueEditor = control('value-editor')
let dismiss
const surface = defineComponent({props:['open'],setup:(props,{slots})=>()=>h('surface',[
  slots.display?.({contentId:'test-field'}),props.open ? slots.default?.() : undefined,
])})
const load = createMetricLoader({
  'lodash-es':{isEqual:isDeepStrictEqual},
  'vue-i18n':{useI18n:()=>({t:key=>key,locale:ref('zh')})},
  '@jetlinks-web-core/components/InlineEditSurface':{InlineEditSurface:surface,useEditorDismiss:options=>{dismiss = options.dismiss}},
  [resolve(sourceRoot,'components/Metric/MetricParameterValue.vue')]:{default:valueEditor,__esModule:true},
  [resolve(sourceRoot,'components/Metric/batch/MetricBatchSourceCell.vue')]:{default:control('source-editor'),__esModule:true},
})
function mount(component,props) {
  const view = createMetricRenderer(), app = view.renderer.createApp({render:()=>h(component,props)})
  for (const name of ['a-button','a-select','a-checkbox','a-form','a-form-item','a-tooltip','a-tag','a-dropdown','a-menu','a-menu-item','AIcon']) app.component(name,control(name))
  app.component('a-table',defineComponent({inheritAttrs:false,setup:(_props,{attrs,slots})=>()=>h('table-control',attrs,
    (attrs['data-source'] || []).flatMap(record=>(attrs.columns || []).flatMap(column=>slots.bodyCell?.({record,column}) || [])))}))
  app.config.warnHandler = ()=>{}
  app.mount(view.root)
  return {...view,close:()=>app.unmount()}
}
const parameter = {id:'limit',name:'温度上限',valueType:{type:'double'},expands:{editable:true,defaultValue:9}}
const template = {id:'temperature',version:'1',name:'温度',inputDefinitions:[],parameterDefinitions:[parameter],parameters:{limit:8},outputs:[],definitions:[]}
const row = key=>({key,context:{ownerType:'device',ownerId:key,label:key,editable:true},template,status:'ready',
  configuration:{inputMappings:{},parameters:{}},individual:false})

test('参数取值区分空值、默认值与恢复默认，并保留0和false',()=>{
  const {effectiveParameterValue:value} = load('components/Metric/parameterPresentation.ts')
  assert.equal(value(parameter,{limit:null},{limit:8}),null)
  assert.equal(value(parameter,{limit:0},{limit:8}),0)
  assert.equal(value(parameter,{limit:false},{limit:8}),false)
  assert.equal(value(parameter,{},{limit:8}),8)
  assert.equal(value(parameter,{},{}),9)
})

test('新指标默认选中可配置对象，用户可取消、局部选择并重新全选',async t=>{
  const Table = load('components/Metric/batch/MetricBatchTable.vue').default
  const a=row('a'),b=row('b'),existing={...row('existing'),status:'existing'}
  const props=reactive({group:{key:'group',template,configuration:{}},rows:[a,b,existing],editable:row=>!row.excluded && row.status === 'ready',
    issues:()=>({}),busy:false,checking:false,started:false})
  const view=mount(Table,props);t.after(view.close)
  const selection=()=>walk(view.root,node=>node.type === 'table-control')[0].props['row-selection']
  assert.deepEqual(selection().selectedRowKeys,['a','b'])
  selection().onChange(['b']);await flush()
  props.rows.push(row('c'));await flush()
  assert.deepEqual(selection().selectedRowKeys,['b'])
  selection().onChange([]);await flush()
  walk(view.root,node=>node.type === 'a-button' && textContent(node) === 'batchSelectAll')[0].props.onClick();await flush()
  assert.deepEqual(selection().selectedRowKeys,['a','b','c'])
  props.rows[1].excluded=true;await flush()
  assert.deepEqual(selection().selectedRowKeys,['a','c'])
  props.rows=[props.rows[0]];await flush()
  assert.equal(selection(),undefined,'one object uses direct cells without another selection scope')
  assert.equal(walk(view.root,node=>node.props.class === 'batch-fill').length,0)
  props.rows.push(b);props.group.template={...template,parameterDefinitions:[]};await flush()
  assert.equal(selection(),undefined,'a template with no fillable fields does not expose batch inputs')
})

test('同字段排除其他对象或重渲染分组不重置尚未应用的统一填写值',async t=>{
  const Fill=load('components/Metric/batch/MetricBatchFill.vue').default
  const a=row('a'),b=row('b'),applied=[]
  const props=reactive({group:{key:'group',template,context:a.context},targets:[a,b],onApply:value=>applied.push(value)})
  const view=mount(Fill,props);t.after(view.close)
  const editor=()=>walk(view.root,node=>node.type === 'value-editor')[0]
  editor().props['onUpdate:modelValue'](10);await flush()
  props.group={...props.group};props.targets=[props.targets[0]];await flush()
  assert.equal(editor().props['model-value'],10)
  walk(view.root,node=>node.type === 'a-button' && node.props.type !== 'text')[0].props.onClick()
  assert.equal(applied[0].value,10)
  editor().props['onUpdate:modelValue'](null);await flush()
  props.group={...props.group};await flush()
  assert.equal(editor().props['model-value'],null)
})

test('已保存行区分启用、未启用和未知状态，不把保存当作启用',async t=>{
  const Table=load('components/Metric/batch/MetricBatchTable.vue').default
  const rows=['enabled','disabled',undefined].map((state,index)=>({...row(String(index)),status:'saved',configuration:{inputMappings:{},parameters:{},state}}))
  rows.push({...row('unknown'),status:'unknown'})
  const view=mount(Table,{group:{key:'group',template,configuration:{}},rows,editable:()=>false,issues:()=>({}),busy:false,checking:false,started:true});t.after(view.close)
  assert.deepEqual(walk(view.root,node=>node.type==='a-tag').map(textContent),['batchStatus_enabled','batchStatus_savedDisabled','batchStatus_saved','batchStatus_unknown'])
})

test('统一填写就近说明自身或固定来源，切换只改变本次填入方式',async t=>{
  const Fill=load('components/Metric/batch/MetricBatchFill.vue').default,a=row('a'),b=row('b'),applied=[]
  const mapping={kind:'property',thingType:'device',thingId:'a',id:'temperature'}
  a.configuration.inputMappings.reading=mapping
  const spec={...template,inputDefinitions:[{id:'reading',name:'温度'}],parameterDefinitions:[]}
  const view=mount(Fill,{group:{key:'group',template:spec,context:a.context},targets:[a,b],onApply:value=>applied.push(value)});t.after(view.close)
  const own=()=>walk(view.root,node=>node.type==='a-checkbox' && textContent(node)==='batchOwnSource')[0]
  assert.match(textContent(view.root),/batchOwnSourceHint/)
  own().props['onUpdate:checked'](false);await flush()
  assert.match(textContent(view.root),/batchFixedSourceHint/)
  walk(view.root,node=>node.type==='a-button' && node.props.type==='primary')[0].props.onClick()
  assert.equal(applied[0].own,false);assert.equal(applied[0].value.thingId,'a')
  assert.deepEqual(a.configuration.inputMappings.reading,mapping);assert.deepEqual(b.configuration.inputMappings,{})
})

test('待处理筛选保留待保存和待核实项，排除已保存与已跳过项',async t=>{
  const Table=load('components/Metric/batch/MetricBatchTable.vue').default
  const rows=['ready','failed','unknown','activationFailed','checking','saving','saved','existing'].map(status=>({...row(status),status}))
  rows.push({...row('excluded'),excluded:true})
  const view=mount(Table,{group:{key:'group',template,configuration:{}},rows,editable:()=>false,issues:()=>({reading:'missing'}),busy:false,checking:false,started:true});t.after(view.close)
  const table=()=>walk(view.root,node=>node.type==='table-control')[0]
  walk(view.root,node=>node.type==='a-select' && node.props['aria-label']==='batchFilterRows')[0].props['onUpdate:value']('issues')
  await flush()
  assert.deepEqual(table().props['data-source'].map(row=>row.key),['ready','failed','unknown','activationFailed','checking','saving'])
})

test('复杂参数普通收起保留到批次草稿，取消、Esc和撤权不接受本格编辑',async t=>{
  const Cell=load('components/Metric/batch/MetricBatchParameterCell.vue').default,changes=[]
  const props=reactive({parameter:{id:'options',valueType:{type:'object'}},modelValue:{tag:'原值'},disabled:false,
    'onUpdate:modelValue':value=>{props.modelValue=value;changes.push(value)}})
  const view=mount(Cell,props);t.after(view.close)
  const trigger=()=>walk(view.root,node=>node.type === 'a-button' && node.props.block !== undefined)[0]
  const editor=()=>walk(view.root,node=>node.type === 'value-editor')[0]
  const edit=async value=>{trigger().props.onClick();await flush();editor().props['onUpdate:modelValue']({tag:value});await flush()}
  await edit('外部收起');dismiss(false);await flush()
  assert.deepEqual(props.modelValue,{tag:'外部收起'})
  await edit('明确取消')
  walk(view.root,node=>node.type === 'a-button' && textContent(node) === 'cancel')[0].props.onClick();await flush()
  await edit('Esc取消');dismiss(true);await flush()
  assert.equal(changes.length,1)
  await edit('撤权');props.disabled=true;await flush();dismiss(false);await flush()
  assert.equal(changes.length,1)
})
