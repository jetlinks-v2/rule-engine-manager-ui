import type { MetricAggregatePoint,MetricAggregateGroup,MetricAggregateScope,MetricCollectionGroup,ReadOperation,AggregateViewOperation } from './types'

/** 同类型来源也可能属于不同统计范围，选择与偏好不能混用。 */
export const aggregateScopeKey=(scope:MetricAggregateScope)=>JSON.stringify([scope.kind,scope.memberType])

/** Authorized declarations remain visible without comparable stored rows; missing facts never become zero results. */
export function aggregateDirectory(records:MetricAggregateGroup[], directory:MetricCollectionGroup[]):MetricAggregateGroup[] {
  const result=[...records]
  for(const entry of directory) {
    if(!entry.cardId)continue
    const revision=entry.revision ?? 1
    const prefix=`${entry.templateId}:${entry.version}:${revision}:`
    const matches=records.filter(group=>group.templateId===entry.templateId && group.version===entry.version
      && group.revision===revision && group.cardId.startsWith(prefix+entry.cardId+':'))
    if(matches.some(group=>group.output.metricId===entry.output.metricId))continue
    const operations:ReadOperation[]=entry.output.persist===false || entry.output.latestOnly ? [] : entry.operations.filter(item=>item!=='collection' && item!=='ratio')
    result.push({id:'directory:'+entry.id,cardId:matches[0]?.cardId || 'directory:'+prefix+entry.cardId,
      templateId:entry.templateId,templateName:entry.templateName,version:entry.version,revision,
      output:entry.output,displaySettings:entry.displaySettings,stateLabels:entry.stateLabels,operations,
      defaultOperation:operations.includes(entry.policy?.defaultOperation!) ? entry.policy!.defaultOperation : operations[0] || 'collection',
      latest:{time:0,observed:0,valid:0,distribution:{}},points:[],availability:operations.length ? 'noRecords' : 'unsupported'})
  }
  return result
}

/** Keep template outputs together without merging different source/parameter/revision contributions. */
export function aggregateCards(groups:MetricAggregateGroup[]):Array<{id:string;groups:MetricAggregateGroup[]}> {
  const cards=new Map<string,MetricAggregateGroup[]>()
  for(const group of groups){const id=group.cardId || group.id;const entries=cards.get(id) || [];entries.push(group);cards.set(id,entries)}
  return [...cards].map(([id,groups])=>({id,groups}))
}

/** A bucket contains one latest sample per object; averaging must use valid objects, never report count. */
export function aggregateValue(point:MetricAggregatePoint,operation:AggregateViewOperation):number | undefined {
  if(!point.valid)return
  if(operation==='average')return point.sum===undefined || point.sum===null ? undefined : point.sum/point.valid
  if(operation==='min')return point.min ?? undefined
  if(operation==='max')return point.max ?? undefined
  if(operation==='sum')return point.sum ?? undefined
}

/** Exclude invalid and missing observations from the denominator; an empty bucket is not 0%. */
export function statePercentage(point:MetricAggregatePoint,key:string):number | undefined {
  return point.valid ? (point.distribution[key] || 0) / point.valid * 100 : undefined
}

/** A declared state absent from valid samples is 0%, not a missing observation. */
export function percentageStateKeys(group:MetricAggregateGroup,keys:string[]):string[] {
  return [...new Set([...(group.stateLabels || []).map(item=>String(item.value)),...keys])]
}

export function aggregateViewOperations(group:MetricAggregateGroup):AggregateViewOperation[] {
  return group.operations.flatMap(operation=>operation==='distribution' ? ['percentage','distribution'] : [operation])
}

export function aggregatePeriod(group:MetricAggregateGroup):MetricAggregatePoint {
  // Older servers return the buckets only. Never replace historical averages with a last reading.
  if(group.period)return group.period
  if(!group.points.length)return group.latest
  const result:MetricAggregatePoint={time:group.points[0].time,observed:0,valid:0,distribution:Object.create(null)}
  for(const point of group.points){
    result.observed+=point.observed;result.valid+=point.valid
    if(point.sum!=null)result.sum=(result.sum ?? 0)+point.sum
    if(point.min!=null)result.min=result.min==null ? point.min : Math.min(result.min,point.min)
    if(point.max!=null)result.max=result.max==null ? point.max : Math.max(result.max,point.max)
    for(const [key,count] of Object.entries(point.distribution))result.distribution[key]=(result.distribution[key] || 0)+count
  }
  return result
}

/** Distribution keys are strings; restore declared scalar types before resolving labels and icons. */
export function aggregateStateValue(group:MetricAggregateGroup,key:string):unknown {
  const declared=group.stateLabels?.find(item=>String(item.value)===key)
  if(declared)return declared.value
  return group.output.valueType==='boolean' && (key==='true' || key==='false') ? key==='true' : key
}
