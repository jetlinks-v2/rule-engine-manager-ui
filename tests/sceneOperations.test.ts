import test from 'node:test'
import assert from 'node:assert/strict'
import { computed, effectScope, nextTick, reactive, ref } from 'vue'
import { buildRequest, toMultiTriggerForm, defaultForm, fixedTriggerDevice, processHost, normalizeResult, toForm } from '../views/SceneLinkage/utils'
import { getValueOptions } from '../views/SceneLinkage/editor/thingModel'
import { mergeQuickDraft } from '../views/SceneLinkage/editor/editorMode'
import { actionNodeSummaryParts } from '../views/SceneLinkage/editor/actionNodeSummary'
import { metricScopeText, quickTriggerSummaryParts } from '../views/SceneLinkage/editor/quickTriggerSummary'
import { canCreateFromTemplate, getSceneCompatibility, parseSceneTemplate, toSceneTemplate } from '../views/SceneLinkage/sceneCompatibility'
import {
  acceptsReading, loadCatalogs, matchesOperation, operationFields, operationOptions,
  readSequence, sequenceAction, targetReader, type Operation,
} from '@jetlinks-web-core/components/ProcessEditor/model'
import { processAction } from '../../../jetlinks-web-core/src/components/ProcessEditor/sequence'
import { canRefreshResult, recordState } from '../views/SceneLinkage/hooks/useSceneExecutionRecords'
import { currentMetric, metricSelection, readingSource, triggerReading } from '../views/SceneLinkage/editor/operations/service'
import { parseProductMetadata, useProductMetadata } from '../views/SceneLinkage/editor/useProductMetadata'
import coreMessages from '../../../jetlinks-web-core/src/locales/lang/zh.json'
import sceneMessages from '../locales/lang/zh.json'
import { comparable, comparisonText, encodeConditions, decodeConditions, triggerField, type Operand } from '../views/SceneLinkage/editor/operations/conditions'
import { usesTriggerReading, withTriggerFields, checkConditions, triggerObject, triggerFieldOptions } from '../views/SceneLinkage/editor/operations/service'
import { useSceneOperations } from '../views/SceneLinkage/editor/operations/useSceneOperations'
import { querySceneSupportedActions, type SceneProviderInfo } from '../api/scene-linkage'
import { setSceneTestRequestHandler } from './sceneTestHttp'

const reading = { path: ['properties', 'temperature'], id: 'temperature', name: '实测温度', type: 'number' as const, unit: 'celsius' }
const first: Operation = { target: { type: 'machine', id: '1', name: '一号机' }, provider: 'source', capability: 'set',
  name: '调节', args: [{ path: ['properties', 'key'], name: '设定值', reading }] }
const second: Operation = { target: { type: 'pump', id: '2', name: '二号泵' }, provider: 'pump', capability: 'adjust',
  name: '设置', args: [{ path: ['error'], name: '复位', value: false }, { path: ['id'], name: '位置', value: 0 }] }

function request() {
  const form = defaultForm()
  Object.assign(form, { triggerKind: 'property', productId: 'product', deviceIds: ['1'], scopeOptions: { names: ['一号机'] },
    propertyId: reading.id, termType: 'gt', termValue: 30, actions: [sequenceAction([first, second])] })
  return JSON.parse(JSON.stringify(mergeQuickDraft({}, buildRequest(reactive(form)))))
}

test('one native action retains branch conditions, per-step targets, references and business keys across save, edit and export', () => {
  const scene = request()
  assert.equal(scene.branches[0].when[0].value, 30)
  assert.deepEqual(scene.actions, [])
  const actions = scene.branches[0].then[0].actions
  assert.equal(actions.length, 1)
  assert.equal(actions[0].executor, 'thing-process')
  assert.equal(getSceneCompatibility(scene).supported, true)
  const form = toForm(scene)
  assert.deepEqual(readSequence(form.actions[0].config, form.actions[0].options), [first, second])
  assert.deepEqual(mergeQuickDraft(scene, buildRequest(form)).branches[0].then[0].actions, actions)
  scene.name = 'Read and apply'
  const exported = toSceneTemplate(reactive(scene)) as typeof scene
  const imported = parseSceneTemplate(JSON.parse(JSON.stringify(exported)), false)
  assert.equal(imported.supported, true)
  assert.equal(canCreateFromTemplate(imported.data!), true)
  assert.deepEqual(imported.data?.branches[0].then[0].actions[0].options, actions[0].options)
  const reopened = toForm(imported.data!)
  assert.deepEqual(readSequence(reopened.actions[0].config, reopened.actions[0].options), [first, second])
  assert.deepEqual(exported.branches[0].then[0].actions[0].configuration, actions[0].configuration)
  assert.equal(exported.branches[0].then[0].actions[0].actionId, undefined)
  const summary = actionNodeSummaryParts(actions[0], key => key).map(item => item.text).join('')
  assert.match(summary, /一号机.*二号泵/)
  assert.doesNotMatch(summary, /thing-process|step1|memberProvider/)
})

test('only instance keys are removed, legacy actions stay readable but cannot be created', () => {
  const source = request()
  const audit = { id: 'business', creatorId: 'operator', actionId: 'reference', createTime: 123 }
  const action = source.branches[0].then[0].actions[0]
  action.configuration.parameters = audit
  const exported = toSceneTemplate({ ...source, id: 'original', creatorId: 'alice' }) as typeof source
  assert.equal(exported.id, undefined)
  assert.equal(exported.creatorId, undefined)
  assert.deepEqual(exported.branches[0].then[0].actions[0].configuration.parameters, audit)
  assert.ok(action.actionId)
  assert.equal(canCreateFromTemplate({ ...source, actions: [{ executor: 'delay' }] }), false)
  action.executor = 'device'
  assert.equal(canCreateFromTemplate(source), false)
})

test('property and event choices only offer usable scalar declarations', () => {
  const fields = [{ type: 'date' }, { type: 'geoPoint' }, { type: 'double' }, { type: 'boolean' },
    { type: 'enum', multi: true, elements: [{ value: 'on' }] },
    { type: 'enum', elements: [{ value: 'off' }, { value: 'on' }] }]
    .map((valueType, i) => ({ id: String(i), name: String(i), valueType }))
  assert.deepEqual(triggerFieldOptions(fields).map(item => item.value), ['2', '3', '5'])
  assert.equal(triggerFieldOptions(fields, true).length, fields.length)
})

test('a storage layer may reorder argument keys without moving a label or a value to another field', () => {
  const { configuration, options } = request().branches[0].then[0].actions[0]
  const step = configuration.template.root.body[1]
  step.arguments = Object.fromEntries(Object.entries(step.arguments).reverse())
  assert.deepEqual(readSequence(configuration, options), [first, second])
  options.labels.step2.fields[0].parameter = 'id'
  assert.equal(readSequence(configuration, options), undefined)
})

test('old automation requirements reopen without mutating input or dropping other constraints', () => {
  const { config, options } = sequenceAction([first])
  const declaration = config.template.actions.step1 as Record<string, unknown>
  assert.equal(declaration.requireAutomation, true)
  assert.ok(!('semanticTypes' in declaration))
  delete declaration.requireAutomation
  assert.equal(readSequence(config, options), undefined)
  declaration.semanticTypes = ['scene:automatable']
  const old = readSequence(config, options)!
  assert.deepEqual(old, [{ ...first, legacyAutomation: true }])
  assert.deepEqual(sequenceAction(old).config, sequenceAction([first]).config)
  assert.ok(!('requireAutomation' in declaration))
  declaration.requireAutomation = false
  assert.equal(readSequence(config, options), undefined)
  delete declaration.requireAutomation
  declaration.semanticTypes = ['scene:automatable', 'urn:test:restricted']
  assert.equal(readSequence(config, options), undefined)
})

// Exercise the same editor that opens and validates saved drafts before saving.
async function validateDraft(scene: ReturnType<typeof request>) {
  const providers = normalizeResult<SceneProviderInfo>(await querySceneSupportedActions()).data
  if (!processHost(providers)) return false
  const scope = effectScope()
  try {
    const form = reactive(toForm(scene))
    const editor = scope.run(() => useSceneOperations(form, computed(() => providers)))!
    await new Promise(resolve => setImmediate(resolve))
    return await editor.validate()
  } finally {
    scope.stop()
  }
}

