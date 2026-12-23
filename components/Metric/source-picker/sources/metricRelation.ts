import type { RelationSpec } from '@jetlinks-web-core/types/relation'
import { relationValue } from '@jetlinks-web-core/components/RelationSelector/path'

import type { MetricRelation, MetricRelationStep, ReferenceStep } from '../../types'

/** 最后一个引用之前的路径保持不变，之后的连续关系仍由公共关系选择器编辑。 */
export function editRelation(root:string, value?:MetricRelation) {
  const steps:MetricRelationStep[] = []
  let offset = 0
  for (let link=value?.related;link;link=link.next) {
    const {next,...step} = link
    steps.push(step)
    if (!('relation' in step)) offset = steps.length
  }
  const prefix = steps.slice(0,offset)
  const from = prefix.at(-1)?.objectType || root
  const endpoint = steps.at(-1)?.objectType || root
  function join(leading:MetricRelationStep[], suffix?:MetricRelationStep):MetricRelation {
    const related = leading.reduceRight<MetricRelationStep|undefined>((next,step)=>next ? {...step,next} : step,suffix)
    return related ? {objectType:root,related} : {objectType:root}
  }
  return {
    from,endpoint,
    prefix:prefix.map(step=>'relation' in step ? step.relation : step.options.reference.property),
    tail:steps.length > offset ? relationValue({key:'current',label:from,root:{objectType:from}},steps.slice(offset).filter(step=>'relation' in step)) : undefined,
    replace:(related?:RelationSpec)=>join(prefix,related),
    append:(reference:ReferenceStep)=>join(steps,reference),
    undo:()=>join(prefix.slice(0,-1)),
    canAppend:steps.length < 4,
  }
}
