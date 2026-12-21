import { selectionTargetType } from '@jetlinks-web-core/components/RelationSelector/path'
import { isSourceNumber, type SourceScalarType } from '@jetlinks-web-core/data-capability/sourceSchema'
import { isEqual } from 'lodash-es'
import type { ObjectReference, ObjectSpec, RelationSpec } from '@jetlinks-web-core/components'
export const PROCESS_EXECUTOR = 'thing-process'
export const LEGACY_AUTOMATION = 'scene:automatable'

type Scalar = number | boolean | string
export type ScalarType = SourceScalarType
export interface Reading { path: string[]; eventId?: string; configId?: string; id: string; name: string; type: ScalarType; unit?: string; integer?: boolean }
export interface Argument {
  path: string[]
  name: string
  value?: Scalar
  reading?: Reading
}
export type OperationTarget = ObjectReference & { related?: RelationSpec; subjectKey?: string; subjectTypeKey?: string }
export const SUBJECT = '$subject'
export const targetSpec = ({ type, id, related }: OperationTarget): ObjectSpec => ({
  objectType: type, objectId: id, ...(related ? { related } : {}),
})
export interface Operation {
  target: OperationTarget
  provider: string
  capability: string
  name: string
  args: Argument[]
  completion?: 'accepted'
  // 只用于复核已保存的旧步骤。生成新模板时始终使用 requireAutomation。
  legacyAutomation?: true
}
type Dictionary = Record<string, unknown>
const record = (value: unknown): value is Dictionary => !!value && typeof value === 'object' && !Array.isArray(value)
// 与 SpelExpressionCompiler 的字面量上限一致，编码和编辑使用同一约束。
export const scalar = (value: unknown, type?: unknown): value is Scalar =>
  (typeof value === 'number' && isSourceNumber(value, type)) || typeof value === 'boolean' || (typeof value === 'string' && value.length <= 512)
const nonBlank = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
export const validFieldKey = (key: unknown): key is string =>
  nonBlank(key) && !['__proto__', 'constructor', 'prototype'].includes(key)
const expression = (root: Dictionary) => ({ version: 1, root })

/** 只编码快捷页能完整还原的顺序操作。目标绑定和执行参数只有一份，options 仅存展示名称。 */
export function sequenceAction(operations: Operation[], reliable?: boolean, validForMillis?: number) {
  const actions: Dictionary = {}, bindings: Dictionary = {}, parameters: Dictionary = {}, defaults: Dictionary = {}
  const labels: Dictionary = {}, targets: Record<string, ObjectSpec> = {}
  const current = operations.find(step => step.target.id === SUBJECT)?.target
  const subject = current ? expression({ type: 'object', entries: {
    type: current.subjectTypeKey ? { type: 'reference', id: 'data', path: [current.subjectTypeKey] }
      : { type: 'literal', valueType: 'string', value: current.type },
    id: { type: 'reference', id: 'data', path: [current.subjectKey || 'sourceId'] },
  } }) : undefined
  const body = operations.map((operation, index) => {
    const id = 'step' + (index + 1)
    const types: Dictionary = {}, args: Dictionary = {}
    const target = operation.target
    if (target.related) targets[id] = targetSpec(target)
    bindings[id] = {
      provider: 'object', ...(!target.related ? { object: { type: target.type, id: target.id } } : {}),
      capability: operation.capability, parameters: { memberProvider: operation.provider },
    }
    labels[id] = {
      target: operation.target.name || '', fields: operation.args.map(arg => ({
        parameter: arg.path[0], name: arg.name, ...(arg.reading ? { source: arg.reading.name, field: { id: arg.reading.id, path: [...arg.reading.path] }, unit: arg.reading.unit || '', ...(arg.reading.integer && { integer: true }), ...(arg.reading.eventId ? { eventId: arg.reading.eventId } : {}),
          ...(arg.reading.configId ? { configId: arg.reading.configId, outputId: arg.reading.id } : {}) } : {}),
      })),
    }
    for (const [position, arg] of operation.args.entries()) {
      const [key, child] = arg.path
      const type = arg.reading?.type || typeof arg.value
      let node: Dictionary
      if (arg.reading) {
        const param = id + '_arg' + position
        defaults[param] = type === 'number' ? 0 : type === 'boolean' ? false : ''
        parameters[param] = expression({ type: 'reference', id: 'data', path: [...arg.reading.path] })
        node = { type: 'reference', id: param, path: [] }
      } else {
        if (!scalar(arg.value)) throw new Error('Invalid operation argument')
        node = { type: 'literal', valueType: type === 'number' ? 'double' : type, value: arg.value }
      }
      types[key] = child ? 'object' : type
      args[key] = expression(child ? { type: 'object', entries: { [child]: node } } : node)
    }
    actions[id] = { name: operation.name, parameters: types, completion: operation.completion || 'completed', requireAutomation: true }
    return { type: 'action', id, action: id, arguments: args, timeoutMillis: 30000 }
  })
  const template = {
    id: 'scene-actions', version: '1', name: operations.map(item => item.name).join(' → '), mode: 'once',
    inputs: {}, actions, parameters: defaults,
    root: { type: 'scope', id: 'root', body: [...body, { type: 'end', id: 'done', outcome: 'completed' }] },
  }
  return {
    type: PROCESS_EXECUTOR, options: { labels },
    config: { operation: 'execute', template, actions: bindings, parameters,
      ...(subject ? { subject } : {}), ...(Object.keys(targets).length ? { targets } : {}), ...(reliable === undefined ? {} : { reliable }), ...(reliable && validForMillis !== undefined ? { validForMillis } : {}) },
  } as const
}

