import {computed,type Ref} from 'vue'
import {metricApi} from '../api'
import {compareMetricPresentation} from '../featured'
import {metricCardContext,metricCardHistoryKey,metricCardKey,useMetricResultCards,type MetricResultCard} from '../useMetricResultCards'
import type {MetricApi,MetricObjectBindingView} from '../types'

export interface MetricBindingCard extends MetricResultCard {links:MetricObjectBindingView[]}
export const bindingResultKey=metricCardKey
export const bindingLocation=(link:MetricObjectBindingView)=>link.addedAt || (link.reference ? {type:link.reference.objectType,id:link.reference.objectId} : undefined)
export const bindingHistoryKey=metricCardHistoryKey
export const bindingSourceContext=metricCardContext

/** 关联补充维护身份；读数、目标隔离和实时更新复用结果层。 */
export function useMetricBindingResults(links:Ref<MetricObjectBindingView[]>,locale:Ref<string>,api:MetricApi=metricApi) {
  const sources=computed(()=>links.value.map(link=>({...link,location:bindingLocation(link)})))
  const results=useMetricResultCards(sources,locale,api)
  const cards=computed<MetricBindingCard[]>(()=>results.cards.value.map(card=>({...card,links:card.links.map(source=>source as MetricObjectBindingView)}))
    .sort((a,b)=>compareMetricPresentation(a.config || {id:a.key},b.config || {id:b.key})))
  return {...results,cards}
}
