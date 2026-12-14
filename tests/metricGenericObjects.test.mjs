import assert from 'node:assert/strict'
import test from 'node:test'
import {ref,effectScope} from 'vue'
import {resolve} from 'node:path'
import {createMetricLoader,flush,sourceRoot} from './helpers/metricRuntime.mjs'

let types=[]
const load=createMetricLoader({
  '@jetlinks-web/vite/dist/dynamic-remote':{dynamicRemoteManager:{}},
  '@jetlinks-web-core/utils/consts':{isSubApp:false},
  [resolve(sourceRoot,'components/Metric/api.ts')]:{loadMetricSubjectTypes:async()=>types},
})
const {moduleRegistry}=load('utils/module-registry.ts')
const {useMetricWorkspace}=load('components/Metric/workspace/useMetricWorkspace.ts')
const dimension=id=>({ownerType:id,label:id,navigator:{render(){}}})

test('业务主体目录提供原身份和语义名称，通用导航不需要专用维度',async()=>{
  moduleRegistry.clear()
  types=[{id:'machine',name:'产线对象',metricSource:{icon:'DatabaseOutlined'}}]
  const scope=effectScope()
  const view=scope.run(()=>useMetricWorkspace(ref('user'),ref({ownerType:'machine',ownerId:'one'}),ref(true),()=>{}))
  try{
    await flush()
    assert.equal(view.dimension.value.provider.ownerType,'machine')
    assert.equal(view.dimension.value.provider.label(),'产线对象')
    assert.equal(view.context.value,undefined,'目录不证明具体对象授权')
    view.confirmObject({ownerId:'one',label:'原业务名称'})
    assert.equal(view.context.value.ownerType,'machine')
    const provider=view.dimension.value.provider
    view.reloadDimensions();await flush()
    assert.equal(view.dimension.value.provider,provider,'声明组件不因重复发现重建')
    assert.equal(view.context.value,undefined,'重新发现后仍需确认对象')
  }finally{scope.stop()}
})

test('专用导航优先，停用、冲突和隐藏类型不回退为通用入口',async()=>{
  moduleRegistry.clear()
  const custom=dimension('custom')
  moduleRegistry.register('one',{metricDimensions:{custom,disabled:{...dimension('disabled'),available:()=>false},conflict:dimension('conflict')}})
  moduleRegistry.register('two',{metricDimensions:{conflict:dimension('conflict')}})
  types=['custom','disabled','conflict','plain'].map(id=>({id,name:id})).concat({id:'hidden',name:'Hidden',expands:{catalogVisible:false}})
  const scope=effectScope()
  const view=scope.run(()=>useMetricWorkspace(ref('user'),ref(),ref(true),()=>{}))
  try{
    await flush()
    assert.deepEqual(view.resources.value.dimensions.map(item=>item.provider.ownerType),['custom','plain'])
    assert.equal(view.resources.value.dimensions[0].provider,custom)
  }finally{scope.stop()}
})
