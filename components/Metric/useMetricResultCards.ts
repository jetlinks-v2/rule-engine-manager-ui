import {isEqual} from 'lodash-es'
import {computed,watch,type Ref} from 'vue'
import {useDiagnosticQuery} from '@jetlinks-web-core/hooks/useDiagnosticQuery'
import { metricApi } from './api'
import {collectMetricResources} from './extensions/registry'
import {metricOutputName} from './presentation'
import {localizedTemplate} from './template/text'
import { metricValueMatches, newerMetricValue } from './service'
import {metricResultFacts,metricVisibleOutputs} from './resultSummary'
import type {MetricApi,MetricConfig,MetricContext,MetricLatest,MetricReference,MetricResultFrame,MetricTemplate,MetricTemplateOutput,MetricValue} from './types'

export interface MetricResultSource {
  id:string; reference?:MetricReference & {targetType:string;targetId:string}; configName?:string; unavailable?:boolean
  location?:{type:string;id:string}; name?:string
}
export interface MetricResultCard {
  key:string; links:MetricResultSource[]; title:string; source?:string; locations:Record<string,string>
  config?:MetricConfig; template?:MetricTemplate; output?:MetricTemplateOutput; value?:MetricValue; resultFacts?:MetricValue
  runtime?:MetricLatest['runtime']; unavailable?:boolean; failed?:boolean
}
export const metricCardKey=(link:MetricResultSource)=>link.reference ? JSON.stringify([link.reference.configId,link.reference.outputId,link.reference.targetType,link.reference.targetId]) : `unavailable:${link.id}`
/** 同一配置可在多个实际对象上运行；历史批次按真实目标隔离。 */
export const metricCardHistoryKey=(link:MetricResultSource)=>JSON.stringify([link.reference?.configId,link.reference?.targetType,link.reference?.targetId])
/** 仅合并当前列表已授权的同一配置、同一实际目标输出；展示层再判断是否同轮。 */
export function metricCardRelatedResults(cards: MetricResultCard[]): Record<string, MetricValue> {
  const group = cards[0] && metricCardHistoryKey(cards[0].links[0])
  const outputs: Record<string, MetricValue> = Object.create(null)
  for (const { links, config, output, value, unavailable, failed } of cards) {
    const link = links[0], target = link?.reference
    if (!target || metricCardHistoryKey(link) !== group || link.unavailable || unavailable || failed
      || !config || !output || !value || !metricValueMatches(config, target, value)) continue
    outputs[output.metricId] = value
  }
  return outputs
}
export function metricCardContext(card:MetricResultCard):MetricContext {
  const source=card.links[0].reference
  return {ownerType:source?.targetType || '',ownerId:source?.targetId || '',targetType:source?.targetType,targetId:source?.targetId,label:card.source,editable:false}
}
const targetKey=(link:MetricResultSource)=>JSON.stringify([link.reference?.targetType,link.reference?.targetId])