/** 只接受能逐字段往返的模板。高级分支、回调、未知参数或其他执行模式交还原入口。 */
export function readSequence(config: unknown, options: unknown): Operation[] | undefined {
  if (!record(config) || !record(config.template) || !record(config.actions) || !record(config.parameters)) return
  if (config.reliable !== undefined && typeof config.reliable !== 'boolean') return
  const validity = config.validForMillis
  if (validity !== undefined && (!config.reliable || typeof validity !== 'number' || !Number.isSafeInteger(validity) || validity < 1)) return
  const { template, actions, parameters } = config
  const targets = config.targets === undefined ? {} : config.targets
  if (!record(targets)) return
  if (!record(template.root) || !Array.isArray(template.root.body) || !record(template.actions) || !record(template.parameters)) return
  if (!record(options) || !record(options.labels)) return
  const declarations = { ...template.actions }
  const operations: Operation[] = []
  for (const step of template.root.body.slice(0, -1)) {
    if (!record(step) || !nonBlank(step.id) || !record(step.arguments)) return
    const binding = actions[step.id], declaration = template.actions[step.id], labels = options.labels[step.id]
    if (!record(binding) || !record(binding.parameters) || !record(declaration)
      || !record(labels) || !Array.isArray(labels.fields) || !nonBlank(declaration.name)
      || !nonBlank(binding.parameters.memberProvider) || !nonBlank(binding.capability)) return
    // 只迁移旧编辑器生成的精确约束，保留其他字段参与完整回编校验。
    const legacyAutomation = !('requireAutomation' in declaration) && isEqual(declaration.semanticTypes, [LEGACY_AUTOMATION])
    if (legacyAutomation) {
      const current: Dictionary = { ...declaration, requireAutomation: true }
      delete current.semanticTypes
      declarations[step.id] = current
    }
    const spec = targets[step.id]
    const root = spec === undefined ? binding.object : record(spec) && !binding.object && record(spec.related)
      ? { type: spec.objectType, id: spec.objectId } : undefined
    if (!record(root) || !nonBlank(root.type) || !nonBlank(root.id)) return
    const target: OperationTarget = { type: root.type, id: root.id, name: typeof labels.target === 'string' ? labels.target : '' }
    if (root.id === SUBJECT) {
      const subject = config.subject
      if (!record(subject) || !record(subject.root) || !record(subject.root.entries)) return
      const { type, id } = subject.root.entries
      if (!record(type) || !record(id) || !Array.isArray(id.path) || !validFieldKey(id.path[0])) return
      if (type.type === 'reference' && Array.isArray(type.path) && validFieldKey(type.path[0])) target.subjectTypeKey = type.path[0]
      else if (type.value !== root.type) return
      if (id.path[0] !== 'sourceId') target.subjectKey = id.path[0]
    }
    if (record(spec)) {
      if (!selectionTargetType(spec.related)) return
      target.related = spec.related as RelationSpec
    }
    // 数据库可以重排 JSON 对象的键。按保存时的参数顺序取值，避免把字段名套到另一项的值上。
    if (Object.keys(step.arguments).length !== labels.fields.length) return
    const args: Argument[] = []
    const seen = new Set<string>()
    for (const label of labels.fields) {
      if (!record(label) || !nonBlank(label.name) || !validFieldKey(label.parameter) || seen.has(label.parameter)) return
      const key = label.parameter
      seen.add(key)
      const expr = step.arguments[key]
      if (!record(expr) || !record(expr.root)) return
      let node = expr.root
      const path = [key]
      if (node.type === 'object') {
        if (!record(node.entries) || Object.keys(node.entries).length !== 1) return
        const [child, nested] = Object.entries(node.entries)[0]
        if (!validFieldKey(child) || !record(nested)) return
        path.push(child)
        node = nested
      }
      if (node.type === 'literal' && scalar(node.value)) args.push({ name: label.name, path, value: node.value })
      else if (node.type === 'reference' && nonBlank(node.id)) {
        const param = parameters[node.id], value = template.parameters[node.id]
        if (!record(param) || !record(param.root) || !Array.isArray(param.root.path)
          || !scalar(value) || !nonBlank(label.source) || (label.eventId !== undefined && !nonBlank(label.eventId))) return
        const metric = nonBlank(label.configId) && nonBlank(label.outputId)
        // 早期快捷配置未单独记录字段声明，按旧格式严格回读，不重写未知路径。
        const field = label.field
        const id = record(field) ? field.id : metric ? label.outputId : param.root.path[1]
        if (!nonBlank(id) || (!metric && !validFieldKey(id)) || (metric && id !== label.outputId)) return
        const sourcePath = field === undefined
          ? (metric ? ['value'] : [label.eventId ? 'data' : 'properties', id])
          : record(field) && field.path
        if (!Array.isArray(sourcePath) || !sourcePath.length || !sourcePath.every(validFieldKey)
          || !isEqual(sourcePath, param.root.path)) return
        const reading: Reading = { id, path: sourcePath, name: label.source, type: typeof value as ScalarType,
          unit: typeof label.unit === 'string' ? label.unit : '' }
        if (label.integer === true && reading.type === 'number') reading.integer = true
        if (nonBlank(label.eventId)) reading.eventId = label.eventId
        if (nonBlank(label.configId)) reading.configId = label.configId
        args.push({ name: label.name, path, reading })
      } else return
    }
    operations.push({
      target,
      provider: binding.parameters.memberProvider, capability: binding.capability, name: declaration.name, args,
      ...(legacyAutomation && { legacyAutomation: true as const }),
      ...(declaration.completion === 'accepted' ? { completion: 'accepted' as const } : {}),
    })
  }
  const normalized = { ...config, template: { ...template, actions: declarations } }
  if (operations.length && isEqual(sequenceAction(operations, config.reliable, validity).config, normalized)) return operations
}

export function operationText(operation: Operation, t: (key: string, values?: Record<string, unknown>) => string) {
  const fields = operation.args.map(arg => t('IotSceneLinkage.operations.assign', {
    field: arg.name, value: arg.reading ? t('IotSceneLinkage.operations.current', { name: arg.reading.name })
      : typeof arg.value === 'boolean' ? t('IotSceneLinkage.value.' + arg.value) : String(arg.value),
  }))
  const root = operation.target.id === SUBJECT ? t('IotSceneLinkage.operations.subject') : operation.target.name
  const target = operation.target.related ? t('IotSceneLinkage.operations.relatedTarget', { name: root }) : root
  return [target, operation.name, ...fields].filter(Boolean).join(' · ')
}
