import { isEqual } from 'lodash-es'
import { copy, createConfig } from '../service'
import type { MetricConfig, MetricContext, MetricInputMapping, MetricObjectSelection, MetricSourceDescription, MetricTemplate } from '../types'

export interface MetricBatchGroup {
  key:string; configuration:MetricConfig; template:MetricTemplate; context:MetricContext; ownInputs:string[]
}
export interface MetricBatchFillRequest {kind:'input'|'parameter';id:string;value:unknown;source:MetricContext;own:boolean;overwrite:boolean}
export type MetricBatchStatus = 'checking'|'ready'|'existing'|'saving'|'saved'|'failed'|'activationFailed'|'unknown'
export interface MetricBatchRow {
  key:string; groupKey:string; context:MetricContext; configuration:MetricConfig; template:MetricTemplate
  status:MetricBatchStatus; error?:string; individual:boolean; inherited?:boolean; allowCreate?:boolean; activate?:boolean; excluded?:boolean
  overrides?:string[]; sources?:Record<string,MetricSourceDescription>; sourcesLoading?:boolean
}

export function batchContext(base:MetricContext, object:MetricObjectSelection):MetricContext {
  return {...base, ...object, targetType:object.targetType || base.ownerType, targetId:object.targetId || object.ownerId,
    scope:'single', inheritance:undefined}
}

/** 只移动声明明确的属性与内置来源；Provider 私有配置和已有指标引用保持固定身份。 */
export function canUseOwnInput(mapping:MetricInputMapping, context:MetricContext):boolean {
  return !mapping.providerSource && !mapping.configId && !mapping.statistics
    && (mapping.kind === 'property' || mapping.kind === 'builtin')
    && (mapping.thingType || context.targetType || context.ownerType) === (context.targetType || context.ownerType)
    && (mapping.thingId || context.targetId || context.ownerId) === (context.targetId || context.ownerId)
}

export function batchConfiguration(group:MetricBatchGroup, context:MetricContext, previous?:MetricConfig):MetricConfig {
  const fresh = previous || createConfig(context)
  const configuration = {...copy(group.configuration), id:fresh.id, slot:fresh.slot, revision:fresh.revision, state:fresh.state,
    ownerType:context.ownerType, ownerId:context.ownerId, targetType:context.targetType || context.ownerType,
    targetId:context.targetId || context.ownerId, scope:'single' as const}
  for (const id of group.ownInputs) {
    const mapping = configuration.inputMappings[id]
    if (mapping) configuration.inputMappings[id] = batchInputMapping(mapping,group.context,context,true)
  }
  return configuration
}

export function batchInputMapping(mapping:MetricInputMapping, source:MetricContext, target:MetricContext, own:boolean):MetricInputMapping {
  const value = copy(mapping)
  if (own && canUseOwnInput(value,source)) {
    value.thingType = target.targetType || target.ownerType
    value.thingId = target.targetId || target.ownerId
  }
  return value
}

/** 一次只启动有限请求链；停止只影响尚未发出的条目。 */
export async function runMetricBatch<T>(items:T[], run:(item:T)=>Promise<void>, stopped:()=>boolean = ()=>false) {
  let cursor = 0
  await Promise.all(Array.from({length:Math.min(4,items.length)},async()=>{
    while (!stopped() && cursor < items.length) {
      const item = items[cursor++]!
      await run(item)
    }
  }))
}

export function batchTransportUnknown(cause:unknown):boolean {
  if (!cause || typeof cause !== 'object') return false
  const error = cause as {code?:string;response?:unknown;isAxiosError?:boolean}
  return ['ECONNABORTED','ETIMEDOUT','ERR_NETWORK','ERR_CANCELED'].includes(error.code || '')
    || !!error.isAxiosError && !error.response
}

/** 比较用户提交的字段；服务端补齐的来源版本、修订及运行状态不冒充用户修改。 */
export function batchMatches(saved:MetricConfig, intended:MetricConfig):boolean {
  const fields = (value:MetricConfig) => ({
    ownerType:value.ownerType, ownerId:value.ownerId, slot:value.slot, name:value.name || '',
    targetType:value.targetType, targetId:value.targetId, scope:value.scope || 'single',
    templateId:value.templateId, templateVersion:value.templateVersion, templateRevision:value.templateRevision,
    parameters:value.parameters || {}, outputStorage:value.outputStorage || {}, presentation:value.presentation || {},
    inputMappings:Object.fromEntries(Object.entries(value.inputMappings || {}).map(([id,mapping])=>{
      const normalized = {...mapping}
      if (!intended.inputMappings[id]?.sourceDataVersion) delete normalized.sourceDataVersion
      return [id,normalized]
    })),
  })
  return isEqual(fields(saved),fields(intended))
}