test('editing rechecks target declarations and current readings', async t => {
  const scene = request()
  const calls: string[] = []
  let enabled = true, installed = true, unit = 'celsius', inputType = 'double', sourceType = 'double'
  const field = (id: string, type: string, extra = {}) => ({ id, name: id, valueType: { type, ...extra } })
  const model = (providerId: string, id: string, inputs: unknown[]) => ({
    providerId, metadata: { functions: [{ id, name: id, inputs,
      expands: { functionKind: 'action', automatable: enabled } }] },
  })
  setSceneTestRequestHandler(async (_method, url) => {
    calls.push(String(url))
    switch (url) {
      case '/scene/action/supports': return { result: installed ? [{ provider: 'thing-process' }] : [] }
      case '/scene/trigger/fields': return { result: [{ id: reading.id, path: reading.path, valueType: { type: sourceType }, unit }] }
      case '/relation/objects/machine/1/providers':
        return { status: 200, result: [model('source', 'set', [field('properties', 'object', {
          properties: [field('key', inputType, { unit: 'celsius' })],
        })])] }
      case '/relation/objects/pump/2/providers':
        return { status: 200, result: [model('pump', 'adjust', [field('error', 'boolean'), field('id', 'int')])] }
      default: throw Error(String(url))
    }
  })
  t.after(() => setSceneTestRequestHandler())
  assert.deepEqual(calls, [])
  assert.equal(await validateDraft(scene), true)
  assert.equal(calls.length, 4)
  inputType = 'int'
  assert.equal(await validateDraft(scene), false)
  sourceType = 'long'
  assert.equal(await validateDraft(scene), true)
  enabled = false
  assert.equal(await validateDraft(scene), false)
  enabled = true
  unit = 'watt'
  assert.equal(await validateDraft(scene), false)
  installed = false
  calls.length = 0
  assert.equal(await validateDraft(scene), false)
  assert.deepEqual(calls, ['/scene/action/supports'])
})

test('the source owns the binding path, including dotted field names and custom roots', () => {
  const form = toForm(request())
  form.propertyId = 'temperature.current'
  const path = ['reported', 'sensors', form.propertyId]
  const field = { id: form.propertyId, path, valueType: { type: 'double' }, unit: 'celsius' }
  const source = readingSource(form)
  assert.deepEqual(source?.trigger, request().trigger)
  const value = triggerReading(source, [field])!
  const step = { ...first, args: [{ ...first.args[0], reading: value }] }
  const group = sequenceAction([step])
  assert.deepEqual(group.config.parameters.step1_arg0.root.path, path)
  assert.deepEqual(triggerField(value).path, path)
  assert.deepEqual(readSequence(group.config, group.options), [step])
  const legacy = request().branches[0].then[0].actions[0]
  delete legacy.options.labels.step1.fields[0].field
  assert.deepEqual(readSequence(legacy.configuration, legacy.options), [first, second])
})

test('a single fixed trigger uses the same device for the form, field preview and saved subscription', async t => {
  const form = toForm(request())
  const calls: string[] = []
  t.after(() => setSceneTestRequestHandler())
  setSceneTestRequestHandler(async (_, url) => {
    calls.push(String(url))
    return { result: { metadata: { properties: [{ id: calls.length === 1 ? 'local' : 'common' }] } } }
  })
  const metadata = useProductMetadata(() => form.productId, undefined, () => fixedTriggerDevice(form))
  await metadata.load()
  assert.equal(metadata.metadata.value.properties[0].id, 'local')
  assert.equal(readingSource(form)?.trigger.device.source, 'fixed')
  assert.deepEqual(readingSource(form)?.trigger, buildRequest(form).trigger)
  form.deviceIds.push('2')
  await metadata.load()
  assert.equal(metadata.metadata.value.properties[0].id, 'common')
  form.dynamicScope = true
  form.deviceIds = ['1']
  assert.equal(fixedTriggerDevice(form), undefined)
  assert.deepEqual(calls, ['/device-instance/1/detail', '/device-product/product'])
})

test('text matches use segmented fields for property and event triggers and round-trip both operators', () => {
  for (const kind of ['property', 'event'] as const) for (const term of ['like', 'nlike']) {
    const form = toForm(request())
    const id = 'status.code'
    const field = { id, name: id, type: 'string' as const, path: [kind === 'property' ? 'properties' : 'data', id] }
    Object.assign(form, { triggerKind: kind, propertyId: id, termType: term, termValue: '%ok%',
      eventId: 'alert', eventOutputId: id, eventTermType: term, eventTermValue: '%ok%' })
    const scene = JSON.parse(JSON.stringify(buildRequest(form, {}, field)))
    const branch = scene.branches[0]
    assert.deepEqual(branch.when, [])
    assert.deepEqual(branch.condition.inputs.v0.path, field.path)
    assert.equal(getSceneCompatibility(scene).supported, true)
    const decoded = toForm(scene)
    assert.equal(kind === 'property' ? decoded.termType : decoded.eventTermType, term)
    assert.deepEqual(JSON.parse(JSON.stringify(buildRequest(decoded))).branches[0].condition, branch.condition)
  }
})

test('only an explicitly typed null literal may omit its value in the server response', () => {
  const form = toForm(request())
  form.termType = 'notnull'
  const scene = JSON.parse(JSON.stringify(buildRequest(form, {}, reading)))
  const right = scene.branches[0].condition.expression.root.right
  delete right.value
  assert.equal(getSceneCompatibility(scene).supported, true)
  assert.equal(toForm(scene).termType, 'notnull')
  right.valueType = 'double'
  assert.equal(getSceneCompatibility(scene).supported, false)
})

test('scalar property and event thresholds share the declared path and round-trip independently of comparison rows', () => {
  for (const kind of ['property', 'event'] as const) {
    const form = toForm(request())
    form.triggerKind = kind
    const id = 'temperature.current'
    const field = { ...reading, id, path: [kind === 'property' ? 'properties' : 'data', id] }
    if (kind === 'property') {
      form.propertyId = id
      form.termType = 'gte'
    } else {
      form.eventId = 'alert'
      form.eventOutputId = id
      form.eventTermType = 'notnull'
    }
    form.comparisons = [{ left: triggerField(field), operator: 'lt', right: { value: 80 } }]
    const scene = JSON.parse(JSON.stringify(buildRequest(form, {}, field)))
    assert.equal(getSceneCompatibility(scene).supported, true)
    const branch = scene.branches[0]
    assert.deepEqual(branch.when, [])
    assert.deepEqual(Object.keys(branch.condition.inputs), ['v0'])
    assert.deepEqual(branch.condition.inputs.v0.path, field.path)
    assert.equal(branch.condition.expression.root.operands[0].operator, kind === 'property' ? 'ge' : 'ne')
    const decoded = toForm(scene)
    assert.equal(kind === 'property' ? decoded.propertyId : decoded.eventOutputId, id)
    assert.equal(kind === 'property' ? decoded.termType : decoded.eventTermType, kind === 'property' ? 'gte' : 'notnull')
    assert.deepEqual(JSON.parse(JSON.stringify(decoded.comparisons)), form.comparisons)
    assert.deepEqual(JSON.parse(JSON.stringify(buildRequest(decoded))).branches[0].condition, branch.condition)
    assert.equal(legacyId(form), id)
  }
  function legacyId(form: ReturnType<typeof toForm>) {
    const decoded = toForm(buildRequest(form))
    return form.triggerKind === 'property' ? decoded.propertyId : decoded.eventOutputId
  }
})

test('an older trigger preview cannot replace the declaration reloaded at save', async t => {
  const scope = effectScope()
  t.after(() => { scope.stop(); setSceneTestRequestHandler() })
  const form = reactive(toForm(request()))
  form.actions = []
  const calls: ((value: unknown) => void)[] = []
  setSceneTestRequestHandler(async (_, url) => {
    assert.equal(url, '/scene/trigger/fields')
    return new Promise(resolve => calls.push(resolve))
  })
  const editor = scope.run(() => useSceneOperations(form, ref([{ provider: 'thing-process' }])))!
  const latest = editor.refreshReading()
  const response = (type: string) => ({ result: [{ ...reading, valueType: { type } }] })
  calls[1](response('int'))
  assert.equal((await latest)?.integer, true)
  calls[0](response('double'))
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(editor.reading.value?.integer, true)
  form.deviceIds = ['2']
  const saving = editor.refreshReading()
  await nextTick()
  assert.equal(calls.length, 3)
  calls[2](response('double'))
  assert.deepEqual((await saving)?.path, reading.path)
  form.propertyId = ''
  await nextTick()
  assert.equal(editor.reading.value, undefined)
})

