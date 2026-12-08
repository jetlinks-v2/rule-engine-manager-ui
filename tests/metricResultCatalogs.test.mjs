import assert from 'node:assert/strict'
import test from 'node:test'
import {h,ref,provide} from 'vue'
import {createI18n} from 'vue-i18n'
import {resolve} from 'node:path'
import {createMetricLoader,createMetricRenderer,flush,textContent,sourceRoot} from './helpers/metricRuntime.mjs'

test('结果视图共享当前语言的算法字段目录，关联视图复用宿主目录且不重复读取',async()=>{
  for(const inherited of [false,true]){
    const locale=ref('zh'),calls=[]
    const catalog=language=>[{name:'Statistics',configuration:{provider:'custom',providerVersion:'1',outputType:{type:'object',properties:[
      {id:'duration',name:language==='zh' ? '采样时长' : 'Sample duration',valueType:{type:'double',unit:'s'}},
    ]}}}]
    const calculators=ref(catalog(locale.value)),aggregations=ref([])
    const load=createMetricLoader({
      [resolve(sourceRoot,'components/Metric/extensions/registry.ts')]:{collectMetricResources:()=>({dimensions:[]})},
      [resolve(sourceRoot,'components/Metric/api.ts')]:{metricApi:{
      calculators:async()=>{calls.push(['calculators',locale.value]);return catalog(locale.value)},
      aggregations:async()=>{calls.push(['aggregations',locale.value]);return []},
    }}})
    const {metricCalculatorsKey,metricAggregationsKey}=load('components/Metric/calculatorContext.ts')
    const {useMetricResultView}=load('components/Metric/useMetricResultView.ts')
    const Display=load('components/Metric/template/formula/TemplateFormulaDisplay.vue').default
    const rule={id:'result',expression:"stats['duration'] / 60"}
    const template={id:'t',version:'1',name:'测试',inputDefinitions:[],parameterDefinitions:[],outputs:[],definitions:[rule,
      {id:'stats',name:'统计结果',calculator:{provider:'custom',providerVersion:'1',outputType:{type:'object'}}},
    ]}
    const before=JSON.stringify(template)
    const Result={setup(){
      useMetricResultView(ref([]),()=>{},locale)
      return()=>h(Display,{template,rule,expression:rule.expression})
    }}
    const {renderer,root}=createMetricRenderer(),app=renderer.createApp({setup(){
      if(inherited){provide(metricCalculatorsKey,calculators);provide(metricAggregationsKey,aggregations)}
      return()=>h(Result)
    }})
    app.use(createI18n({legacy:false,locale:'zh',missingWarn:false,fallbackWarn:false}));app.config.warnHandler=()=>{}
    try{
      app.mount(root);await flush()
      assert.match(textContent(root),/采样时长/);assert.doesNotMatch(textContent(root),/引用不可用/)
      assert.equal(calls.length,inherited ? 0 : 2)
      locale.value='en';if(inherited)calculators.value=catalog('en');await flush()
      assert.match(textContent(root),/Sample duration/);assert.doesNotMatch(textContent(root),/引用不可用/)
      assert.equal(calls.length,inherited ? 0 : 4)
      assert.equal(JSON.stringify(template),before,'字段目录只补充呈现，不改模板或引用')
    }finally{app.unmount()}
  }
})