/** 一页内复用配置、模板和名称；同一输出经多个添加位置只展示一次。授权结果只活在当前查询。 */
export function useMetricResultCards(links:Ref<MetricResultSource[]>,locale:Ref<string>,api:MetricApi=metricApi) {
  const query=useDiagnosticQuery<MetricResultCard[]>()
  let identity=''
  async function refresh(mode:'all'|'changed'|'failed'='all'){
    const snapshot=[...links.value],language=locale.value,previous=new Map(query.data.value?.map(card=>[card.key,card]))
    const nextIdentity=JSON.stringify(snapshot.map(link=>[link.id,metricCardKey(link),link.location,!!link.unavailable]))
    // 同一批关系刷新时保留布局；对象、来源或授权占位改变时立即清掉旧值。
    const retainData=mode!=='all' || identity===nextIdentity
    identity=nextIdentity
    await query.run(async signal=>{
      const cards=new Map<string,MetricResultCard>(),targets=new Map<string,MetricResultSource[]>()
      const publish=()=>{
        if(!api.watchResults || signal.aborted)return
        const current=new Map(query.data.value?.map(card=>[card.key,card]))
        query.data.value=[...cards.values()].map(card=>{
          const before=current.get(card.key)
          if(card===previous.get(card.key))return before || card
          return {...card,...(before?.value && card.config && metricValueMatches(card.config,card.links[0].reference,before.value)
            ? {value:card.value ? newerMetricValue(before.value,card.value) : before.value,runtime:before.runtime || card.runtime} : {}),
            ...(before?.resultFacts && card.config && metricValueMatches(card.config,card.links[0].reference,before.resultFacts)
              ? {resultFacts:card.resultFacts ? newerMetricValue(before.resultFacts,card.resultFacts) : before.resultFacts} : {})}
        })
      }
      for(const link of snapshot){
        const key=metricCardKey(link),card=cards.get(key)
        if(mode==='failed'){
          const old=previous.get(key)
          if(old && !old.failed){cards.set(key,old);continue}
        }
        if(card)card.links.push(link)
        else cards.set(key,{key,links:[link],title:link.configName || '',source:link.name,locations:{},unavailable:link.unavailable || !link.reference})
        if(!link.reference || link.unavailable)continue
        const target=targetKey(link);targets.set(target,[...(targets.get(target)||[]),link])
      }
      // 只保留本次仍可见、来源和授权投影均未变的卡片。显式刷新、配置变化仍走正常重读。
      if(mode==='changed')for(const [key,card] of cards){
        const old=previous.get(key)
        if(old?.config && !old.failed && !old.unavailable && isEqual(old.links,card.links))cards.set(key,old)
      }
      publish()
      const jobs=[...targets.values()]
      const names=new Map<string,Set<string>>()
      await Promise.all(Array.from({length:Math.min(4,jobs.length)},async()=>{
        while(jobs.length && !signal.aborted){
          const group=jobs.shift()!,target={targetType:group[0].reference!.targetType,targetId:group[0].reference!.targetId}
          const ids=[...new Set(group.map(link=>link.reference!.configId))]
          const latest=new Map<string,MetricLatest>();let readFailed=false
          for(let offset=0;!api.watchResults && offset<ids.length;offset+=128){
            try{for(const item of await api.latest(ids.slice(offset,offset+128),target))latest.set(item.configId,item)}catch{readFailed=true}
          }
          for(const id of ids){
            if(signal.aborted)return
            const matching=[...cards.values()].filter(card=>card!==previous.get(card.key)
              && card.links[0].reference?.configId===id && targetKey(card.links[0])===targetKey(group[0]))
            if(!matching.length)continue
            const value=latest.get(id)
            if(readFailed || !api.watchResults && (!value || value.inaccessible)){for(const card of matching){card.failed=readFailed;card.unavailable=!readFailed};continue}
            try{
              const [config,raw]=await Promise.all([api.getResultConfig(id,target),api.resultTemplate(id,target)])
              if(signal.aborted)return
              const template=localizedTemplate(raw,language)
              for(const card of matching){
                const output=metricVisibleOutputs(template).find(output=>output.metricId===card.links[0].reference!.outputId)
                if(!output){card.unavailable=true;continue}
                const facts=metricResultFacts(template,value?.outputs)
                Object.assign(card,{config,template,output,value:value?.outputs[output.metricId],resultFacts:facts && metricValueMatches(config,target,facts) ? facts : undefined,runtime:value?.runtime,
                  title:metricOutputName(output,template)})
                const before=previous.get(card.key)?.value
                if(before && metricValueMatches(config,target,before))card.value=card.value ? newerMetricValue(before,card.value) : before
                for(const link of card.links)for(const object of [{type:link.reference!.targetType,id:link.reference!.targetId},link.location]){
                  if(!object)continue
                  const {type,id}=object
                  const set=names.get(type)||new Set<string>();set.add(id);names.set(type,set)
                }
              }
            }catch{for(const card of matching)card.failed=true}
            publish()
          }
        }
      }))
      const resolved=new Map<string,string>()
      for(const [type,ids] of names){
        if(signal.aborted)return []
        const provider=collectMetricResources().dimensions.find(item=>item.provider.ownerType===type)?.provider
        if(!provider?.resolveObjects)continue
        const batch=[...ids]
        for(let offset=0;offset<batch.length && !signal.aborted;offset+=128){
          try{for(const object of await provider.resolveObjects(batch.slice(offset,offset+128)))resolved.set(JSON.stringify([type,object.ownerId]),object.label)}catch{/* 名称失败不影响已授权结果。 */}
        }
      }
      for(const card of cards.values()){
        if(card===previous.get(card.key))continue
        if(card.unavailable || card.failed){card.title='';card.source=undefined;continue}
        const source=card.links[0].reference!
        card.source=resolved.get(JSON.stringify([source.targetType,source.targetId])) || card.source
        for(const link of card.links){const location=link.location;card.locations[link.id]=resolved.get(JSON.stringify([location?.type,location?.id])) || ''}
      }
      publish()
      return api.watchResults ? query.data.value || [] : [...cards.values()]
    },true,{retainData})
  }
  function receiveResult(id:string,frame:MetricResultFrame){
    if(frame.kind==='changed'){void refresh();return}
    query.data.value=query.data.value?.map(card=>{
      if(metricCardHistoryKey(card.links[0])!==id || !card.config || !card.output)return card
      if(frame.kind==='reset' || frame.kind==='inaccessible')return {...card,value:undefined,resultFacts:undefined,runtime:undefined,unavailable:frame.kind==='inaccessible',...(frame.kind==='inaccessible' ? {title:'',source:undefined,locations:{},config:undefined,template:undefined,output:undefined} : {})}
      if(frame.kind!=='latest' || !frame.latest)return card
      const value=frame.latest.outputs[card.output.metricId]
      const accepted=value && metricValueMatches(card.config,card.links[0].reference,value)
      const facts=metricResultFacts(card.template,frame.latest.outputs)
      if(frame.latest.inaccessible)return {...card,title:'',source:undefined,locations:{},config:undefined,template:undefined,output:undefined,value:undefined,resultFacts:undefined,runtime:undefined,unavailable:true}
      return {...card,unavailable:false,value:accepted ? newerMetricValue(card.value,value) : card.value,
        resultFacts:facts && metricValueMatches(card.config,card.links[0].reference,facts) ? newerMetricValue(card.resultFacts,facts) : card.resultFacts,runtime:frame.latest.runtime || card.runtime}
    })
  }
  watch([links,locale],([next,language],[before,previousLanguage])=>{
    const appended=before?.length && next.length>before.length && before.every((source,index)=>source===next[index])
    const reuse=language===previousLanguage && !!before?.length && (!!appended || !!api.watchResults && !isEqual(next,before))
    void refresh(reuse ? 'changed' : 'all')
  },{immediate:true})
  const cards=computed(()=>query.data.value || [])
  function retryFailed(){
    if(query.state.value.status==='ready' && cards.value.some(card=>card.failed))void refresh('failed')
  }
  return {query,cards,refresh:()=>refresh(),retryFailed,receiveResult}
}