test('comparison accepts numeric readings while integer actions require an integral source', () => {
  const form = toForm(request())
  const input = { id: 'speed', name: 'speed', valueType: { type: 'int', unit: 'celsius' } }
  const source = (type: string) => triggerReading(readingSource(form), [{ ...input, id: reading.id, path: reading.path, valueType: { type }, unit: 'celsius' }])!
  const decimal = source('double'), integer = source('long')
  assert.ok(comparable(triggerField(decimal), triggerField(integer), 'gt'))
  assert.equal(acceptsReading(input, decimal), false)
  assert.equal(acceptsReading(input, integer), true)
  assert.equal(acceptsReading(input, reading), false)
  const step = { ...first, args: [{ ...first.args[0], reading: integer }] }
  const encoded = sequenceAction([step])
  assert.deepEqual(readSequence(encoded.config, encoded.options), [step])
  const target = { provider: 'source', capability: 'set', name: 'set', reliable: false,
    fields: [{ key: 'properties', nested: true, choices: [{ ...input, id: 'key' }] }] }
  assert.equal(matchesOperation(step, [target], decimal), false)
  assert.equal(matchesOperation(step, [target], integer), true)
  for (const [type, ok] of [['int', true], ['float', false]] as const) {
    form.triggerKind = 'event'
    Object.assign(form, { eventId: 'hot', eventOutputId: 'speed', eventTermValue: 0 })
    const event = triggerReading(readingSource(form), [{ ...input, path: ['data', input.id], valueType: { type }, unit: 'celsius' }])
    assert.equal(acceptsReading(input, event), ok)
    form.triggerKind = 'metric'
    form.metric = metricSelection({ id: 'c', state: 'enabled' }, { metricId: 'speed', publish: true, valueType: type, unit: 'celsius' })
    assert.equal(acceptsReading(input, triggerReading(readingSource(form), [{ ...input, path: ['value'], valueType: { type }, unit: 'celsius' }])), ok)
  }
})

function pumpModel(protocol: Record<string, unknown>, lookupKind = 'query') {
  const field = (id: string, type: string) => ({ id, name: id, valueType: { type } })
  const identity = field('operationId', 'string')
  return { providerId: 'pump', name: '泵', identity: false, metadata: { functions: [
    { id: 'adjust', name: '设置', inputs: [identity, field('error', 'boolean'), field('id', 'int')],
      expands: { functionKind: 'action', automatable: true, operationProtocol: { operationIdParameter: 'operationId', ...protocol } } },
    { id: 'status', name: '进度', inputs: [identity], expands: { functionKind: lookupKind } },
  ] } }
}

test('command input order is not part of a saved binding, but keys and types are', () => {
  const model = pumpModel({ durableIdempotency: true })
  const inputs = model.metadata.functions[0].inputs
  inputs.reverse()
  const options = operationOptions([model])
  assert.deepEqual(operationFields(options[0], second)?.map(item => item.input?.id), ['error', 'id'])
  assert.equal(matchesOperation(second, options, undefined, true), true)
  assert.equal(matchesOperation({ ...second, args: [second.args[0], second.args[0]] }, options), false)
  inputs[0].valueType.type = 'string'
  assert.equal(matchesOperation(second, operationOptions([model])), false)
  inputs[0].id = 'position'
  assert.equal(operationFields(operationOptions([model])[0], second), undefined)
})

test('only a saved legacy step can use an old source without an explicit automation flag', async t => {
  const model = pumpModel({})
  const expands = model.metadata.functions[0].expands
  Reflect.deleteProperty(expands, 'automatable')
  Object.assign(expands, { semanticTypes: ['scene:automatable'] })
  assert.deepEqual(operationOptions([model]), [])
  const scene = request()
  const entry = scene.branches[0].then[0].actions[0]
  const { config, options } = sequenceAction([second, second])
  Object.assign(entry, { configuration: config, options })
  const steps = entry.configuration.template.actions
  const migrateBack = (step: any) => {
    delete step.requireAutomation
    step.semanticTypes = ['scene:automatable']
  }
  migrateBack(steps.step1)
  setSceneTestRequestHandler(async (_method, url) => {
    if (url === '/scene/action/supports') return { result: [{ provider: 'thing-process' }] }
    if (url === '/relation/objects/pump/2/providers') return { status: 200, result: [model] }
    throw Error(String(url))
  })
  t.after(() => setSceneTestRequestHandler())
  assert.equal(await validateDraft(scene), false)
  migrateBack(steps.step2)
  assert.equal(await validateDraft(scene), true)
  Object.assign(expands, { automatable: false })
  assert.equal(await validateDraft(scene), false)
  Object.assign(expands, { automatable: true })
  assert.equal(await validateDraft(scene), true)
})

test('reliable submission needs host support and a current protocol on every target', async t => {
  const scene = request()
  const entry = scene.branches[0].then[0].actions[0]
  const other = { ...second, target: { ...second.target, id: '3' } }
  const action = sequenceAction([second, other], true)
  Object.assign(entry, { configuration: action.config, options: action.options })
  assert.equal(getSceneCompatibility(scene).supported, true)
  const durable = pumpModel({ durableIdempotency: true })
  const lookup = pumpModel({ lookup: 'status' })
  assert.deepEqual(operationOptions([durable])[0].fields.map(field => field.key), ['error', 'id'])
  let host = false, model = lookup
  setSceneTestRequestHandler(async (_method, url) => {
    if (url === '/scene/action/supports') return { result: [{ provider: 'thing-process', reliableExecution: host }] }
    if (url === '/relation/objects/pump/2/providers') return { status: 200, result: [durable] }
    if (url === '/relation/objects/pump/3/providers') return { status: 200, result: [model] }
    throw Error(String(url))
  })
  t.after(() => setSceneTestRequestHandler())
  assert.equal(await validateDraft(scene), false)
  host = true
  assert.equal(await validateDraft(scene), true)
  for (const flag of ['objectTypeQuery', 'batchOnly', 'dataPreparation']) {
    model = pumpModel({ lookup: 'status' })
    Object.assign(model.metadata.functions[1].expands, { [flag]: true })
    assert.equal(await validateDraft(scene), false)
  }
  model = pumpModel({ lookup: 'status' }, 'action')
  assert.equal(await validateDraft(scene), false)
  model = pumpModel({})
  assert.equal(await validateDraft(scene), false)
  assert.equal(entry.configuration.reliable, true)
  entry.configuration.reliable = false
  assert.equal(await validateDraft(scene), true)
})

test('only explicit capabilities of the process provider enable recovery and conditions', () => {
  const unrelated = { provider: 'other', reliableExecution: true, processInputs: true }
  assert.equal(processHost([unrelated]), undefined)
  assert.deepEqual(processHost([unrelated, { provider: 'thing-process' }]), { reliable: false, inputs: false })
  assert.deepEqual(processHost([{ provider: 'thing-process', reliableExecution: false, processInputs: true }]), { reliable: false, inputs: true })
  const invalid = JSON.parse('[{"provider":"thing-process","reliableExecution":"false","processInputs":"true"}]')
  assert.deepEqual(processHost(invalid), { reliable: false, inputs: false })
})

test('reordering preserves reliable intent and receipt semantics even when the host loses support', async t => {
  const accepted = { ...second, completion: 'accepted' as const }
  const other = { ...accepted, target: { ...second.target, id: '3' } }
  const form = reactive(defaultForm())
  form.actions = [sequenceAction([accepted, other])]
  const host = ref(true)
  const scope = effectScope()
  let requests = 0, durableIdempotency = true
  setSceneTestRequestHandler(async () => {
    requests++
    return { status: 200, result: [pumpModel({ durableIdempotency, completion: 'accepted' })] }
  })
  t.after(() => { scope.stop(); setSceneTestRequestHandler() })
  const editor = scope.run(() => useSceneOperations(form, computed(() => [{ provider: 'thing-process', reliableExecution: host.value }])))!
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(editor.canSubmitReliably.value, true)
  editor.setReliable(true)
  await nextTick()
  editor.move(1, -1)
  await nextTick()
  assert.deepEqual(editor.steps.value, [other, accepted])
  assert.equal(requests, 2, 'one preview request per target across reorder and selection')
  assert.equal(await editor.validate(), true)
  assert.equal(requests, 4, 'save must recheck both targets')
  durableIdempotency = false
  assert.equal(await editor.validate(), false)
  assert.deepEqual(editor.issue.value, { reason: 'noRecovery', index: 1, name: other.name })
  assert.equal(editor.reliable.value, true)
  host.value = false
  await nextTick()
  assert.equal(editor.canSubmitReliably.value, false)
  assert.equal(editor.issue.value?.reason, 'noHost')
  assert.equal(editor.reliable.value, true)
  assert.equal(await editor.validate(), false)
  editor.setReliable(false)
  assert.equal(await editor.validate(), true)
})

test('unsupported execution details, invalid references, missing labels and mixed groups cannot be silently overwritten', () => {
  for (const change of [
    (item: any) => { item.configuration.reliable = 'true' },
    (item: any) => { item.configuration.template.root.body[0].onRejected = [{ type: 'end' }] },
    (item: any) => { item.configuration.parameters.step1_arg0.root.path[0] = 'invalid' },
    (item: any) => { delete item.options.labels },
    (item: any) => { item.configuration.actions.step1.object.id = '$subject' },
  ]) {
    const scene = request()
    change(scene.branches[0].then[0].actions[0])
    assert.equal(getSceneCompatibility(scene).supported, false)
  }
  const scene = request()
  scene.branches[0].then[0].actions.push({ executor: 'delay', delay: { time: 1 } })
  assert.equal(getSceneCompatibility(scene).supported, false)
})

