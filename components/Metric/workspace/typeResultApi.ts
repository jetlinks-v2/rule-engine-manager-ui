import {objectCapabilitiesApi} from '@jetlinks-web-core/object-capability/api'
import type {RelationObjectData} from '@jetlinks-web-core/types/relation'
import type {MetricTemplate} from '../types'
import {matchesMetricSearch} from '../presentation'
import {metricVisibleOutputs} from '../resultSummary'
import {metricCardKey,type MetricResultSource} from '../useMetricResultCards'

const OBJECT_PAGE_SIZE=8
interface ObjectOutputs {items:Array<{configId:string;name:string;targetType:string;targetId:string;outputs?:unknown;template?:MetricTemplate}>;nextCursor?:string}
export interface TypeResultCursor {after?:string;objects?:RelationObjectData[];outputCursor?:string;objectExhausted?:boolean}
/** 一批最多发现8个对象；生效关系、授权和输出仍由本体对象命令决定。 */
export async function loadTypeResults(type:string,keyword:string,cursor:TypeResultCursor|undefined,signal:AbortSignal,api=objectCapabilitiesApi({})) {
  let objects=[...(cursor?.objects || [])],after=cursor?.after,outputCursor=cursor?.outputCursor
  let objectExhausted=cursor?.objectExhausted ?? false
  while(!signal.aborted){
    if(!objects.length){
      if(objectExhausted)return {items:[],cursor:{after,objects,outputCursor,objectExhausted},hasMore:false}
      const page=await api.queryObjects(type,{paging:true,pageIndex:0,pageSize:OBJECT_PAGE_SIZE,sorts:[{name:'id',order:'asc'}],
        terms:after ? [{column:'id',termType:'gt',value:after}] : []},signal)
      objects=page.data
      if(!objects.length)return {items:[],cursor:{after,objects,outputCursor,objectExhausted:true},hasMore:false}
      after=objects[objects.length-1].id
      objectExhausted=objects.length<OBJECT_PAGE_SIZE || typeof page.total==='number' && objects.length>=page.total
    }
    const items:MetricResultSource[]=[]
    while(objects.length && !signal.aborted){
      const object=objects[0]
      const response=await api.command({type,id:object.id},'metrics','QueryObjectMetricOutputs',{cursor:outputCursor},true,signal)
      const page=response[0] as ObjectOutputs|undefined
      if(!page || !Array.isArray(page.items))throw new Error('Invalid object metric catalog')
      for(const entry of page.items){
        if(entry.targetType!==type || !entry.targetId || entry.targetId==='*' || !matchesMetricSearch(keyword,entry.name,entry.template?.name,...(entry.template?.outputs || []).map(output=>output.label)))continue
        const outputIds=Array.isArray(entry.outputs)
          ? entry.outputs.filter(output=>typeof output==='string')
          : metricVisibleOutputs(entry.template).map(output=>output.metricId)
        const visibleOutputs=entry.template ? metricVisibleOutputs(entry.template) : undefined
        for(const outputId of outputIds){
          if(visibleOutputs && !visibleOutputs.some(output=>output.metricId===outputId))continue
          const source:MetricResultSource={id:'',reference:{configId:entry.configId,outputId,targetType:entry.targetType,targetId:entry.targetId},configName:entry.name,
            name:entry.targetId===object.id ? object.name : undefined}
          source.id=metricCardKey(source);items.push(source)
        }
      }
      if(page.nextCursor && page.nextCursor===outputCursor)throw new Error('Object metric cursor did not advance')
      outputCursor=page.nextCursor || undefined
      if(!outputCursor)objects.shift()
      if(items.length)break
    }
    if(items.length)return {items,cursor:{after,objects,outputCursor,objectExhausted},hasMore:Boolean(outputCursor || objects.length || !objectExhausted)}
    // 当前对象批次没有任何指标，继续查询下一批；只有对象目录耗尽才返回最终空态。
  }
  return {items:[],cursor:{after,objects,outputCursor,objectExhausted},hasMore:false}
}
