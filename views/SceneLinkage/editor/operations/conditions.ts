import { sceneUnitLabel } from '../thingModel'
import { isEqual } from 'lodash-es'
import type { ObjectPropertyMetadata, ObjectSpec } from '@jetlinks-web-core/components'
import { comparisonOperators, matchesValue, readingOrigin, sameReading, scalarLabel, targetText, scalar, type Reading, type ScalarType } from '@jetlinks-web-core/components/ProcessEditor/model'

export type Field = {
  valueType: ScalarType
  unit?: string
  path?: string[]
  object?: ObjectSpec
  subjectKey?: string
  memberProvider?: string
  property?: string
}
export type Operand = Field & { fieldId?: string; origin?: string[]; label: string; metadata?: ObjectPropertyMetadata; providerName?: string; rootName?: string; relationNames?: string[] }
export type Constant = { value: string | boolean | number | null }
export type Comparison = { left: Operand; operator: string; right: Operand | Constant }
export const triggerField = (reading: Reading & { metadata?: ObjectPropertyMetadata }): Operand => ({
  fieldId: reading.id, ...(readingOrigin(reading) && { origin: readingOrigin(reading) }), label: reading.name, ...(reading.metadata && { metadata: reading.metadata }), unit: reading.unit, valueType: reading.type, path: reading.path,
})
export function matchesTrigger(field: Operand, reading?: Reading) {
  if (!reading || !field.path) return false
  return sameReading({ id: field.fieldId ?? reading.id, name: field.label, path: field.path, type: field.valueType,
    unit: field.unit, origin: field.fieldId ? field.origin : readingOrigin(reading) }, reading)
}
export const operators: Record<string, string> = { eq: '=', ne: '≠', gt: '>', ge: '≥', lt: '<', le: '≤' }
export const comparable = (left: Operand, right: Comparison['right'], operator: string) => {
  const a = left.metadata, b = 'value' in right ? undefined : right.metadata
  if (operator === 'like' || operator === 'nlike')
    return a?.valueType.type !== 'enum' && left.valueType === 'string' && 'value' in right && typeof right.value === 'string'
  if (!Object.hasOwn(operators, operator) || (left.valueType !== 'number' && !['eq', 'ne'].includes(operator))) return false
  if (a && !comparisonOperators(a).includes(operator)) return false
  if ('value' in right) return right.value === null ? !!left.path && operator === 'ne'
    : a ? !!matchesValue(right.value, a) : scalar(right.value) && typeof right.value === left.valueType
  if (a?.valueType.type === 'enum' || b?.valueType.type === 'enum') {
    if (a?.valueType.type !== 'enum' || b?.valueType.type !== 'enum') return false
    if (!isEqual(new Set(a.valueType.elements?.map(item => item.value)), new Set(b.valueType.elements?.map(item => item.value)))) return false
  }
  return left.valueType === right.valueType && (left.unit || '') === (right.unit || '')
}

type Label = Pick<Operand, 'label' | 'rootName' | 'relationNames' | 'fieldId' | 'origin'>
type Node = Record<string, unknown>
const record = (value: unknown): value is Node => !!value && typeof value === 'object' && !Array.isArray(value)
const json = (value: unknown) => JSON.parse(JSON.stringify(value, (_, node) =>
  node?.type === 'literal' && node.valueType === 'null' && node.value === undefined ? { ...node, value: null } : node))

/** 编辑标签只写 options。运行时按引用绑定变量，不从显示名称猜测成员或取值路径。 */
export function encodeConditions(rows: Comparison[]) {
  const inputs: Record<string, Field> = {}, labels: Record<string, Label> = {}
  const reference = ({ label, rootName, relationNames, fieldId, origin, metadata: _metadata, providerName: _providerName, ...field }: Operand) => {
    const id = Object.keys(inputs).find(key => isEqual(inputs[key], field)) || 'v' + Object.keys(inputs).length
    inputs[id] = field
    labels[id] = { label, rootName, ...(fieldId && { fieldId, origin }), ...(relationNames?.length && { relationNames }) }
    return { type: 'reference', id, path: [] }
  }
  const operands = rows.map(({ left, operator, right }) => {
    if (!comparable(left, right, operator)) throw new Error('Invalid scene comparison')
    const field = reference(left)
    const operand = 'value' in right
      ? { type: 'literal', valueType: right.value === null ? 'null' : typeof right.value === 'number' ? 'double' : typeof right.value, value: right.value }
      : reference(right)
    if (operator === 'like' || operator === 'nlike') {
      const match = { type: 'call', function: 'text.like', arguments: [field, operand] }
      return operator === 'nlike' ? { type: 'unary', operator: 'not', operand: match } : match
    }
    return { type: 'binary', operator, left: field, right: operand }
  })
  const root = operands.length === 1 ? operands[0] : { type: 'logical', operator: 'and', operands }
  return { condition: rows.length ? { inputs, expression: { version: 1, root } } : null, labels }
}