test('automatic actions require an explicit instance declaration and valid input type, unit, provider and target fields', () => {
  const input = { id: 'properties', valueType: { type: 'object', properties: [
    { id: 'key', name: '设定值', valueType: { type: 'double', unit: 'celsius', min: 0, max: 100 } },
  ] } }
  const metadata = { id: 'set', name: '调节', inputs: [input], expands: { functionKind: 'action', automatable: true } }
  const model = { providerId: 'source', identity: false, name: '来源', metadata: { functions: [metadata] } }
  const options = operationOptions([model])
  assert.ok(matchesOperation(first, options, reading))
  const constant = (value: number) => ({ ...first, args: [{ path: ['properties', 'key'], name: '设定值', value }] })
  assert.ok(matchesOperation(constant(31.257), options))
  Object.assign(input.valueType.properties[0].valueType, { scale: 2 })
  const scaled = operationOptions([model])
  assert.ok(!matchesOperation(constant(31.257), scaled))
  assert.ok(!matchesOperation(constant(1e-7), scaled))
  assert.ok(matchesOperation(constant(31.25), scaled))
  assert.ok(!matchesOperation(first, options, { ...reading, unit: 'watt' }))
  assert.ok(!matchesOperation(first, options, { ...reading, id: 'humidity' }))
  assert.ok(!matchesOperation({ ...first, provider: 'other' }, options, reading))
  assert.ok(!matchesOperation({ ...first, args: [{ path: ['properties', 'key'], name: '设定值', value: 101 }] }, options))
  metadata.expands.functionKind = 'query'
  assert.deepEqual(operationOptions([model]), [])
  metadata.expands.functionKind = 'action'
  metadata.expands.automatable = false
  Object.assign(metadata.expands, { semanticTypes: ['scene:automatable'] })
  assert.deepEqual(operationOptions([model]), [])
  Object.assign(metadata.expands, { automatable: 'true' })
  assert.deepEqual(operationOptions([model]), [])
  Reflect.deleteProperty(metadata.expands, 'automatable')
  assert.deepEqual(operationOptions([model]), [])
})

test('trigger success and missing, accepted or failed process results are distinct from completed work', () => {
  assert.equal(recordState({ id: 's', executor: 'scene' }).status, 'processing')
  const direct = { id: 'p', executor: 'scene', action: 'thing-process' }
  assert.equal(recordState(direct).status, 'warning')
  assert.equal(recordState({ ...direct, action: { value: direct.action }, attrs: { processResult: 'completed' } }).status, 'success')
  const nested = { id: 'p', executor: 'thing-process', attrs: { ruleActionSummary: { processResult: 'accepted' } } }
  assert.equal(recordState(nested).text, 'IotSceneLinkage.operations.accepted')
  assert.equal(canRefreshResult(nested), false)
  const attrs = { ruleActionSummary: { processResult: 'accepted', processExecutionId: 'run' } }
  assert.equal(canRefreshResult({ ...nested, attrs }), false)
  assert.equal(canRefreshResult({ ...nested, attrs: { ...attrs, processResult: 'pending' } }), true)
  assert.equal(canRefreshResult({ ...nested, attrs: { processResult: 'pending' } }), false)
  assert.equal(canRefreshResult({ ...nested, attrs: { ...attrs, processResult: 'completed' } }), false)
  assert.equal(recordState({ ...nested, attrs: { processResult: 'unavailable' } }).text, 'IotSceneLinkage.operations.unavailableResult')
  assert.equal(recordState({ ...nested, attrs: { ...nested.attrs, processResult: 'attention' } }).text, 'IotSceneLinkage.operations.attention')
  for (const [processResult, status] of [[undefined, 'warning'], ['pending', 'warning'], ['accepted', 'default'], ['failed', 'error'], ['completed', 'success']]) {
    assert.equal(recordState({ id: 'p', executor: 'thing-process', attrs: { processResult } }).status, status)
  }
})

test('event readings bind to the selected output, reject changed sources and preserve validity', () => {
  const form = defaultForm()
  Object.assign(form, { triggerKind: 'event', productId: 'p', eventId: 'hot', eventOutputId: 'temperature', eventTermValue: 0 })
  const field = { id: 'temperature', name: '最高温度', valueType: { type: 'double', unit: 'celsius' } }
  const event = triggerReading(readingSource(form), [{ ...field, path: ['data', field.id], unit: 'celsius' }])
  assert.equal(event?.eventId, 'hot')
  const step = { ...first, args: [{ ...first.args[0], reading: event }] }
  const group = sequenceAction([step], true, 45000)
  assert.deepEqual(group.config.parameters.step1_arg0.root.path, ['data', 'temperature'])
  assert.deepEqual(readSequence(group.config, group.options), [step])
  const options = [{ provider: 'source', capability: 'set', name: '设置', reliable: false,
    fields: [{ key: 'properties', nested: true, choices: [{ ...field, id: 'key' }] }] }]
  assert.equal(matchesOperation(step, options, event), true)
  assert.equal(matchesOperation(step, options, reading), false)
  assert.equal(readSequence({ ...group.config, validForMillis: 0 }, group.options), undefined)
  assert.equal(readSequence({ ...group.config, reliable: false }, group.options), undefined)
  const altered = structuredClone(group)
  altered.config.parameters.step1_arg0.root.path[0] = 'properties'
  assert.equal(readSequence(altered.config, altered.options), undefined)
  form.eventId = 'other'
  assert.equal(matchesOperation(step, options, triggerReading(readingSource(form), [{ ...field, path: ['data', field.id], unit: 'celsius' }])), false)
})

test('single metric binds the published value and retains configuration and output identity', () => {
  const form = defaultForm()
  const config = { id: 'pressure', state: 'enabled', name: 'Pressure' }
  const output = { metricId: 'avg', label: 'Mean', valueType: 'double', unit: 'kPa', publish: true }
  assert.equal(metricSelection(config, { ...output, publish: false }), undefined)
  assert.equal(metricSelection({ ...config, state: 'disabled' }, output), undefined)
  assert.equal(metricSelection(config, { ...output, valueType: 'object' }), undefined)
  form.triggerKind = 'metric'
  form.metric = metricSelection(config, output)
  const fields = [{ id: output.metricId, path: ['value'], name: output.label, valueType: { type: 'double' }, unit: 'kPa' }]
  const value = triggerReading(readingSource(form), fields)!
  const action = sequenceAction([{ ...first, args: [{ ...first.args[0], reading: value }] }])
  form.actions = [action]
  const scene = JSON.parse(JSON.stringify(mergeQuickDraft({}, buildRequest(reactive(form)))))
  assert.deepEqual(scene.trigger.configuration, { configId: 'pressure', outputId: 'avg' })
  assert.equal(scene.trigger.type, 'metric')
  assert.equal(getSceneCompatibility(scene).supported, true)
  assert.deepEqual(triggerReading(readingSource(toForm(scene)), fields), value)
  assert.deepEqual(Object.values<any>(action.config.parameters)[0].root.path, ['value'])
  assert.deepEqual(readSequence(action.config, action.options)?.[0].args[0].reading, value)
  Object.values<any>(action.config.parameters)[0].root.path = ['properties', 'avg']
  assert.equal(readSequence(action.config, action.options), undefined)
})

test('metric selection and summary distinguish equal names by the actual target or scope', () => {
  const output = { metricId: 'value', label: 'Pressure', valueType: 'double', publish: true }
  const config = { state: 'enabled', name: 'Config', targetType: 'device' }
  const t = (key: string, data?: Record<string, unknown>) => key + JSON.stringify(data || {})
  const one = metricSelection({ ...config, id: 'a', targetId: 'pump-1' }, output)!
  const two = metricSelection({ ...config, id: 'b', targetId: 'pump-2' }, output)!
  const all = metricSelection({ ...config, id: 'c', scope: 'type', targetId: '*' }, output)!
  const group = metricSelection({ ...config, id: 'd', scope: 'children', targetId: '*', ownerType: 'product', ownerId: 'pumps' }, output)!
  assert.notEqual(metricScopeText(one, t), metricScopeText(two, t))
  assert.match(metricScopeText(all, t), /allOfType.*device/)
  assert.match(metricScopeText(group, t), /product.*pumps.*device/)
  const form = defaultForm()
  form.triggerKind = 'metric'
  form.metric = one
  const saved = JSON.parse(JSON.stringify(mergeQuickDraft({}, buildRequest(form))))
  assert.deepEqual(saved.trigger.configuration, { configId: 'a', outputId: 'value' })
  assert.match(quickTriggerSummaryParts(toForm(saved), t).map(part => part.text).join(''), /pump-1/)
})

