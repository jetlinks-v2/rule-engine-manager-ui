import assert from 'node:assert/strict'
import test from 'node:test'
import { defineComponent, h } from 'vue'
import { resolve } from 'node:path'
import { createMetricLoader, createMetricRenderer, sourceRoot } from './helpers/metricRuntime.mjs'

test('generic metric navigation uses core with the metric owner query and preserves the selection origin',async t=>{
 let navigator
 const calls=[],events=[]
 const Core=defineComponent({props:['type','value','source'],emits:['select','resolve'],setup(props,{emit}){navigator={props,emit};return()=>h('nav')}})
 const load=createMetricLoader({
  '@jetlinks-web-core/components/ObjectNavigator':{__esModule:true,default:Core},
  [resolve(sourceRoot,'api/metricBusinessSources.ts')]:{queryMetricNavigationObjects:async(...args)=>{calls.push(args);return {data:[{id:'pump-room',name:'消防泵房'}],total:1}}},
 })
 const {renderer,root}=createMetricRenderer()
 const app=renderer.createApp(load('components/Metric/workspace/ObjectMetricNavigator.vue').default,{objectType:'facility',selectedId:'pump-room',onSelect:(...args)=>events.push(args)})
 app.mount(root);t.after(()=>app.unmount())
 assert.deepEqual(navigator.props.value,{type:'facility',id:'pump-room'})
 const query={pageIndex:0,pageSize:20,terms:[{column:'id',termType:'eq',value:'pump-room'}]},signal=new AbortController().signal
 await navigator.props.source.query(query,signal)
 assert.deepEqual(calls, [['facility',query,signal]])
 navigator.emit('resolve',{status:'pending',reference:{type:'facility',id:'pump-room'}})
 assert.equal(events.length,0)
 navigator.emit('resolve',{status:'ready',reference:{type:'facility',id:'pump-room',name:'消防泵房'}})
 assert.deepEqual(events.at(-1),[{ownerId:'pump-room',label:'消防泵房'},'validation'])
 navigator.emit('select',{type:'facility',id:'pump-room',name:'消防泵房'})
 assert.deepEqual(events.at(-1),[{ownerId:'pump-room',label:'消防泵房'},'user'])
 navigator.emit('resolve',{status:'error',reference:{type:'facility',id:'pump-room'}})
 assert.deepEqual(events.at(-1),[undefined,'validation'])
})