/** 只接受快捷编辑器能够无损回写的表达式，其他表达式不允许在此静默降级。 */
export function decodeConditions(condition: unknown, labels: Record<string, Label> = {}): Comparison[] | undefined {
  if (condition == null) return []
  if (!record(condition) || !record(condition.inputs) || !record(condition.expression)) return
  // JSON 传输可能省略空常量的 value。其他缺失字段仍须通过完整回编校验。
  const normalized = json(condition)
  const inputs = condition.inputs, root = normalized.expression.root
  if (!record(root)) return
  const nodes = root.type === 'logical' ? root.operands : [root]
  if (!Array.isArray(nodes)) return
  const read = (ref: unknown): Operand | undefined => {
    if (!record(ref) || typeof ref.id !== 'string') return
    const field = inputs[ref.id]
    if (!record(field) || !['number', 'boolean', 'string'].includes(String(field.valueType))) return
    if (field.path ? !Array.isArray(field.path) : !record(field.object) || !field.memberProvider || !field.property) return
    const display = labels?.[ref.id]
    return { ...field as Field, label: display?.label || String(field.property || ref.id),
      rootName: display?.rootName,
      ...(Array.isArray(field.path) && display?.fieldId && { fieldId: display.fieldId, ...(display.origin && { origin: display.origin }) }),
      ...(Array.isArray(display?.relationNames) && display.relationNames.every(name => typeof name === 'string') && { relationNames: display.relationNames }) }
  }
  const rows: Comparison[] = []
  for (const node of nodes) {
    if (!record(node)) return
    const negated = node.type === 'unary' && node.operator === 'not'
    const call = negated ? node.operand : node
    const args = record(call) && call.type === 'call' && call.function === 'text.like' && Array.isArray(call.arguments)
      ? call.arguments : undefined
    const operator = args ? (negated ? 'nlike' : 'like') : node.operator
    const rhs = args ? args[1] : node.right
    if (!record(rhs) || typeof operator !== 'string') return
    const left = read(args ? args[0] : node.left)
    const right = rhs.type === 'literal' && (rhs.value === null || scalar(rhs.value)) ? { value: rhs.value } : read(rhs)
    if (!left || !right || !comparable(left, right, operator)) return
    rows.push({ left, operator, right })
  }
  if (isEqual(json(encodeConditions(rows).condition), normalized)) return rows
}

// 单字段触发阈值也是一次比较。编辑器只标记第一行的用途，不重复保存路径和阈值。
const termOperators: Record<string, string> = { eq: 'eq', neq: 'ne', gt: 'gt', gte: 'ge', lt: 'lt', lte: 'le', like: 'like', nlike: 'nlike', notnull: 'ne' }
const comparisonTerm = (operator: string, value?: Constant['value']) => value === null
  ? 'notnull' : Object.keys(termOperators).find(key => termOperators[key] === operator)
export function triggerComparison(reading: Reading, term: string, value?: string | boolean | number): Comparison | undefined {
  if (!Object.hasOwn(termOperators, term)) return
  const threshold = term === 'notnull' ? null : value
  if (threshold === undefined) throw new Error('Missing trigger threshold')
  return { left: triggerField(reading), operator: termOperators[term], right: { value: threshold } }
}

export function decodeBranch(branch: Record<string, any>) {
  const rows = decodeConditions(branch.condition, branch.options?.conditionLabels)
  if (!rows) return
  const id = branch.options?.triggerFieldId
  if (id == null) return { rows }
  const first = rows.shift()
  if (typeof id !== 'string' || !id || !first?.left.path || !('value' in first.right)) return
  const { value } = first.right
  const termType = comparisonTerm(first.operator, value)
  if (!termType) return
  const reading: Reading = { id, ...(first.left.origin && { origin: first.left.origin }), path: first.left.path, name: first.left.label, type: first.left.valueType, unit: first.left.unit }
  return { rows, reading, term: { termType, value: value ?? undefined } }
}

type Translate = (key: string, params?: Record<string, unknown>) => string
export function operandText(field: Operand, t: Translate) {
  if (!field.object) return t('components.ProcessEditor.current', { name: field.label })
  return operandSource(field, t) + t('IotSceneLinkage.summary.deviceThingModelConnector') + field.label
}

export function operandSource(field: Operand, t: Translate) {
  if (!field.object) return ''
  const { objectType, objectId, related } = field.object
  return targetText({ type: objectType, id: objectId || '', name: field.rootName,
    related, relationNames: field.relationNames }, t)
}

export function comparisonValue(left: Operand, right: Comparison['right'], t: Translate) {
  if (!('value' in right)) return operandText(right, t)
  const value = right.value
  if (left.metadata) {
    const label = scalarLabel(left.metadata.valueType, value)
    if (label) return label
  }
  if (typeof value === 'boolean') return t('components.ProcessEditor.' + value)
  return [value, typeof value === 'number' && left.unit ? sceneUnitLabel(left.unit) : undefined].join(' ').trim()
}

export function comparisonText(row: Comparison, t: Translate) {
  const term = comparisonTerm(row.operator, 'value' in row.right ? row.right.value : undefined)
  return t('IotSceneLinkage.sentence.comparison', {
    left: operandText(row.left, t), term: t('IotSceneLinkage.term.' + term),
    right: comparisonValue(row.left, row.right, t),
  }).trim()
}
