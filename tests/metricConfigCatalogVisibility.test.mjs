import assert from 'node:assert/strict'
import test from 'node:test'
import { h } from 'vue'
import { resolve } from 'node:path'
import { createMetricLoader, createMetricRenderer, textContent, sourceRoot, flush } from './helpers/metricRuntime.mjs'

const load = createMetricLoader({
  'vue-i18n':{useI18n:()=>({t:key=>key})},
  [resolve(sourceRoot,'components/Metric/template/TemplateOverview.vue')]:{__esModule:true,default:()=>null},
})
const Catalog = load('components/Metric/MetricConfigCatalog.vue').default

test('configuration catalog lists and searches business outputs without the facts companion', async () => {
  const template = {id:'online',version:1,name:'Online',inputDefinitions:[],definitions:[],outputs:[
    {metricId:'ratio',label:'Availability ratio'}, {metricId:'count',label:'Disconnection count'},
    {metricId:'duration',label:'Current duration'}, {metricId:'facts',label:'Hidden connection facts'},
  ],options:{presentation:{settings:{resultFactsOutput:'facts'}}}}
  const {renderer,root} = createMetricRenderer()
  const previousDocument = globalThis.document
  globalThis.document = { activeElement:null }
  try {
    renderer.render(h(Catalog,{templates:[{template}],categories:[]}),root)
    assert.match(textContent(root),/Availability ratio · Disconnection count · Current duration/)
    assert.doesNotMatch(textContent(root),/Hidden connection facts/)
    const find = (node,tag) => node.type===tag ? node : node.children?.map(child=>find(child,tag)).find(Boolean)
    const input = find(root,'input')
    input.props['onUpdate:modelValue']('Hidden connection facts')
    await flush()
    assert.doesNotMatch(textContent(root),/Availability ratio/)
    input.props['onUpdate:modelValue']('Disconnection count')
    await flush()
    assert.match(textContent(root),/Availability ratio/)
  } finally {renderer.render(null,root); globalThis.document = previousDocument}
})
