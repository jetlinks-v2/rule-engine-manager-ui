import { getObjectTypeIcon } from '@jetlinks-web-core/components/IconValue/objectTypeIcons'
import { getObjectMemberIcon } from '@jetlinks-web-core/components/IconValue/objectMemberIcons'
import { objectDataAccess } from '@jetlinks-web-core/object-capability/dataAccess'
import { defaultObjectMembers, propertyReference } from '@jetlinks-web-core/object-capability/references'
import { objectMembers } from '@jetlinks-web-core/object-capability/metadata'
import type { ObjectProviderModel, ObjectPropertyMetadata, ObjectFunctionMetadata } from '@jetlinks-web-core/object-capability/types'
import { relationName } from '@jetlinks-web-core/components/RelationSelector/path'
import type { RelationInfo, RelationObjectType } from '@jetlinks-web-core/types/relation'
import { linkKey, memberKey, usable, type Draft, type Field, type Link, type Member, type Scalar } from './model'

export type Option = { label: string; value: string; icon?: string; description?: string; disabled?: boolean }
export type Relationship = Option & { link: Link; name: string; target: string }

export function typeOptions(types: RelationObjectType[]): Option[] {
  return types.flatMap(type => {
    const label = type.i18nName || type.name
    return type.expands?.catalogVisible !== false && label && label !== type.id ? [{ label, value: type.id, icon: getObjectTypeIcon(type.id) }] : []
  })
}

export function relationships(type: string, items: RelationInfo[], types: Option[]): Relationship[] {
  const options = new Map<string, Relationship>()
  for (const item of items) {
    const target = types.find(option => item.targetType === option.value)
    if (!target) continue
    // The relation catalogue may declare a self-link only once. The runtime exposes both directions.
    const directions = item.targetType === type && !item.reverse && item.reverseName && item.reverseName !== item.name
      ? [item, { ...item, reverse: true }] : [item]
    for (const info of directions) {
      const name = relationName(info)
      if (!name || name === info.relation) continue
      const link = { relation: info.relation, targetType: info.targetType, reverse: !!info.reverse }
      const value = linkKey(link)
      const label = name.includes(target.label) ? name : name + ' · ' + target.label
      options.set(value, { label, value, link, name, target: target.label, icon: target.icon })
    }
  }
  return [...options.values()]
}

export function facts(type: string, models: ObjectProviderModel[], yes: string, no: string): Field[] {
  const available = models.filter(model => model.status !== 'unavailable' && model.metadata)
  return defaultObjectMembers(objectMembers(type, available)).flatMap<Field>(item => {
    const { ref, metadata, schema, name, sourceName, identitySource } = item
    if (!metadata.name?.trim() || ref.kind === 'action') return []
    const value = 'valueType' in metadata ? metadata.valueType : metadata.output
    if (!value || value.type === 'password') return []
    if (!('valueType' in metadata)) {
      const flags = metadata.expands
      if (metadata.inputs?.length || flags?.objectTypeQuery != null ||
          String(flags?.dataPreparation) === 'true' || String(flags?.batchOnly) === 'true') return []
    }
    const role = ref.kind === 'property' ? metadata.expands?.semanticRole : undefined
    const timeRole = ['observedAt', 'occurredAt', 'startedAt', 'endedAt', 'recordedAt'].includes(String(role))
    const time = metadata.expands?.graphSubject !== true && !metadata.expands?.reference &&
      (value.type === 'date' ? role == null || timeRole : value.type === 'long' && timeRole)
    const kind = time ? 'integer' : schema?.type
    const history = !!objectDataAccess(item)?.history
    const reference = propertyReference(item)
    if (reference && kind !== 'string') return []
    if (kind !== 'number' && kind !== 'integer' && kind !== 'string' && kind !== 'boolean') return []
    const choices = value.type === 'enum' ? value.elements?.map(element => ({
      label: element.text || String(element.value), value: element.value as Scalar,
    })) : kind === 'boolean' ? [{ label: value.trueText || yes, value: true }, { label: value.falseText || no, value: false }] : undefined
    if (value.type === 'enum' && !choices?.length) return []
    const member = { objectType: type, providerId: ref.providerId, kind: ref.kind, memberId: ref.id }
    const label = !identitySource && sourceName && sourceName !== ref.providerId ? sourceName + ' · ' + name : name
    return [{ name: label, member, kind, choices, time, history, reference, icon: getObjectMemberIcon(item), unit: typeof value.unit === 'string' ? value.unit : undefined }]
  })
}

