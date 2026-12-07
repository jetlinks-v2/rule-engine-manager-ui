import assert from 'node:assert/strict'
import test from 'node:test'
import {resolve} from 'node:path'
import {effectScope,ref} from 'vue'
import {createMetricLoader,flush,sourceRoot} from './helpers/metricRuntime.mjs'

function setup({owner={ownerType:'device',ownerId:'A',label:'设备A',editable:true},api={},objects=async()=>({data:[]})}={}) {
  const projections=[]
  const configurationApi={objects:async query=>{projections.push(query);return objects(query)},names:async()=>({data:[]})}
  const load=createMetricLoader({
    [resolve(sourceRoot,'components/Metric/api.ts')]:{metricApi:api},
    [resolve(sourceRoot,'components/Metric/configuration/api.ts')]:{configurationApi},
  })
  const scope=effectScope(),target=ref(owner),type=ref('device')
  const work=scope.run(()=>load('components/Metric/configuration/useConfigurationWorkbench.ts').useConfigurationWorkbench(
    ref([{id:'device',name:'设备'},{id:'space',name:'空间'}]),ref(true),ref('test'),type,target))
  return {work,target,type,projections,close:()=>scope.stop()}
}
const inherited={id:'default',name:'通信质量',ownerType:'metricConfig',ownerId:'default',targetType:'device',targetId:'*',scope:'type',state:'enabled',revision:1}

test('配置来源只在打开卡片时读取，挂载及切换类型不启动目录查询',async()=>{
  const view=setup()
  try{
    await flush();assert.equal(view.projections.length,0);assert.equal(view.work.typeLabel.value,'设备')
    view.type.value='space';await flush()
    assert.equal(view.work.typeLabel.value,'空间');assert.equal(view.projections.length,0)
  }finally{view.close()}
})

test('单个配置按精确对象ID读取，沿服务端投影保留继承来源与零值参数',async()=>{
  const source={configuration:inherited,manageable:false,settings:[{id:'limit',name:'阈值',value:0}]}
  const cell={key:'default',status:'inherited',current:[source],sources:[source],restricted:false}
  const view=setup({api:{resultTemplate:async()=>({name:'通信质量'})},
    objects:async query=>({data:[{id:query.objectId,name:'设备A',cells:[cell]}]})})
  try{
    await view.work.loadConfiguration(inherited)
    assert.deepEqual(view.projections,[{type:'device',objectId:'A',configurations:['default'],limit:1}])
    assert.equal(view.work.detail.value.cell.current[0].settings[0].value,0)
    assert.equal(view.work.detail.value.row.id,'A')
  }finally{view.close()}
})

test('切换对象或关闭后，迟到的配置响应不会重新打开旧详情',async()=>{
  let finish
  const old=new Promise(resolve=>{finish=resolve})
  let pending=old
  const view=setup({api:{resultTemplate:async()=>pending}})
  try{
    const request=view.work.loadConfiguration(inherited)
    view.target.value={ownerType:'device',ownerId:'B'}
    finish({name:'旧配置'});await request
    assert.equal(view.work.detail.value,undefined);assert.equal(view.work.error.value,'')
    pending=new Promise(resolve=>{finish=resolve})
    const closing=view.work.loadConfiguration(inherited)
    view.work.saved();finish({name:'已关闭的配置'});await closing
    assert.equal(view.work.detail.value,undefined);assert.equal(view.work.loading.value,false)
  }finally{view.close()}
})

test('受保护的继承配置保留安全名称，不显示参数或允许管理',async()=>{
  const view=setup({api:{resultTemplate:async()=>({name:'通信质量'})},objects:async()=>{throw {status:403}}})
  try{
    await view.work.loadConfiguration(inherited)
    const {cell}=view.work.detail.value
    assert.equal(cell.restricted,true);assert.deepEqual(cell.sources,[]);assert.deepEqual(cell.current,[])
  }finally{view.close()}
})

test('来源查询故障明确显示错误，不伪装成受限或缺失配置',async()=>{
  const view=setup({api:{resultTemplate:async()=>({name:'通信质量'})},objects:async()=>{throw new Error('source unavailable')}})
  try{
    await view.work.loadConfiguration(inherited)
    assert.equal(view.work.error.value,'source unavailable');assert.equal(view.work.detail.value,undefined)
  }finally{view.close()}
})
