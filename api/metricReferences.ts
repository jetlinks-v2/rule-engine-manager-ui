import { request } from '@jetlinks-web/core'
import { objectCapabilitiesApi } from '@jetlinks-web-core/object-capability/api'
import { objectMembers } from '@jetlinks-web-core/object-capability/metadata'
import { propertyReference } from '@jetlinks-web-core/object-capability/references'
import type { ReferenceStep } from '../components/Metric/types'

/** 只查询当前类型的模型，不枚举业务实例或读取属性值。 */
export async function loadMetricReferences(type:string) {
  const models = await objectCapabilitiesApi({request}).models(type)
  const options:{label:string;step:ReferenceStep}[] = []
  for (const member of objectMembers(type,models)) {
    const reference = propertyReference(member)
    if (!reference) continue
    const step = {objectType:reference.targetType,options:{reference:{providerId:member.ref.providerId,property:member.ref.id}}}
    options.push({label:`${member.sourceName} / ${member.name} → ${reference.targetType}`,step})
  }
  return options
}
