import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import { effectScope, ref } from 'vue'
import { createMetricLoader, sourceRoot } from './helpers/metricRuntime.mjs'

const load = createMetricLoader({ [resolve(sourceRoot, 'components/Metric/api.ts')]: { metricApi: {} } })
const { createConfig } = load('components/Metric/service.ts')
const { templateReferenceStarter } = load('components/Metric/template/templateAuthoring.ts')
const { useMetricTemplates } = load('components/Metric/template/useMetricTemplates.ts')

const template = {
  id: 'reporting-health', version: '1', name: 'Reporting health',
  inputDefinitions: [], parameterDefinitions: [], definitions: [], outputs: [],
}

function useHttpCrypto(t) {
  let fill = 0
  t.mock.getter(globalThis, 'crypto', () => ({
    getRandomValues(bytes) {
      bytes.fill(fill)
      fill = 0xff
      return bytes
    },
  }))
}

for (const [kind, starter] of [
  ['built-in example', { id: template.id, template }],
  ['published template', templateReferenceStarter({ id: 'published', released: true, revision: 1, template })],
]) {
  test(`plain HTTP: create an independent draft from a ${kind}`, t => {
    useHttpCrypto(t)
    const scope = effectScope()
    try {
      const model = scope.run(() => useMetricTemplates(ref(true)))
      model.open(undefined, starter)
      assert.equal(model.draft.value.id, 'reporting-health-00000000')
      assert.equal(model.draft.value.options.authoring.reference.id, template.id)
      assert.equal(starter.template.id, template.id)
      model.open(undefined, starter)
      assert.equal(model.draft.value.id, 'reporting-health-ffffffff')
    } finally { scope.stop() }
  })
}

test('plain HTTP: new metric configurations retain distinct v4 UUID slots', t => {
  useHttpCrypto(t)
  const context = { ownerType: 'device', ownerId: 'device-1' }
  const first = createConfig(context)
  const second = createConfig(context)
  assert.equal(first.slot, '00000000-0000-4000-8000-000000000000')
  assert.equal(second.slot, 'ffffffff-ffff-4fff-bfff-ffffffffffff')
  assert.equal(first.targetType, 'device')
  assert.equal(first.targetId, 'device-1')
  assert.equal(first.state, 'disabled')
})
