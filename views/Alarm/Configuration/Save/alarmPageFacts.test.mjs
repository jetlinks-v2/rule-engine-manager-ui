import assert from 'node:assert/strict'
import test from 'node:test'
import { createAlarmReadbackProvider, sceneMenu } from './alarmPageFacts.ts'

const permissionKey = 'rule-engine/Alarm/Configuration'
const id = 'saved-alarm'
const ok = result => ({ status: 200, result })
const context = { findCurrentMenu: code => ({ code }) }
const read = (overrides = {}, ctx = context) => createAlarmReadbackProvider({
  permissionKey,
  currentId: () => id,
  canRead: () => true,
  detail: async current => ok({ id: current, state: { value: 'enabled' }, description: 'private', modifyTime: 42 }),
  query: async () => ok({ total: 0, data: [] }),
  ...overrides,
}).getPageFacts(ctx)

test('readback uses the saved configuration and visible scene relation without exposing the source', async () => {
  const facts = await read({
    query: async args => {
      assert.deepEqual(args.terms, [{ type: 'and', terms: [{ column: 'id', termType: 'alarm-bind-rule', value: id }] }])
      assert.deepEqual(args.includes, ['id', 'state'])
      return ok({ total: 1, data: [{ id: 's1', state: { value: 'disable' }, name: 'private' }] })
    },
  })
  const { queriedAt, ...data } = facts
  assert.ok(Number.isFinite(queriedAt))
  assert.deepEqual(data, {
    basicInfoSaved: true, modifiedAt: 42, alarmEnabled: true,
    visibleLinkedSceneCount: 1, startedVisibleSceneCount: 0, notificationDelivered: null,
  })
})

test('saved settings and visible scenes are independent of sending or delivery', async () => {
  const basic = await read()
  assert.equal(basic.visibleLinkedSceneCount, 0)
  assert.equal(basic.notificationDelivered, null)
  const disabled = await read({
    detail: async () => ok({ id, state: { value: 'disabled' } }),
    query: async () => ok({ total: 1, data: [{ state: { value: 'started' } }] }),
  })
  assert.equal(disabled.alarmEnabled, false)
  assert.equal(disabled.startedVisibleSceneCount, 1)
  assert.equal(disabled.notificationDelivered, null)
})

test('missing id, hidden menu, mismatched detail and failed lookup never imply a saved setting', async () => {
  let calls = 0
  const detail = async () => { calls++; return ok({ id: 'other' }) }
  const query = async () => { calls++; return ok({}) }
  assert.equal(await read({ currentId: () => undefined, detail, query }), undefined)
  assert.equal(await read({ canRead: () => false, detail, query }), undefined)
  assert.equal(await read({ detail, query }, { findCurrentMenu: () => undefined }), undefined)
  assert.equal(calls, 0)
  assert.equal(await read({ detail, query }), undefined)
  assert.equal(await read({ detail: async () => { throw new Error('failed') }, query }), undefined)
  assert.equal(calls, 1)
})

test('a limited or unavailable scene page never supplies a fabricated zero or a full running count', async () => {
  let calls = 0
  const denied = await read({ canRead: code => code !== sceneMenu, query: async () => { calls++ } })
  assert.equal(calls, 0)
  assert.equal(denied.visibleLinkedSceneCount, null)
  const failed = await read({ query: async () => { throw new Error('failed') } })
  assert.equal(failed.basicInfoSaved, true)
  assert.equal(failed.visibleLinkedSceneCount, null)
  for (const page of [{ total: 2, data: [{ state: { value: 'disable' } }] }, { total: 1, data: [{}] }]) {
    const facts = await read({ query: async () => ok(page) })
    assert.equal(facts.visibleLinkedSceneCount, page.total)
    assert.equal(facts.startedVisibleSceneCount, null)
  }
})

test('switching the target during detail or losing visibility during the scene query discards the readback', async () => {
  let current = id
  let sceneCalls = 0
  assert.equal(await read({
    currentId: () => current,
    detail: async () => { current = 'other'; return ok({ id }) },
    query: async () => { sceneCalls++ },
  }), undefined)
  assert.equal(sceneCalls, 0)
  let visible = true
  assert.equal(await read({
    query: async () => { visible = false; return ok({ total: 0, data: [] }) },
  }, { findCurrentMenu: code => visible || code !== sceneMenu ? { code } : undefined }), undefined)
})
