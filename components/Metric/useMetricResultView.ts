import {computed,inject,provide,ref,watch,type ComponentPublicInstance,type Ref} from 'vue'
import {metricHistoryKey,useMetricTrends,type MetricTrendTarget} from './useMetricTrends'
import {metricResultKey} from './service'
import {metricRecordingOutputIds} from './outputStorage'
import {tracksStateIntervals} from './stateIntervals'
import {metricFactsOutputId} from './resultSummary'
import {metricCardContext,metricCardHistoryKey,metricCardKey,type MetricResultCard} from './useMetricResultCards'
import {metricCalculatorsKey,metricAggregationsKey} from './calculatorContext'
import {useMetricCalculators,useMetricAggregations} from './useMetricCalculators'
import type {MetricLatest,MetricReference,MetricResultFrame} from './types'

/** 全部对象与关联结果共享详情、可见范围订阅和历史，配置ID始终保留真实值。 */
export function useMetricResultView(cards:Ref<MetricResultCard[]>,receiveResult:(id:string,frame:MetricResultFrame)=>void,locale:Readonly<Ref<string>>) {
  provide(metricCalculatorsKey,inject(metricCalculatorsKey,undefined) || useMetricCalculators(locale))
  provide(metricAggregationsKey,inject(metricAggregationsKey,undefined) || useMetricAggregations(locale))
  const parentHistory=inject(metricHistoryKey,undefined),interval=ref(1000)
  const selected=ref<MetricReference>()
  const selectedCard=computed(()=>selected.value && cards.value.find(card=>card.key===JSON.stringify([selected.value!.configId,selected.value!.outputId,selected.value!.targetType,selected.value!.targetId])))
  const selectedLatest=computed<MetricLatest|undefined>(()=>selected.value && selectedCard.value && !selectedCard.value.unavailable ? {
    configId:selected.value.configId,outputs:{...(selectedCard.value.value ? {[selected.value.outputId]:selectedCard.value.value} : {}),
      ...(selectedCard.value.resultFacts ? {[selectedCard.value.resultFacts.metricId]:selectedCard.value.resultFacts} : {})},runtime:selectedCard.value.runtime,
  } : undefined)
  const targets=computed(()=>{
    const targets=new Map<string,MetricTrendTarget>()
    for(const card of cards.value){
      if(!card.config || !card.template || !card.output || card.failed || card.unavailable)continue
      const reference=card.links[0].reference!,id=metricCardHistoryKey(card.links[0])
      let target=targets.get(id)
      if(!target){target={id,configId:reference.configId,key:metricResultKey(card.config,''),outputs:[],recordingOutputs:[],intervalOutputs:[],targetType:reference.targetType,targetId:reference.targetId};targets.set(id,target)}
      target.outputs.push(reference.outputId)
      const factsId=metricFactsOutputId(card.template)
      if(factsId && !target.outputs.includes(factsId))target.outputs.push(factsId)
      target.recordingOutputs!.push(...metricRecordingOutputIds([card.output],card.config.outputStorage || {}))
      if(tracksStateIntervals(card.template,reference.outputId))target.intervalOutputs!.push(reference.outputId)
    }
    return [...targets.values()].map(target=>({...target,key:JSON.stringify([target.key,target.outputs,target.recordingOutputs,target.intervalOutputs])}))
  })
  const selectedHistoryId=computed(()=>selected.value && JSON.stringify([selected.value.configId,selected.value.targetType,selected.value.targetId]))
  const selectedTrend=computed(()=>selected.value && selectedHistoryId.value ? {configId:selectedHistoryId.value,outputId:selected.value.outputId} : undefined)
  const trends=useMetricTrends(targets,selectedTrend,undefined,parentHistory,{interval,onFrame:receiveResult})
  provide(metricHistoryKey,{...trends,
    entries:computed(()=>selected.value && selectedHistoryId.value && trends.entries.value[selectedHistoryId.value] ? {[selected.value.configId]:trends.entries.value[selectedHistoryId.value]} : {}),
    refresh:()=>trends.refresh(selectedHistoryId.value),configurations:computed(()=>selectedCard.value?.config ? [selectedCard.value.config] : []),
    refreshLatest:async()=>{trends.refresh(selectedHistoryId.value)},
  })
  function observe(card:MetricResultCard,element:Element|ComponentPublicInstance|null){
    const root=element && ('$el' in element ? element.$el : element)
    trends.observe(metricCardHistoryKey(card.links[0]),root instanceof Element ? root : null,card.key)
  }
  watch(selectedCard,card=>{if(selected.value && (!card || card.unavailable || card.failed))selected.value=undefined})
  return {selected,selectedCard,selectedLatest,trends,interval,observe,sourceContext:metricCardContext}
}