test('editing a metric scene rechecks the source even with constant parameters or legacy actions', async t => {
  let state = 'enabled'
  const calls: string[] = []
  setSceneTestRequestHandler(async (_, url) => {
    calls.push(String(url))
    if (url === '/metric/configs/c') return { result: { id: 'c', name: 'Config', state } }
    if (url === '/metric/configs/c/template') return { result: { outputs: [{ metricId: 'result', publish: true, valueType: 'double' }] } }
    throw Error(String(url))
  })
  t.after(() => setSceneTestRequestHandler())
  const form = defaultForm()
  form.triggerKind = 'metric'
  form.metric = { configId: 'c', outputId: 'result', name: 'Config', label: 'Result', type: 'number' }
  form.actions = [sequenceAction([second])]
  const scene = JSON.parse(JSON.stringify(mergeQuickDraft({}, buildRequest(form))))
  state = 'disabled'
  assert.ok(!await currentMetric(toForm(scene).metric!))
  assert.deepEqual(calls.sort(), ['/metric/configs/c', '/metric/configs/c/template'])
  const legacy = { ...scene, branches: [], actions: [{ executor: 'device' }] }
  assert.ok(!await currentMetric(toForm(legacy).metric!))
  state = 'enabled'
  assert.ok(await currentMetric(toForm(legacy).metric!))
})

test('metric selection reloads the authorized configuration and rejects a withdrawn output', async t => {
  let published = true
  setSceneTestRequestHandler(async (method, url) => {
    assert.equal(method, 'get')
    if (url === '/metric/configs/c') return { result: { id: 'c', state: 'enabled', name: 'Config' } }
    assert.equal(url, '/metric/configs/c/template')
    return { result: { outputs: [{ metricId: 'result', label: 'Result', publish: published, valueType: 'boolean' }] } }
  })
  t.after(() => setSceneTestRequestHandler())
  const selection = { configId: 'c', outputId: 'result', name: 'old', label: 'old', type: 'number' as const }
  assert.equal((await currentMetric(selection))?.type, 'boolean')
  published = false
  assert.equal(await currentMetric(selection), undefined)
})

test('trigger and directed relation bindings round-trip without freezing a preview identity', () => {
  const current = { ...first, target: { type: 'device', id: '$subject', name: '当前触发设备' } }
  const related = { ...second, target: { ...current.target,
    related: { objectType: 'space', relation: 'contains', options: { reverse: true },
      next: { objectType: 'pump', relation: 'controls' } } } }
  const group = sequenceAction([current, related], true)
  assert.deepEqual(group.config.targets?.step2, { objectType: 'device', objectId: '$subject', related: related.target.related })
  assert.ok(!('object' in (group.config.actions.step2 as object)))
  assert.deepEqual(group.config.subject?.root.entries.id.path, ['sourceId'])
  const form = toForm(request())
  form.actions = [group]
  const scene = JSON.parse(JSON.stringify(mergeQuickDraft({}, buildRequest(reactive(form)))))
  assert.equal(getSceneCompatibility(scene).supported, true)
  const saved = toForm(scene).actions[0]
  assert.deepEqual(readSequence(saved.config, saved.options), [current, related])
  const alarm = { ...second, target: { type: 'alarmOccurrence', id: '$subject', name: '本次告警', subjectKey: 'id' as const } }
  const alarmGroup = sequenceAction([alarm])
  assert.deepEqual(readSequence(alarmGroup.config, alarmGroup.options), [alarm])
  const confused = structuredClone(saved.config)
  confused.actions.step2.object = { type: 'pump', id: 'other' }
  assert.equal(readSequence(confused, saved.options), undefined)
  const extra = structuredClone(saved.config)
  extra.reply = { mode: 'reliable' }
  assert.equal(readSequence(extra, saved.options), undefined)
})

test('preview resolves once per directed path, rejects incomplete targets and rechecks the actual capability', async t => {
  const target = { type: 'device', id: '$subject', related: { relation: 'feeds', objectType: 'pump', options: { reverse: true } } }
  let hits = 0
  let result = { objects: [{ type: 'pump', id: 'two' }], limited: false }
  setSceneTestRequestHandler(async (_method, path, body, config) => {
    if (path === '/relation/objects/_resolve') {
      hits++
      assert.deepEqual(body, { objectType: 'device', objectId: 'one', related: target.related })
      assert.equal((config as any).params.limit, 2)
      return { status: 200, result }
    }
    assert.equal(path, '/relation/objects/pump/two/providers')
    return { status: 200, result: [{ providerId: 'pump', metadata: { functions: [{ id: 'adjust', name: '设置',
      expands: { functionKind: 'action', automatable: true } }] } }] }
  })
  t.after(() => setSceneTestRequestHandler())
  const subject = { type: 'device', id: 'one' }
  const catalog = await loadCatalogs([{ ...second, target }, { ...second, target }], targetReader(subject))
  assert.equal(hits, 1)
  assert.equal([...catalog.values()][0][0].capability, 'adjust')
  assert.equal(target.id, '$subject')
  result.limited = true
  await assert.rejects(targetReader(subject).actions(target))
  result = { objects: [], limited: false }
  await assert.rejects(targetReader(subject).actions(target))
  result.objects.push({ type: 'pump', id: 'one' }, { type: 'pump', id: 'two' })
  await assert.rejects(targetReader(subject).actions(target))
  assert.deepEqual(await targetReader({ type: 'space', id: 'one' }).actions(target), [])
})

const relatedValue: Operand = {
  object: { objectType: 'device', objectId: '$subject', related: { relation: 'feeds', objectType: 'pump' } },
  memberProvider: 'pump', property: 'setpoint', label: '设定温度', valueType: 'number', unit: 'celsius',
}

test('comparisons survive edit, export and removal without adding lookup or gate actions', () => {
  const form = toForm(request())
  form.termType = 'notnull'
  form.termValue = undefined
  form.comparisons = [
    { left: triggerField(reading), operator: 'gt', right: relatedValue },
    { left: relatedValue, operator: 'ge', right: { value: 0 } },
  ]
  const scene = JSON.parse(JSON.stringify(buildRequest(form)))
  const branch = scene.branches[0]
  assert.equal(getSceneCompatibility(scene).supported, true)
  assert.deepEqual(branch.then[0].actions.map((action: any) => action.executor), ['thing-process'])
  assert.deepEqual(branch.when, [{ column: 'properties.temperature.current', termType: 'notnull', value: { source: 'manual', value: 1 } }])
  assert.equal(toForm(scene).propertyId, 'temperature')
  assert.equal(toForm(scene).termValue, undefined)
  assert.equal(branch.condition.inputs.v1.unit, 'celsius')
  assert.deepEqual(branch.condition.inputs.v0.path, ['properties', 'temperature'])
  assert.equal(branch.condition.expression.root.operator, 'and')
  assert.equal(Object.keys(branch.condition.inputs).length, 2)
  assert.deepEqual(branch.condition.inputs.v1.object, relatedValue.object)
  assert.equal(branch.condition.inputs.v1.label, undefined)
  assert.deepEqual(JSON.parse(JSON.stringify(toForm(scene).comparisons)), form.comparisons)
  assert.deepEqual((toSceneTemplate(scene) as any).branches[0].condition, branch.condition)
  const edited = toForm(scene)
  edited.comparisons = []
  assert.equal(mergeQuickDraft(scene, buildRequest(edited)).branches[0].condition, null)
  branch.condition.expression.root.operator = 'or'
  assert.equal(getSceneCompatibility(scene).supported, false)
})

test('manual scenes keep overnight periods and typed false on the branch before the process', () => {
  const form = defaultForm()
  form.triggerKind = 'manual'
  form.actions = [sequenceAction([second])]
  form.additionalConditions = [{ type: 'timeRange', ranges: [{ start: '22:15', end: '06:30' }] }]
  const field: Operand = { object: { objectType: 'pump', objectId: '2' }, memberProvider: 'pump',
    property: 'paused', label: '暂停', valueType: 'boolean' }
  form.comparisons = [{ left: field, operator: 'eq', right: { value: false } }]
  const scene = JSON.parse(JSON.stringify(buildRequest(form)))
  const branch = scene.branches[0]
  assert.deepEqual(branch.then[0].actions.map((action: any) => action.executor), ['thing-process'])
  assert.deepEqual(branch.when[0].terms[0].terms.map((term: any) => term.value.value),
    [['22:15:00', '23:59:59'], ['00:00:00', '06:30:00']])
  assert.deepEqual(toForm(scene).comparisons[0].right, { value: false })
  assert.equal(comparable(field, { value: 0 }, 'eq'), false)
  assert.equal(comparable(field, { value: false }, 'gt'), false)
  assert.equal(comparable(relatedValue, { ...relatedValue, unit: 'bar' }, 'gt'), false)
})

