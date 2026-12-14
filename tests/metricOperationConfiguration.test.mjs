import test from 'node:test'
import assert from 'node:assert/strict'
import { createMetricLoader } from './helpers/metricRuntime.mjs'
import { effectScope, nextTick, reactive, ref } from 'vue'

test('fixed metric output refines only its value and retains quality and time metadata', async () => {
  const calls = []
  const load = createMetricLoader({
    './api': {
      metricApi: {
        definition: async (...args) => {
          calls.push(args)
          return {
            id: 'temperature',
            version: '3',
            inputDefinitions: [],
            parameterDefinitions: [],
            definitions: [
              { id: 'temperature', name: '复测温度', type: 'feature', calculator: { outputType: { type: 'double' } } }
            ],
            options: { i18nMessages: { 'rule.temperature.name': { en: 'Retest temperature' } } },
            outputs: [
              {
                metricId: 'temperature',
                unit: 'celsius',
                resultSemantics: { semanticId: 'temperature' }
              }
            ]
          }
        }
      }
    }
  })
  const { describeMetricOperation } = load('components/Metric/objectOperationConfiguration.ts')
  const metadata = {
    id: 'GetMetricLatestValueByTemplate',
    output: {
      type: 'object',
      properties: [
        { id: 'value', valueType: { type: 'unknown' }, expands: { i18nMessages: { name: { en: 'Generic value' } } } },
        { id: 'timestamp', valueType: { type: 'date' } },
        { id: 'quality', valueType: { type: 'object', properties: [{ id: 'valid', valueType: { type: 'boolean' } }] } }
      ]
    }
  }
  const original = structuredClone(metadata)
  const described = await describeMetricOperation({
    object: { type: 'device' },
    metadata,
    parameters: { templateId: 'temperature', templateVersion: '3', templateRevision: 2, output: 'temperature' }
  })
  assert.deepEqual(
    calls,
    [['temperature', '3', 2]],
    'saved definitions must read the exact revision without an object instance'
  )
  assert.deepEqual(described.output.properties[0].valueType, { type: 'double', unit: 'celsius' })
  assert.equal(described.output.properties[0].expands.semanticId, 'temperature')
  assert.equal(described.output.properties[0].name, '复测温度')
  assert.deepEqual(described.output.properties[0].expands.i18nMessages.name, { en: 'Retest temperature' })
  assert.deepEqual(described.output.properties.slice(1), metadata.output.properties.slice(1))
  assert.deepEqual(metadata, original)
  assert.equal(await describeMetricOperation({ object: { type: 'device' }, metadata, parameters: {} }), undefined)
  assert.equal(calls.length, 1)
})

test('a saved historical revision remains readable after the selectable definition changes', async (t) => {
  const snapshot = {
    id: 'reading',
    version: '1',
    name: 'Reading',
    definitions: [],
    inputDefinitions: [],
    parameterDefinitions: [],
    outputs: [{ metricId: 'value', label: 'Temperature', valueType: 'double', unit: 'celsius' }]
  }
  const calls = []
  const load = createMetricLoader({
    './api': {
      metricApi: {
        selectable: async () => [],
        definition: async (...args) => {
          calls.push(args)
          return snapshot
        }
      }
    }
  })
  const { useMetricOutputConfiguration, describeMetricOperation } = load(
    'components/Metric/objectOperationConfiguration.ts'
  )
  const props = reactive({
    object: { type: 'device' },
    parameters: { templateId: 'reading', templateVersion: '1', templateRevision: 1, output: 'value' },
    metadata: { id: 'read', output: { type: 'object', properties: [{ id: 'value', valueType: { type: 'unknown' } }] } }
  })
  const scope = effectScope()
  t.after(() => scope.stop())
  const editor = scope.run(() => useMetricOutputConfiguration(props, () => {}, ref('en')))
  await new Promise(setImmediate)
  await nextTick()
  await new Promise(setImmediate)
  assert.equal(editor.options.value.find((item) => item.value === editor.selected.value).label, 'Temperature')
  const described = await describeMetricOperation(props)
  assert.deepEqual(described.output.properties[0].valueType, { type: 'double', unit: 'celsius' })
  assert.ok(calls.every((args) => JSON.stringify(args) === JSON.stringify(['reading', '1', 1])))
})

test('definition selection works without an object ID and saves a fixed revision instead of a config ID', async (t) => {
  const declaration = (type) => ({
    id: `key-${type}`,
    name: `${type} reading`,
    revision: 4,
    released: true,
    available: true,
    template: {
      id: `${type}-reading`,
      version: '1',
      name: 'Reading',
      thingType: type,
      parameters: {},
      inputDefinitions: [],
      parameterDefinitions: [],
      definitions: [],
      options: { i18nMessages: { 'output.value.label': { en: 'Reading', zh: '读数' } } },
      outputs: [{ metricId: 'value', label: 'Reading', valueType: 'double', unit: 'celsius' }]
    }
  })
  const load = createMetricLoader({
    './api': { metricApi: { selectable: async () => [declaration('device'), declaration('asset')] } }
  })
  const { useMetricOutputConfiguration } = load('components/Metric/objectOperationConfiguration.ts')
  const props = reactive({ object: { type: 'device' }, metadata: { id: 'read' }, parameters: {} }),
    changes = []
  const scope = effectScope()
  t.after(() => scope.stop())
  const locale = ref('en')
  const editor = scope.run(() => useMetricOutputConfiguration(props, (value) => changes.push(value), locale))
  await new Promise(setImmediate)
  await nextTick()
  assert.equal(editor.options.value.length, 1)
  editor.select(editor.options.value[0].value)
  assert.deepEqual(changes, [
    { templateId: 'device-reading', templateVersion: '1', templateRevision: 4, output: 'value' }
  ])
  props.object.type = 'asset'
  await new Promise(setImmediate)
  await nextTick()
  assert.equal(editor.options.value.length, 1)
  assert.match(editor.options.value[0].value, /asset-reading/)
  locale.value = 'zh'
  assert.equal(editor.options.value[0].label, '读数')
})
