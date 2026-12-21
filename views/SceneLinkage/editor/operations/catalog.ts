import { isEqual } from 'lodash-es'
import { sourceEnumCode, sourceMatchesType, sourceScalarType } from '@jetlinks-web-core/data-capability/sourceSchema'
import type { ObjectFunctionMetadata, ObjectPropertyMetadata } from '@jetlinks-web-core/components'
import type { ObjectProviderModel } from '@jetlinks-web-core/object-capability/types'
import { LEGACY_AUTOMATION, scalar, validFieldKey, type Operation, type Reading } from './sequence'

export interface Option {
  provider: string
  capability: string
  name: string
  reliable: boolean
  invalidLookup?: boolean
  completion?: 'accepted'
  fields: { key: string; choices: ObjectPropertyMetadata[]; nested: boolean }[]
}

// 选择、回显和参数校验使用同一组类型化的编码，不改写原始模型。
function inputField(field: ObjectPropertyMetadata): ObjectPropertyMetadata {
  const spec = field.valueType
  if (spec.type !== 'enum' || !spec.elements) return field
  const elements = spec.elements.map(item => ({ ...item, value: sourceEnumCode(spec, item.value) }))
  return { ...field, valueType: { ...spec, elements } }
}

function protocolFor(member: ObjectFunctionMetadata, members: ObjectFunctionMetadata[]) {
  const protocol = member.expands?.operationProtocol ?? {}
  if (!protocol || typeof protocol !== 'object' || Array.isArray(protocol)) return
  const { operationIdParameter, lookup, durableIdempotency, completion, resultMode } = protocol as Record<string, unknown>
  if (member.expands?.unbounded === true
    || (completion !== undefined && completion !== 'accepted' && completion !== 'completed')
    || (resultMode !== undefined && resultMode !== 'value' && resultMode !== 'operation')
    || (durableIdempotency !== undefined && typeof durableIdempotency !== 'boolean')
    || (lookup !== undefined && !validFieldKey(lookup))
    || (operationIdParameter !== undefined && (!validFieldKey(operationIdParameter)
      || !member.inputs?.some(input => input.id === operationIdParameter)))) return
  if ((durableIdempotency || lookup) && !operationIdParameter) return
  const query = lookup && members.find(candidate => candidate.id === lookup && candidate.expands?.functionKind === 'query'
    && candidate.expands.unbounded !== true && candidate.expands.objectTypeQuery == null
    && String(candidate.expands.batchOnly).toLowerCase() !== 'true'
    && String(candidate.expands.dataPreparation).toLowerCase() !== 'true'
    && candidate.inputs?.some(input => input.id === operationIdParameter))
  return {
    identity: operationIdParameter,
    invalidLookup: !!lookup && !query,
    reliable: !!operationIdParameter && (lookup ? !!query : durableIdempotency === true),
    ...(completion === 'accepted' ? { completion: 'accepted' as const } : {}),
  }
}

function option(provider: string, member: ObjectFunctionMetadata, members: ObjectFunctionMetadata[], legacy: boolean): Option[] {
  const declared = member.expands
  if (!provider || !member.id || !member.name || declared?.functionKind !== 'action') return []
  if (declared.automatable !== true && !(legacy && !('automatable' in declared)
    && Array.isArray(declared.semanticTypes) && declared.semanticTypes.includes(LEGACY_AUTOMATION))) return []
  const fields: Option['fields'] = []
  const protocol = protocolFor(member, members)
  if (!protocol) return []
  for (const field of member.inputs || []) {
    // 操作标识由过程生成。它不能作为可编辑参数写入模板或由用户覆盖。
    if (field.id === protocol.identity) continue
    const nested = field.valueType.type === 'object'
    const candidates = nested ? field.valueType.properties || [] : [field]
    // 一个复合输入一次选一个可写成员。需要同时填写多个必填子项的操作不投影到快捷编辑器。
    const required = candidates.filter(child => child.expands?.required === true)
    const choices = (required.length ? required : candidates).filter(child =>
      validFieldKey(child.id) && child.name && !child.expands?.reference && sourceScalarType(child.valueType)).map(inputField)
    if (required.length > 1 || !choices.length || !validFieldKey(field.id) || fields.some(item => item.key === field.id)) return []
    fields.push({ key: field.id, choices, nested })
  }
  return [{ provider, capability: member.id, name: member.name, fields,
    reliable: protocol.reliable, invalidLookup: protocol.invalidLookup, completion: protocol.completion }]
}

export const operationOptions = (models: ObjectProviderModel[], legacy = false) => models.flatMap(model =>
  model.status === 'unavailable' ? [] : (model.metadata.functions || []).flatMap((member, _, members) => option(model.providerId, member, members, legacy)))

/** 保留场景参数的展示顺序。来源调整元数据顺序时，仍按命令的参数名匹配。 */
export function operationFields(option: Option, operation: Operation) {
  if (option.completion !== operation.completion || option.fields.length !== operation.args.length) return
  const byKey = new Map(option.fields.map(field => [field.key, field]))
  const fields = []
  for (const { path } of operation.args) {
    const field = byKey.get(path[0])
    if (!field || path.length !== (field.nested ? 2 : 1)) return
    byKey.delete(field.key)
    fields.push({ ...field, input: field.choices.find(item => item.id === path.at(-1)) })
  }
  return fields
}

// 比较使用标量类型。赋给整数参数时，来源还必须保证每个可能值都是整数。
export function integerSource(type: Record<string, unknown>): boolean {
  return type.type === 'enum' ? sourceMatchesType({ type: 'integer' }, type)
    : ['byte', 'short', 'int', 'integer', 'long', 'bigint'].includes(String(type.type))
}

export function acceptsReading(field: ObjectPropertyMetadata, reading?: Reading) {
  if (!reading || field.valueType.type === 'enum' || sourceScalarType(field.valueType) !== reading.type) return false
  if (integerSource(field.valueType) && !reading.integer) return false
  return (reading.unit || '') === (field.valueType.unit || '')
}

export function matchesOperation(operation: Operation, options: Option[], reading?: Reading, reliable = false) {
  const option = options.find(item => item.provider === operation.provider && item.capability === operation.capability)
  if (!option || (reliable && !option.reliable)) return false
  const fields = operationFields(option, operation)
  return !!fields && operation.args.every((arg, index) => {
    const field = fields[index].input
    if (!field) return false
    if (arg.reading) return !!reading && arg.reading.configId === reading.configId && arg.reading.eventId === reading.eventId && arg.reading.id === reading.id && isEqual(arg.reading.path, reading.path) && arg.reading.type === reading.type
      && (arg.reading.unit || '') === (reading.unit || '') && acceptsReading(field, reading)
    const value = arg.value, spec = field.valueType
    if (!scalar(value, spec.type) || typeof value !== sourceScalarType(spec) || value === '') return false
    if (spec.type === 'enum') return spec.elements?.some(item => item.value === value)
    if (typeof value === 'number') {
      if (typeof spec.scale === 'number') {
        const [digits, exponent] = String(value).split('e')
        const decimals = (digits.split('.')[1]?.length || 0) - Number(exponent || 0)
        if (decimals > spec.scale) return false
      }
      return (spec.min == null || value >= Number(spec.min)) && (spec.max == null || value <= Number(spec.max))
    }
    return true
  })
}