test('recheck compares only declared current properties on the unique authorized endpoint', async t => {
  const form = toForm(request())
  form.comparisons = [{ left: triggerField(reading), operator: 'gt', right: relatedValue },
    { left: relatedValue, operator: 'ge', right: { value: 0 } }]
  let unit = 'celsius', hits = 0
  setSceneTestRequestHandler(async (_method, path) => {
    if (path === '/relation/objects/_resolve') return { status: 200, result: { objects: [{ type: 'pump', id: '2' }] } }
    assert.equal(path, '/relation/objects/pump/2/providers')
    hits++
    return { status: 200, result: [{ providerId: 'pump', metadata: { properties: [
      { id: 'setpoint', name: '设定温度', valueType: { type: 'double', unit }, expands: { objectSampleAccess: true } },
    ] } }] }
  })
  t.after(() => setSceneTestRequestHandler())
  const subject = triggerObject(form, [{ provider: 'device', subject: { type: 'device', idKey: 'sourceId' } }])
  assert.equal(await checkConditions(form, reading), false)
  assert.equal(await checkConditions(form, reading, targetReader(subject)), true)
  assert.equal(hits, 1)
  unit = 'bar'
  assert.equal(await checkConditions(form, reading, targetReader(subject)), false)
  assert.equal(await checkConditions(form, { ...reading, id: 'other' }, targetReader(subject)), false)
})

test('source declarations bind the same identity for comparisons and process actions', () => {
  const form = toForm(request())
  assert.equal(triggerObject(form, []), undefined)
  form.triggerKind = 'alarm'
  assert.deepEqual(triggerObject(form, [{ provider: 'alarm', subject: { type: 'occurrence', idKey: 'id' } }]),
    { type: 'occurrence', subjectKey: 'id' })
  form.triggerKind = 'metric'
  form.metric = { configId: 'current', outputId: 'temperature', name: '温度', label: '温度', type: 'number', targetType: 'pump', targetId: '*' }
  const subject = triggerObject(form, [{ provider: 'metric', subject: { typeKey: 'thingType', idKey: 'sourceId' } }])
  assert.deepEqual(subject, { type: 'pump', subjectTypeKey: 'thingType' })
  const operation = { ...second, target: { ...subject!, id: '$subject', name: '当前对象' } }
  const action = sequenceAction([operation])
  assert.deepEqual(action.config.subject?.root.entries.type, { type: 'reference', id: 'data', path: ['thingType'] })
  assert.deepEqual(readSequence(action.config, action.options)?.[0].target, operation.target)
})

test('object metadata offers only current scalar properties of available providers without metric management', async t => {
  const field = { id: 'temperature', name: '温度', valueType: { type: 'double' } }
  setSceneTestRequestHandler(async (_method, path) => {
    assert.equal(path, '/relation/objects/pump/providers')
    return { status: 200, result: [
      { providerId: 'offline', status: 'unavailable', metadata: { properties: [{ ...field, expands: { objectSampleAccess: true } }] } },
      { providerId: 'live', metadata: { properties: [field, { ...field, id: 'value', expands: { dataAccess: { current: 'read' } } }] } },
    ] }
  })
  t.after(() => setSceneTestRequestHandler())
  const fields = await targetReader({ type: 'pump' }).properties({ type: 'pump', id: '$subject' })
  assert.deepEqual(fields.map(item => [item.memberProvider, item.property]), [['live', 'value']])
})

test('trigger, comparison and action share declared scalar encodings without editing the source catalog', async t => {
  const fields = [
    { id: 'level', name: '等级', valueType: { type: 'enum', valueType: { type: 'int' }, elements: [{ value: '0' }] } },
    { id: 'enabled', name: '启用', valueType: { type: 'enum', valueType: { type: 'boolean' }, elements: [{ value: 'false' }] } },
    { id: 'code', name: '编码', valueType: { type: 'enum', valueType: { type: 'string' }, elements: [{ value: '001' }] } },
    { id: 'total', name: '合计', valueType: { type: 'decimal' } },
    { id: 'count', name: '数量', valueType: { type: 'integer' } },
  ]
  const model = { providerId: 'pump', identity: false, name: '泵', metadata: {
    properties: fields.map(field => ({ ...field, expands: { objectSampleAccess: true } })),
    functions: [{ id: 'adjust', name: '设置', inputs: fields, expands: { functionKind: 'action', automatable: true } }],
  } }
  const form = toForm(request())
  form.propertyId = 'level'
  const choices = fields.slice(0, 3).map(field => getValueOptions(field.valueType, { true: '是', false: '否' })?.[0].value)
  assert.deepEqual(choices, [0, false, '001'])
  assert.equal(triggerReading(readingSource(form), fields.map(item => ({ ...item, path: ['properties', item.id] })))?.type, 'number')
  setSceneTestRequestHandler(async () => ({ status: 200, result: [model] }))
  t.after(() => setSceneTestRequestHandler())
  const options = await targetReader().properties(second.target)
  assert.deepEqual(options.map(item => item.valueType), ['number', 'boolean', 'string', 'number', 'number'])
  const actions = operationOptions([model])
  const values = [0, false, '001', 1.5, 2]
  const args = fields.map(({ id, name }, index) => ({ path: [id], name, value: values[index] }))
  assert.equal(matchesOperation({ ...second, args }, actions), true)
  assert.equal(fields[0].valueType.elements?.[0].value, '0')
  args[4].value = 2.5
  assert.equal(matchesOperation({ ...second, args }, actions), false)
})

test('ambiguous enum codes never become selectable trigger, condition or action values', async t => {
  const metadata = parseProductMetadata(`{"properties":[{"id":"level","name":"等级","expands":{"objectSampleAccess":true},
    "valueType":{"type":"enum","valueType":{"type":"long"},"elements":[{"value":9007199254740992},{"value":9007199254740993}]}}]}`)
  const field = metadata.properties[0]
  assert.deepEqual(field.valueType.elements.map((item: { value: string }) => item.value), ['9007199254740992', '9007199254740993'])
  const form = toForm(request())
  form.propertyId = 'level'
  const model = { providerId: 'pump', name: '泵', identity: false, metadata: {
    properties: [field], functions: [{ id: 'adjust', name: '设置', inputs: [field],
      expands: { functionKind: 'action', automatable: true } }],
  } }
  setSceneTestRequestHandler(async () => ({ status: 200, result: [model] }))
  t.after(() => setSceneTestRequestHandler())
  for (const [type, values] of [['long', field.valueType.elements], ['int', [{ value: '1.5' }]],
    ['decimal', [{ value: '0.123456789123456789' }]]]) {
    field.valueType = { type: 'enum', valueType: { type }, elements: values }
    assert.equal(triggerReading(readingSource(form), [{ ...field, path: ['properties', field.id] }]), undefined)
    assert.deepEqual(await targetReader().properties(second.target), [])
    assert.deepEqual(operationOptions([model]), [])
  }
  assert.equal(comparable(triggerField(reading), { value: 2 ** 53 }, 'eq'), false)
  assert.throws(() => sequenceAction([{ ...second, args: [{ path: ['level'], name: '等级', value: 2 ** 53 }] }]))
})

test('comparison and action share a single authorized path lookup only for this validation', async t => {
  let resolves = 0, models = 0
  setSceneTestRequestHandler(async (_, url) => {
    if (url === '/relation/objects/_resolve') {
      resolves++
      return { status: 200, result: { objects: [{ type: 'pump', id: '2' }], limited: false } }
    }
    assert.equal(url, '/relation/objects/pump/2/providers')
    models++
    return { status: 200, result: [{ providerId: 'pump', metadata: {
      properties: [{ id: 'setpoint', name: '设定温度', valueType: { type: 'double', unit: 'celsius' }, expands: { objectSampleAccess: true } }],
      functions: [{ id: 'adjust', name: '设置', expands: { functionKind: 'action', automatable: true } }],
    } }] }
  })
  t.after(() => setSceneTestRequestHandler())
  const form = toForm(request())
  form.comparisons = [{ left: relatedValue, operator: 'gt', right: { value: 1 } }]
  const step = { ...second, target: { type: 'device', id: '$subject', related: relatedValue.object!.related } }
  for (const round of [1, 2]) {
    const read = targetReader({ type: 'device', id: 'one' })
    assert.equal(await checkConditions(form, undefined, read), true)
    const actions = await loadCatalogs([step], read)
    assert.equal([...actions.values()][0][0].capability, 'adjust')
    assert.deepEqual([resolves, models], [round, round])
  }
})

test('overlong relation paths cannot be reopened, previewed or used to check a comparison', async () => {
  const hop = { objectType: 'pump', relation: 'feeds' }
  const related = { ...hop, next: { ...hop, next: { ...hop, next: { ...hop, next: hop } } } }
  const target = { type: 'device', id: '$subject', related }
  const group = sequenceAction([{ ...second, target }])
  assert.equal(readSequence(group.config, group.options), undefined)
  const read = targetReader({ type: 'device' })
  await assert.rejects(read.actions(target), /Invalid relation path/)
  await assert.rejects(read.properties(target), /Invalid relation path/)
})

