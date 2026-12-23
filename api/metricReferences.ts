import { request } from '@jetlinks-web/core'
import { relationApi } from '@jetlinks-web-core/api/relations'
import { objectCapabilitiesApi } from '@jetlinks-web-core/object-capability/api'
import { objectMembers } from '@jetlinks-web-core/object-capability/metadata'
import { defaultNavigationReference, propertyReference } from '@jetlinks-web-core/object-capability/references'
import { relationInfoStep, relationName, relationStepKey } from '@jetlinks-web-core/components/RelationSelector/path'
import type { MetricRelationStep, ReferenceStep } from '../components/Metric/types'

const api = objectCapabilitiesApi({request})

/** 只查询当前类型的模型，不枚举业务实例或读取属性值。 */
async function members(type:string) {
  const providers=await api.models(type)
  return {type,items:objectMembers(type,providers),complete:providers.every(provider=>provider.status!=='unavailable')}
}

export async function loadMetricReferences(type:string) {
  return referenceOptions(await members(type))
}

function referenceOptions({type,items,complete}:Awaited<ReturnType<typeof members>>) {
  const options:{label:string;source:string;step:ReferenceStep;preferred:boolean}[] = []
  const defaults=new Map<string,ReturnType<typeof defaultNavigationReference>>()
  const names = new Set<string>(), repeated = new Set<string>()
  for (const member of items) {
    const reference = propertyReference(member)
    if (!reference) continue
    const step = {objectType:reference.targetType,options:{reference:{providerId:member.ref.providerId,property:member.ref.id}}}
    if (names.has(member.name)) repeated.add(member.name)
    names.add(member.name)
    if (complete && !defaults.has(step.objectType)) {
      defaults.set(step.objectType,defaultNavigationReference(type,step.objectType,items))
    }
    options.push({label:member.name,source:member.sourceName,step,preferred:defaults.get(step.objectType)===member})
  }
  return options.map(({label,source,step,preferred})=>({label:repeated.has(label) ? `${source} / ${label}` : label,step,preferred}))
}

/** 同一次回显共享类型目录。显示信息不可用时仍保留绑定，由来源校验决定能否读取。 */
export function metricPathCatalog() {
  const relations = new Map<string,ReturnType<typeof relationApi.relations>>()
  const models = new Map<string,ReturnType<typeof members>>()
  let types:ReturnType<typeof relationApi.types> | undefined
  function model(type:string) {
    if (!models.has(type)) models.set(type,members(type))
    return models.get(type)!
  }
  async function typeName(type:string) {
    const item = (await (types ??= relationApi.types())).find(item=>item.id===type)
    return item?.i18nName || item?.name
  }
  async function stepName(from:string, step:MetricRelationStep) {
    if ('relation' in step) {
      if (!relations.has(from)) relations.set(from,relationApi.relations(from))
      const [items,target] = await Promise.all([relations.get(from)!,typeName(step.objectType)])
      const key = relationStepKey(step)
      const match = items.find(item=>relationStepKey(relationInfoStep(item))===key)
      if (!match) return
      const name = relationName(match)
      return target && !name.includes(target) ? `${name} ${target}` : name
    }
    const reference = step.options?.reference
    if (!reference) return
    const {providerId,property} = reference
    const choice=referenceOptions(await model(from)).find(({step:item})=>item.objectType===step.objectType
      && item.options.reference.providerId===providerId && item.options.reference.property===property)
    return choice?.preferred ? await typeName(step.objectType) || choice.label : choice?.label
  }
  async function path(root:string, steps:MetricRelationStep[]) {
    const names = await Promise.all(steps.map((step,i)=>stepName(i ? steps[i-1].objectType : root,step)))
    return names.every(Boolean) ? names.join(' → ') : undefined
  }
  async function queryDetail(type:string, config:Record<string,unknown>) {
    const parameters = config.parameters as Record<string,unknown> | undefined
    if (!parameters || !Object.values(parameters).some(value=>typeof value==='number')) return
    const query = (await model(type)).items.find(item=>item.ref.kind==='query' && item.ref.providerId===config.providerId && item.ref.id===config.commandId)
    if (!query || !('inputs' in query.metadata)) return
    return query.metadata.inputs?.filter(input=>input.name && typeof parameters[input.id]==='number')
      .map(input=>`${input.name} ${parameters[input.id]}`).join(' · ')
  }
  return {path,typeName,queryDetail}
}
