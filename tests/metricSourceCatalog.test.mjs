import assert from 'node:assert/strict'
import test from 'node:test'
import { createMetricLoader } from './helpers/metricRuntime.mjs'
const {sourceTree,sourceTreeKey,sourceTreeSelectedKey,sourceTreeSearchText,sourceMethodDescription,sourceItems,sourceGroups,propertyMethod}=createMetricLoader()('components/Metric/source-picker/sources/catalog.ts')

test('tree keeps metadata field IDs and declared nesting, never splits display labels or literal ID punctuation',()=>{
  const methods=[propertyMethod({id:'telemetry',name:'Telemetry / source',group:'Declared / group',valueType:{type:'object',properties:[
    {id:'motor.rpm',name:'Motor / RPM',valueType:{type:'object',properties:[{id:'a/b',name:'Speed',valueType:{type:'double',unit:'rpm'}}]}},
    {id:'samples',name:'Samples',valueType:{type:'array',elementType:{type:'double'}}},
  ]}})]
  const items=sourceItems(methods)
  const tree=sourceTree(sourceGroups(items,'',[],true,''),schema=>schema.type==='double')
  assert.equal(tree.length,1);assert.equal(tree[0].title,'Declared / group')
  const root=tree[0].children[0]
  assert.equal(root.title,'Telemetry / source');assert.equal(root.selectable,false)
  assert.equal(root.children[0].title,'Motor / RPM')
  const speed=root.children[0].children[0]
  assert.deepEqual(speed.fieldPath,['motor.rpm','a/b'])
  assert.equal(speed.key,sourceTreeKey(items[0].key,['motor.rpm','a/b']))
  assert.equal(speed.selectable,true)
  assert.equal(root.children.length,1,'incompatible leaves are removed while their required ancestors remain')
  assert.equal(speed.unit,'rpm')
  assert.match(sourceTreeSearchText(speed),/motor.rpm a\/b/)
  const declared=sourceTree(sourceGroups(items,'',[],true,''),()=>true)
  assert.equal(declared[0].children[0].children[1].children,undefined,'arrays are not silently expanded')
})

test('query output hierarchy uses its root schema and does not repeat flattened capability fields',()=>{
  const capability={id:'forecast/query',reference:{provider:'objects',sourceType:'query',configuration:{}}}
  const root={key:'query:$',kind:'businessQuery',id:capability.id,name:'Forecast',group:'Forecast',capability,valuePath:'$',capabilities:['current'],valueType:{type:'object',properties:[{id:'rain',name:'Rain',valueType:{type:'double'}}]}}
  const flat={...root,key:'query:rain',name:'Rain',valuePath:'rain',valueType:{type:'double'}}
  const tree=sourceTree(sourceGroups(sourceItems([root,flat]),'',[],true,''),schema=>schema.type==='double')
  assert.equal(tree.length,1)
  assert.equal(tree[0].title,'Forecast')
  assert.equal(tree[0].item.key,'query:$','equal singleton group is not repeated')
  assert.equal(tree[0].children.length,1)
  const leaf=tree[0].children[0]
  assert.deepEqual(leaf.fieldPath,['rain'])
  assert.equal(sourceTreeSelectedKey(tree,'query:rain',[]),leaf.key)
  assert.equal(sourceTreeSelectedKey(tree,'query:$',['rain']),leaf.key)
})


test('only an exactly identical singleton group is unwrapped; distinct groups and multiple sources remain',()=>{
  const item=sourceItems([propertyMethod({id:'rain',name:'Rain',group:'Rain',valueType:{type:'double'}})])[0]
  const single=sourceTree([{name:'Rain',items:[item]}],()=>true)
  assert.equal(single[0].item,item)
  assert.equal(single[0].key,sourceTreeKey(item.key))
  const distinct=sourceTree([{name:'Weather',items:[item]}],()=>true)
  assert.equal(distinct[0].title,'Weather');assert.equal(distinct[0].selectable,false)
  assert.equal(distinct[0].children[0].item,item)
  const other={...item,key:'other',name:'Snow'}
  const multiple=sourceTree([{name:'Rain',items:[item,other]}],()=>true)
  assert.equal(multiple[0].children.length,2)
})

test('selection descriptions omit fallback IDs and names but retain explanatory text',()=>{
  const method={id:'provider/query',name:'Read forecast',command:{id:'forecastAt'},capability:{metadata:{id:'forecastAt'},reference:{configuration:{commandId:'forecastAt'}}}}
  for(const description of ['forecastAt','provider/query','Read forecast',' forecastAt '])
    assert.equal(sourceMethodDescription({...method,description}),undefined)
  assert.equal(sourceMethodDescription({...method,description:'Reads the forecast for the requested time.'}),'Reads the forecast for the requested time.')
})