test('save commits the first draft before checking current capabilities and rejects a removed provider', async t => {
  const form = reactive(defaultForm())
  const scope = effectScope()
  t.after(() => scope.stop())
  const providers = ref([{ provider: 'thing-process' }])
  const editor = scope.run(() => useSceneOperations(form, providers))!
  let refreshes = 0
  const refresh = async () => {
    refreshes++
    assert.ok(form.process?.config?.template)
    providers.value = []
  }
  assert.equal(await editor.prepareSave(refresh), true)
  editor.editing.value = 0
  assert.equal(await editor.prepareSave(refresh), false)
  assert.equal(refreshes, 0)
  editor.pending.value = { dirty: true, operation: first }
  assert.equal(await editor.prepareSave(refresh), true)
  assert.equal(refreshes, 1)
  assert.equal(await editor.validate(), false)
  assert.equal(form.actions.length, 0)
  assert.ok(form.process)
})

test('the shared editor keeps the process and display options on the scene, and refuses unfinished edits', async t => {
  const form = reactive(defaultForm())
  const scope = effectScope()
  t.after(() => scope.stop())
  const editor = scope.run(() => useSceneOperations(form, ref([{ provider: 'thing-process' }])))!
  editor.editing.value = 0
  assert.equal(await editor.validate(), false)
  editor.apply(second)
  assert.equal(form.actions.length, 0)
  assert.ok(form.process)
  assert.equal(form.process.config?.template.id, 'scene-actions')
  form.process.options!.description = '保留'
  editor.editing.value = 1
  editor.apply(first)
  editor.move(1, -1)
  assert.equal(form.actions.length, 0)
  assert.ok(form.process)
  assert.equal(form.process.options?.description, '保留')
  assert.deepEqual(readSequence(form.process.config, form.process.options), [first, second])
  Object.assign(form, { triggerKind: 'manual', name: '自动处理' })
  const scene = JSON.parse(JSON.stringify(mergeQuickDraft({}, buildRequest(form))))
  const branch = scene.branches[0]
  assert.equal(branch.then, undefined)
  assert.deepEqual(branch.process, JSON.parse(JSON.stringify(form.process.config)))
  assert.equal(branch.options.processOptions.description, '保留')
  const imported = toSceneTemplate(scene) as typeof scene
  assert.equal(canCreateFromTemplate(imported), true)
  const reopened = toForm(imported)
  assert.deepEqual(readSequence(reopened.process?.config, reopened.process?.options), [first, second])
  assert.deepEqual(buildRequest(reopened).branches[0].process, branch.process)
  branch.then = [{ actions: [sequenceAction([second])] }]
  assert.equal(canCreateFromTemplate(scene), false)
  editor.remove(1)
  editor.remove(0)
  assert.equal(form.process, undefined)
  assert.equal(form.actions.length, 0)
})

const messages: Record<string, string> = { ...coreMessages, ...sceneMessages }
const translate = (key: string, values: Record<string, unknown> = {}) =>
  messages[key].replace(/\{([^}]+)\}/g, (_, name) => String(values[name]))

test('condition text uses readable paths and localized units without changing execution inputs', () => {
  const right = { ...relatedValue, relationNames: ['所在房间'] }
  const row = { left: triggerField(reading), operator: 'gt', right }
  const { condition, labels } = encodeConditions([row])
  assert.deepEqual(condition, encodeConditions([{ ...row, right: relatedValue }]).condition)
  const [saved] = decodeConditions(condition, labels)!
  assert.equal(comparisonText(saved, translate), '本次实测温度大于所在房间的设定温度')
  assert.equal(comparisonText({ ...row, operator: 'le', right: { value: 0 } }, translate), '本次实测温度小于等于0 ℃')
  assert.equal(comparisonText({ ...row, operator: 'ne', right: { value: null } }, translate), '本次实测温度不为空')
})

test('action summary and editable sentence use the same presentation, units and step order', () => {
  const step = { ...first, args: [{ path: ['set.point'], name: '设定温度', value: 26, unit: 'celsius' }] }
  const group = sequenceAction([step, { ...second, args: [] }])
  const presentations = new Map([['machine', { typeId: 'machine', fields: [], members: [{
    ref: { kind: 'action' as const, providerId: 'source', id: 'set' },
    label: () => '把温度调到', sentence: () => '让{target}{action}{value:set.point}',
  }] }]])
  const text = actionNodeSummaryParts({ executor: group.type, configuration: group.config, options: group.options },
    translate, { presentations }).map(item => item.text).join('')
  assert.equal(text, '让一号机把温度调到26 ℃，再让二号泵设置')
})

test('process steps follow the active host even when its capabilities arrive after setup', () => {
  const scope = effectScope()
  const inputs = ref(false)
  const editor = scope.run(() => useSceneOperations(reactive(defaultForm()), computed(() => [{ provider: 'thing-process', processInputs: inputs.value }])))!
  try {
    assert.equal(editor.conditions, false)
    inputs.value = true
    assert.equal(editor.conditions, true)
    inputs.value = false
    assert.equal(editor.conditions, false)
  } finally { scope.stop() }
})

test('an event output without a threshold survives a full save, including dotted field ids', () => {
  const form = defaultForm()
  Object.assign(form, { triggerKind: 'event', productId: 'p', deviceIds: ['1'], eventId: 'sample', eventOutputId: 'room.temp' })
  const source = triggerReading(readingSource(form), [{ id: 'room.temp', name: '温度', path: ['data', 'room.temp'], valueType: { type: 'double' }, unit: 'celsius' }])!
  form.actions = [sequenceAction([{ ...first, args: [{ ...first.args[0], reading: source }] }])]
  const saved = JSON.parse(JSON.stringify(mergeQuickDraft({}, buildRequest(form, {}, source))))
  assert.equal(getSceneCompatibility(saved).supported, true)
  const restored = toForm(saved)
  assert.equal(readingSource(restored)?.id, 'room.temp')
  assert.equal(restored.eventTermValue, undefined)
  assert.deepEqual(saved.branches[0].then[0].actions[0].configuration.parameters.step1_arg0.root.path, ['data', 'room.temp'])
  assert.equal(saved.branches[0].condition, null)
  restored.eventOutputId = undefined
  restored.actions = [sequenceAction([second])]
  const edited = mergeQuickDraft(saved, buildRequest(restored))
  assert.equal(toForm(edited).eventOutputId, undefined)
})

test('enum comparisons and saved thresholds are checked against the current domain', async () => {
  const form = toForm(request())
  const field = (codes: string[]) => triggerReading(readingSource(form), [{ id: reading.id, name: '状态', path: reading.path,
    valueType: { type: 'enum', valueType: { type: 'int' }, elements: codes.map(value => ({ value, text: value })) } }])!
  const live = field(['1', '2'])
  form.triggerReading = live
  form.termType = 'eq'
  form.termValue = 1
  assert.equal(await checkConditions(form, live), true)
  assert.equal(await checkConditions(form, field(['2', '3'])), false)
  const left = triggerField(live)
  assert.equal(comparable(left, { value: 1 }, 'gt'), false)
  assert.equal(comparable(left, triggerField(field(['2', '1'])), 'eq'), true)
  assert.equal(comparable(left, triggerField(field(['1', '3'])), 'eq'), false)
  assert.equal(comparable(left, triggerField({ ...reading, unit: undefined }), 'eq'), false)
})

test('editing a branch and wait checks the host, nested actions and readable fields', async t => {
  const form = defaultForm()
  const condition = { target: second.target, provider: 'pump', property: 'level', name: '水位',
    type: 'number' as const, maxAgeMillis: 60000, operator: 'gt', value: 3 }
  const action = processAction([{ ...condition, kind: 'branch', whenTrue: [second], whenFalse: [] },
    { ...condition, kind: 'wait', operator: 'le', timeoutMillis: 30000, stableMillis: 0 }])
  Object.assign(form, { triggerKind: 'manual', actions: [action] })
  const scene = JSON.parse(JSON.stringify(buildRequest(form)))
  let enabled = false, readable = true, allowed = true
  setSceneTestRequestHandler(async (_, url) => {
    if (url === '/scene/action/supports') return { result: [{ provider: 'thing-process', processInputs: enabled }] }
    if (url !== '/relation/objects/pump/2/providers') throw Error(String(url))
    return { status: 200, result: [{ providerId: 'pump', metadata: {
      properties: readable ? [{ id: 'level', name: '水位', valueType: { type: 'double' }, expands: { objectSampleAccess: true } }] : [],
      functions: [{ id: 'adjust', name: '设置', expands: { functionKind: 'action', automatable: allowed },
        inputs: [{ id: 'error', name: '复位', valueType: { type: 'boolean' } }, { id: 'id', name: '位置', valueType: { type: 'int' } }] }],
    } }] }
  })
  t.after(() => setSceneTestRequestHandler())
  assert.equal(await validateDraft(scene), false)
  enabled = true
  assert.equal(await validateDraft(scene), true)
  allowed = false
  assert.equal(await validateDraft(scene), false)
  allowed = true
  readable = false
  assert.equal(await validateDraft(scene), false)
})