// 时间、历史读数和关联记录的可用性均由当前来源声明决定。
export function timingChoices(subject: Field[], hasTimedRelation: boolean) {
  const result = ['current']
  if (subject.some(f => f.history)) result.push('perPeriod')
  if (subject.some(f => f.time) && hasTimedRelation) result.push('perOccurrence')
  return result
}

export function supportsTiming(fields: Field[], type: 'perOccurrence' | 'perPeriod') {
  return fields.filter(f => f.time && usable(f)).length >= (type === 'perPeriod' ? 2 : 1)
}


export type ScopeFacts = {
  retained?: boolean
  subjects?: number
  partial?: boolean
  total: number
  fields: Array<Pick<ObjectProviderModel, 'providerId' | 'identity' | 'name'> & {
    kind: 'property' | 'query'; metadata: ObjectPropertyMetadata | ObjectFunctionMetadata
    referenceAt?: string; contract: string; originalContract?: string; previousContract?: string; covered: number; historical: number; ambiguous: number; uniformMember: boolean
  }>
}

// 每个声明只有一个用于展示的名称。是否覆盖、是否能查历史来自每个实际对象的解析结果。
export function scopeFields(type: string, scope: ScopeFacts, yes: string, no: string): Field[] {
  return scope.fields.flatMap<Field>(row => {
    const { providerId, name, identity, contract, covered, historical, ambiguous, uniformMember } = row
    const metadata = row.kind === 'property' ? { properties: [row.metadata as ObjectPropertyMetadata] }
      : { functions: [row.metadata as ObjectFunctionMetadata] }
    return facts(type, [{ providerId, name, identity, metadata }], yes, no).map(field => ({
      ...field, referenceAt: row.referenceAt, member: { ...field.member, contract }, history: scope.total ? historical > 0 : field.history,
      coverage: { total: scope.total, covered, historical, ambiguous, uniformMember, originalContract: row.originalContract,
        previousContract: row.previousContract },
    }))
  }).sort((a, b) => a.name.localeCompare(b.name) || memberKey(a.member).localeCompare(memberKey(b.member)))
}

// 已保存的锚点在代表声明换序、离组后仍保持原样。旧版精确引用不自动升级为语义引用。
export function restoreSelections(fields: Field[], members: Array<Member | undefined>) {
  return fields.map(field => {
    const prior = members.find(m => {
      if (!m) return false
      if (m.contract && memberKey(m) === memberKey(field.member)) return true
      if (!field.coverage || !usable(field)) return false
      // 只接受后端确认覆盖完整且唯一的旧引用，不能按名称或代表字段推定同义。
      const { originalContract, previousContract, uniformMember } = field.coverage
      if (m.contract ? m.contract !== originalContract && m.contract !== previousContract : !uniformMember) return false
      return memberKey(m) === memberKey({ ...field.member, contract: m.contract })
    })
    return prior ? { ...field, member: prior } : field
  })
}

export function subjectSelections(value?: Draft) {
  const clock = value?.timing
  return [clock?.field, clock?.assessedBy?.member, clock?.startedAt, clock?.dueAt, clock?.activeFrom, clock?.activeUntil, clock?.sample,
    ...(value?.filters || []).map(c => c.member),
    ...(value?.operation === 'condition' ? value.conditions : []).map(c => c.member),
    ...(clock?.cases || []).flatMap(row => row.when.map(c => c.member))]
}

export function fieldOption(field: Field, t: (key: string, params: Record<string, number>) => string, history = false): Option {
  const coverage = field.coverage
  const count = coverage && (history ? coverage.historical : coverage.covered)
  const detail = coverage && coverage.total > 0
    ? t('coverageCount', { count: count!, total: coverage.total }) : ''
  const label = [field.name, field.unit, detail, coverage?.ambiguous ? t('ambiguous', { count: coverage.ambiguous }) : ''].filter(Boolean).join(' · ')
  return { label, value: memberKey(field.member), icon: field.icon, disabled: !usable(field, history) }
}
