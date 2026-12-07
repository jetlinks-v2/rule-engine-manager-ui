import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { startFixtureServer } from './server.mjs'

const moduleRoot = fileURLToPath(new URL('../..',import.meta.url)), uiRoot = resolve(moduleRoot,'../..')
const objects = [{id:'batch-a',name:'一号冷库'},{id:'batch-b',name:'二号冷库'},{id:'batch-c',name:'三号冷库'}]
const template = {id:'batch-temperature',version:'1',name:'冷库温度',inputDefinitions:[{id:'reading',name:'同一设备与采集口径的冷库温度',valueType:{type:'double',unit:'°C'}}],
  parameterDefinitions:[{id:'limit',name:'温度上限',valueType:{type:'double',unit:'°C'},expands:{editable:true}},
    {id:'notify',name:'通知',valueType:{type:'boolean'},expands:{editable:true}},
    {id:'options',name:'记录选项',valueType:{type:'object',properties:[{id:'tag',name:'标记',valueType:{type:'string'}}]},expands:{editable:true}}],parameters:{limit:8,notify:false,options:{tag:'冷库'}},
  definitions:[],outputs:[{metricId:'temperature',label:'温度',valueType:'double',unit:'°C'}]}
const configurations = new Map(), writes = [], requests = []
let failSecond = true
const backend = {async handle(method,path,body){
  requests.push({method,path})
  if(path === '/fixture/results')return {writes,configurations:[...configurations.values()],requests}
  if(path === '/metric/configs/templates')return [{id:template.id,name:template.name,released:true,available:true,revision:1,template}]
  if(path.includes('/categories') || path.includes('/builtin/') || path.endsWith('/capabilities'))return []
  if(path === '/metric/configs/sources/types')return [{id:'device',name:'设备'}]
  if(path.endsWith('/_query') && path.includes('/sources/objects/')){
    const filtered = objects.filter(object=>(body.terms || []).every(term=>term.column !== 'name' || object.name.includes(String(term.value).replaceAll('%',''))))
    return {data:filtered,total:filtered.length}
  }
  if(path.endsWith('/metadata'))return {properties:[{id:'temperature',name:'冷库温度',valueType:{type:'double',unit:'°C'}}],events:[]}
  if(path.includes('/sources/objects/device/'))return objects.find(object=>path.endsWith('/'+object.id))
  if(path.startsWith('/metric/configs/owner/'))return [...configurations.values()].filter(config=>path.endsWith('/'+config.ownerId))
  if(path.endsWith('/template'))return template
  if(path.startsWith('/metric/configs/') && method === 'GET')return configurations.get(path.split('/').at(-1))
  if(path === '/metric/configs' && method === 'POST'){
    writes.push(structuredClone(body))
    if(body.ownerId === 'batch-b' && failSecond){failSecond = false;throw new Error('二号冷库暂时保存失败，请重试')}
    const saved = {...body,id:body.id || `config-${body.ownerId}-${body.slot}`,revision:body.revision + 1}
    configurations.set(saved.id,saved);return saved
  }
  if(path.includes('/functions') || path.includes('/dictionary'))return []
  throw new Error(`未声明的验证接口 ${method} ${path}`)
}}
const host = await startFixtureServer(uiRoot,moduleRoot,{entry:'metric-batch-entry.js',fixtureBackend:backend})
console.log('METRIC_BATCH_URL='+host.url)
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await host.server.close();process.exit()})