test('a comparison keeps its source across serialization and cannot follow a different metric or event by path', async () => {
  const form = defaultForm()
  form.triggerKind = 'metric'
  const original = { ...reading, configId: 'inside', id: 'avg', path: ['value'] }
  form.comparisons = [{ left: triggerField(original), operator: 'gt', right: { value: 25 } }]
  const encoded = JSON.parse(JSON.stringify(encodeConditions(form.comparisons)))
  assert.equal(encoded.condition.inputs.v0.origin, undefined)
  form.comparisons = decodeConditions(encoded.condition, encoded.labels)!
  assert.equal(await checkConditions(form, original), true)
  assert.equal(await checkConditions(form, { ...original, id: 'max' }), false)
  assert.equal(await checkConditions(form, { ...original, configId: 'outside' }), false)
  const legacy = toForm({ ...request(), trigger: { type: 'metric', configuration: { configId: 'inside', outputId: 'avg' } },
    branches: [{ condition: encoded.condition, options: { conditionLabels: { v0: { label: '平均值' } } } }] })
  assert.equal(await checkConditions(legacy, original), true)
  assert.equal(await checkConditions(legacy, { ...original, configId: 'outside' }), false)
  form.comparisons = [{ left: triggerField({ ...reading, eventId: 'a' }), operator: 'gt', right: { value: 25 } }]
  assert.equal(await checkConditions(form, { ...reading, eventId: 'b' }), false)
})

test('multi triggers keep global time ranges and rate limits independent of the first state window', () => {
  const form = defaultForm()
  Object.assign(form, { name: 'State or online', triggerKind: 'state', productId: 'p', deviceIds: ['a'],
    deviceState: 'online', deviceStateTriggerMode: 'sustained', deviceStateSustainedTime: 30,
    process: processAction([second]), debounceEnabled: true, debounceTime: 90 })
  form.multiTriggers = [toMultiTriggerForm(form), toMultiTriggerForm({ ...form, triggerKind: 'online', deviceIds: ['b'] })]
  form.additionalConditions = [{ type: 'timeRange', source: 'effective-period', ranges: [{ start: '08:00', end: '20:00' }] }]
  for (const enabled of [false, true]) {
    form.debounceLimitEnabled = enabled
    const scene = JSON.parse(JSON.stringify(buildRequest(form)))
    assert.equal(getSceneCompatibility(scene).supported, true)
    const imported = parseSceneTemplate(scene, false)
    assert.equal(imported.supported, true)
    const opened = toForm(imported.data)
    assert.equal(opened.debounceEnabled, true)
    assert.equal(opened.debounceLimitEnabled, enabled)
    opened.name = 'Renamed'
    const saved = mergeQuickDraft(scene, buildRequest(opened))
    const branch = saved.branches[0]
    assert.deepEqual(branch.when, scene.branches[0].when)
    assert.equal(branch.when.length, 1)
    assert.equal(branch.shakeLimit.enabled, enabled)
    if (enabled) assert.equal(branch.shakeLimit.time, 90)
    assert.equal(saved.trigger.multi.triggers[0].shakeLimit.time, 30)
    assert.deepEqual(branch.process, scene.branches[0].process)
    scene.trigger.multi.triggers[0].shakeLimit.threshold = 3
    assert.equal(getSceneCompatibility(scene).supported, false)
  }
})

test('quick compatibility checks legacy root predicates in their original position', () => {
  for (const triggerKind of ['state', 'ai-event', 'property', 'event']) {
    const form = defaultForm()
    Object.assign(form, { name: 'Legacy predicate', triggerKind, productId: 'p', deviceIds: ['a'],
      deviceState: 'online', aiEvent: { condition: { column: 'hitResults', termType: 'eq', value: 1 } },
      propertyId: 'temperature', termValue: 15, eventId: 'sample', eventOutputId: 'temperature', eventTermValue: 15,
      process: processAction([second]) })
    const scene = JSON.parse(JSON.stringify(buildRequest(form)))
    assert.equal(getSceneCompatibility(scene).supported, true, triggerKind)
    scene.terms = scene.branches[0].when
    scene.branches[0].when = []
    assert.equal(scene.terms.length, 1)
    const supported = triggerKind === 'property' || triggerKind === 'event'
    assert.equal(getSceneCompatibility(scene).supported, supported, triggerKind)
    assert.equal(parseSceneTemplate(scene, false).supported, supported, triggerKind)
    if (supported) assert.deepEqual(buildRequest(toForm(scene)).branches[0].when, scene.terms)
  }
})

test('quick mode refuses a lossy legacy window or a second trigger predicate on edit and import', () => {
  const scene = request()
  scene.name = 'Legacy gate'
  const branch = scene.branches[0]
  const limit = { enabled: true, time: 60, threshold: 1, continuous: false, alarmFirst: true, outputFirst: true, rolling: false }
  branch.shakeLimit = limit
  assert.equal(getSceneCompatibility(scene).supported, true)
  for (const extra of [{ threshold: 3 }, { rolling: true }, { alarmFirst: false }, { outputFirst: false }]) {
    branch.shakeLimit = { ...limit, ...extra }
    assert.equal(getSceneCompatibility(scene).supported, false)
    assert.equal(parseSceneTemplate(scene, false).supported, false)
  }
  branch.shakeLimit = limit
  branch.when.push({ ...branch.when[0], column: 'properties.humidity.current' })
  assert.equal(getSceneCompatibility(scene).supported, false)
  assert.equal(parseSceneTemplate(scene, false).supported, false)
  scene.options.editorMode = 'detail'
  assert.deepEqual(parseSceneTemplate(scene, true).data?.branches[0].when, branch.when)
})

test('multi trigger leaves use independent segmented paths and keep the outer gate on reopen', async t => {
  const form = toForm(request())
  form.actions = [sequenceAction([second])]
  form.multiTriggers = ['room.temp', 'room.other'].map(propertyId => toMultiTriggerForm({ ...form, propertyId, termType: 'gt', termValue: 25 }))
  const target: Operand = { label: 'pressure', valueType: 'number', memberProvider: 'source', property: 'p',
    object: { objectType: 'pump', objectId: '2' } }
  form.comparisons = [{ left: target, operator: 'gt', right: { value: 0 } }]
  setSceneTestRequestHandler(async () => ({ result: ['room.temp', 'room.other'].map(id => ({ id,
    path: ['properties', id], name: id, valueType: { type: 'double' } })) }))
  t.after(() => setSceneTestRequestHandler(undefined))
  const scene = JSON.parse(JSON.stringify(buildRequest(await withTriggerFields(form))))
  scene.name = 'Signed readings'
  const imported = parseSceneTemplate(JSON.parse(JSON.stringify(toSceneTemplate(scene))), false)
  assert.equal(imported.supported, true)
  assert.deepEqual(imported.data?.trigger, scene.trigger)
  assert.deepEqual(imported.data?.branches[0].condition, scene.branches[0].condition)
  const leaves = scene.trigger.multi.triggers
  assert.deepEqual(leaves.map((item: any) => item.condition.inputs.v0.path), [['properties', 'room.temp'], ['properties', 'room.other']])
  assert.deepEqual(leaves.map((item: any) => item.terms), [[], []])
  assert.equal(getSceneCompatibility(scene).supported, true)
  const opened = toForm(scene)
  assert.deepEqual(opened.multiTriggers?.map(item => item.propertyId), ['room.temp', 'room.other'])
  assert.equal(opened.comparisons[0].left.property, 'p')
  assert.deepEqual(JSON.parse(JSON.stringify(buildRequest(opened))).trigger.multi.triggers.map((item: any) => item.condition),
    leaves.map((item: any) => item.condition))
})

test('a new trigger needs its declared field before any metadata arrives, even with a constant action', () => {
  const form = toForm(request())
  Object.assign(form, { triggerKind: 'property', propertyId: 'zone.temp', termType: 'notnull',
    legacyActions: false, triggerReading: undefined, comparisons: [], multiTriggers: undefined })
  assert.equal(usesTriggerReading(form, []), true)
  assert.equal(triggerReading(readingSource(form), []), undefined)
  const path = ['properties', 'zone.temp']
  const reading = triggerReading(readingSource(form), [{ id: 'zone.temp', path, valueType: { type: 'double' } }])!
  const scene = buildRequest(form, {}, reading)
  assert.deepEqual(scene.branches[0].when, [])
  assert.ok(Object.values(scene.branches[0].condition.inputs).some((input: any) => input.path?.[1] === 'zone.temp'))
  form.legacyActions = true
  assert.equal(usesTriggerReading(form, []), false)
})
