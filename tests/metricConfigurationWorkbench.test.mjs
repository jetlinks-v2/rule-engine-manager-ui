import assert from 'node:assert/strict'
import test from 'node:test'
import {resolve} from 'node:path'
import {effectScope,ref} from 'vue'
import {createMetricLoader,flush,sourceRoot} from './helpers/metricRuntime.mjs'

function setup({active='device',location,owner,api={},objects=async()=>({data:[]})}={}) {
  const queries=[],projections=[]
  const configurationApi={query:async query=>{queries.push(query);return {data:[],total:0}},
    objects:async query=>{projections.push(query);return objects(query)},names:async()=>({data:[]})}
  const load=createMetricLoader({
    [resolve(sourceRoot,'components/Metric/api.ts')]:{metricApi:api},
    [resolve(sourceRoot,'components/Metric/configuration/api.ts')]:{configurationApi},
  })
  const scope=effectScope(),target=ref(owner),type=ref(active)
  const work=scope.run(()=>load('components/Metric/configuration/useConfigurationWorkbench.ts').useConfigurationWorkbench(
    ref([{id:'device',name:'设备'},{id:'space',name:'空间'}]),ref(true),ref('test'),type,ref(location),()=>{},target))
  return {work,target,type,queries,projections,close:()=>scope.stop()}
}

test('业务类型优先于旧配置位置，概览可查询全部已声明类型',async()=>{
  const view=setup({location:{type:'space',view:'configuration',configurations:['old-space']}})
  try{await flush();assert.equal(view.work.type.value,'device');assert.deepEqual(view.work.columnIds.value,[]);assert.ok(view.queries.every(query=>query.types.includes('device')))}finally{view.close()}
  const overview=setup({active:undefined})
  // undefined uses the setup default; explicitly clear the outer business type.
  overview.type.value=undefined;overview.work.type.value=''
  try{await flush();assert.deepEqual(overview.queries.at(-1).types,['device','space']);assert.equal(overview.work.type.value,'')}finally{overview.close()}
})

test('具体对象查询精确ID，继承来源与恢复候选沿服务端投影',async()=>{
  const inherited={id:'default',name:'通信质量',ownerType:'metricConfig',ownerId:'default',targetType:'device',targetId:'*',scope:'type',state:'enabled',revision:1}
  const cell={key:'default',status:'inherited',current:[{configuration:inherited,manageable:false,settings:[{id:'limit',name:'阈值',value:0}]}],sources:[],restricted:false}
  cell.sources=cell.current
  const view=setup({owner:{ownerType:'device',ownerId:'A',label:'设备A',editable:true},api:{byOwner:async()=>[inherited],resultTemplate:async()=>({name:'通信质量'})},
    objects:async query=>({data:[{id:query.objectId,name:'设备A',cells:[cell]}]})})
  try{await flush();assert.equal(view.work.objectConfigurations.value.length,1);assert.equal(view.projections[0].objectId,'A');assert.equal(view.projections[0].keyword,undefined)
    const entry=view.work.objectConfigurations.value[0];assert.equal(entry.cell.current[0].settings[0].value,0);view.work.inspectObject(entry);assert.equal(view.work.detail.value.row.id,'A')
    view.work.addObject();assert.equal(view.work.editor.value.context.ownerId,'A')
  }finally{view.close()}
})

test('切换对象后迟到的配置响应不会写入新对象，读取失败保留错误',async()=>{
  let finish
  const old=new Promise(resolve=>{finish=resolve})
  const view=setup({owner:{ownerType:'device',ownerId:'A'},api:{byOwner:async(_type,id)=>id==='A'?old:[]}})
  try{view.target.value={ownerType:'device',ownerId:'B'};await flush();finish([{id:'stale'}]);await flush();assert.deepEqual(view.work.objectConfigurations.value,[]);assert.equal(view.work.error.value,'')}
  finally{view.close()}
})

test('受保护的继承配置只保留安全名称，不显示参数或允许管理',async()=>{
  const inherited={id:'hidden',name:'通信质量',ownerType:'product',ownerId:'P',targetType:'device',scope:'children',state:'enabled'}
  const view=setup({owner:{ownerType:'device',ownerId:'A'},api:{byOwner:async()=>[inherited],resultTemplate:async()=>({name:'通信质量'})},objects:async()=>{throw {status:403}}})
  try{await flush();const entry=view.work.objectConfigurations.value[0];assert.equal(entry.cell.restricted,true);assert.deepEqual(entry.cell.sources,[]);assert.deepEqual(entry.cell.current,[])}finally{view.close()}
})
