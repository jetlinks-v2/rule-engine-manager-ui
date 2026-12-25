import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import { build } from 'esbuild'

const bundle = await build({
  stdin: { contents: "export * from './model'; export * from './catalog'", resolveDir: resolve(import.meta.dirname, '../views/BusinessGoal') },
  alias: { '@jetlinks-web-core': resolve(import.meta.dirname, '../../../jetlinks-web-core/src') },
  bundle: true, format: 'esm', write: false,
})
const { newDraft, intentOf, selectIntent, durationUnits, buildDefinition, readDraft, explain, outcome, linkKey, relationships, facts, typeOptions, timingChoices, supportsTiming, isMinuteField,
  scopeFields, fieldOption, factRequest, restoreSelections, memberKey, usable, outputKey, canAssess, covered } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const encode = value => JSON.parse(JSON.stringify(value))
const member = (objectType, memberId, providerId = objectType, kind = 'property') => ({ objectType, providerId, kind, memberId })
const temperature = { name: '室温', member: member('room', 'temperature'), kind: 'integer' }
const state = { name: '开放', member: member('room', 'state'), kind: 'boolean' }
const roomFields = [temperature, state]
const clause = (field, operator, value) => ({ member: field.member, operator, value })
const rooms = { relation: 'rooms', targetType: 'room', reverse: false }
const draft = { name: '开放房间温度达标', type: 'building', id: 'west', members: rooms,
  filters: [clause(state, 'eq', true)], operation: 'condition',
  conditions: [clause(temperature, 'ge', '18'), clause(temperature, 'le', '26')] }

test('single or related objects use the same typed conditions and read a fact once', () => {
  for (const scope of [{}, { type: 'room', id: 'one', members: undefined }]) {
    const value = encode(buildDefinition({ ...draft, ...scope }, roomFields, []))
    const rule = value.requirement
    assert.equal(rule.subjectInputs.length, 2)
    assert.equal(rule.applicableWhen.root.right.value, true)
    assert.equal(rule.condition.root.operator, 'and')
    const [min, max] = rule.condition.root.operands
    assert.equal(min.left.id, max.left.id)
    assert.deepEqual(max.right, { type: 'literal', valueType: 'decimal', value: '26' })
    assert.deepEqual(encode(buildDefinition(readDraft(value), roomFields, [])), value)
  }
})

test('absence, existence, and filtered existence preserve direction and use the same related object', () => {
  for (const operation of ['exists', 'notExists']) {
    const relation = { relation: 'locatedIn', targetType: 'room', reverse: true }
    for (const conditions of [[], [clause(state, 'eq', false), clause(temperature, 'gt', '20')]]) {
      const value = encode(buildDefinition({ ...draft, filters: [], members: undefined, operation, relation, conditions }, [], roomFields))
      assert.deepEqual(value.requirement.relation, relation)
      assert.equal(value.requirement.candidateInputs.length, conditions.length)
      if (conditions.length) assert.equal(value.requirement.condition.root.operands[0].right.value, false)
      else assert.equal(value.requirement.condition, undefined)
      assert.deepEqual(encode(buildDefinition(readDraft(value), [], roomFields)), value)
    }
  }
})

test('original owner goal and unrelated boolean references round trip without name matching', () => {
  for (const [type, targetType, field] of [['device', 'user', 'state'], ['contract', 'permit', 'approved']]) {
    const fact = { member: member(targetType, field), kind: 'boolean' }
    const definition = { name: '示例', subject: { type: type + 'Group', id: 'park',
      members: { relation: 'members', targetType: type, reverse: false } },
      requirement: { operation: 'exists', relation: { relation: 'responsible', targetType, reverse: false },
        subjectInputs: [], candidateInputs: [{ alias: 'active', member: fact.member, arguments: {} }],
        condition: { version: 1, root: { type: 'reference', id: 'active', path: [] } } } }
    assert.deepEqual(encode(buildDefinition(readDraft(definition), [], [fact])), definition)
  }
})

test('never rewrite advanced or stale definitions by dropping predicates or guessing another field', () => {
  const valid = encode(buildDefinition(draft, roomFields, []))
  for (const edit of [
    rule => { rule.condition.root.operator = 'or' },
    rule => { rule.subjectInputs[0].arguments = { window: 60 } },
    rule => { rule.applicableWhen.root.left.path = ['flag'] },
    rule => { rule.condition.root.operands[1].right.type = 'reference' },
    rule => { rule.subjectInputs[0].member.objectId = 'different' },
  ]) {
    const value = encode(valid)
    edit(value.requirement)
    assert.equal(readDraft(value), undefined)
  }
  assert.equal(readDraft({ name: '别名', requirementRef: 'other' }), undefined)
  assert.equal(readDraft({ name: '指标', subject: { type: 'room', id: 'a' }, metric: {} }), undefined)
  assert.equal(buildDefinition(draft, [state], []), undefined)
  assert.equal(buildDefinition({ ...draft, conditions: [clause(temperature, 'ge', '23.5')] }, roomFields, []), undefined)
  assert.equal(buildDefinition({ ...draft, conditions: [] }, roomFields, []), undefined)
})

test('only named scalar properties and argument-free instance queries are offered', () => {
  const query = { id: 'latest', name: '剩余量', output: { type: 'double' }, expands: { functionKind: 'query' } }
  const fields = facts('warehouse', [{ providerId: 'offline', status: 'unavailable' }, { providerId: 'inventory', name: '库存', metadata: {
    properties: [
      { id: 'type', name: '类型', valueType: { type: 'enum', elements: [{ text: '普通', value: 0 }] } },
      { id: 'unlabelled', valueType: { type: 'string' } },
      { id: 'secret', name: '密钥', valueType: { type: 'password' } },
      { id: 'details', name: '内容', valueType: { type: 'object' } },
    ],
    functions: [query, { ...query, inputs: [{ id: 'from' }] }, ...[{ batchOnly: true }, { dataPreparation: true },
      { objectTypeQuery: true }, { functionKind: 'action' }].map(flags => ({ ...query, expands: { ...query.expands, ...flags } }))],
  } }], '是', '否')
  assert.deepEqual(fields.map(item => item.member.memberId), ['type', 'latest'])
  const value = buildDefinition({ ...draft, type: 'warehouse', members: undefined,
    filters: [clause(fields[0], 'eq', 0)], conditions: [clause(fields[1], 'ge', '0.1')] }, fields, [])
  assert.equal(value.requirement.subjectInputs[1].member.kind, 'query')
  assert.equal(value.requirement.applicableWhen.root.right.value, 0)
  assert.equal(buildDefinition(readDraft(value), [{ ...fields[0], choices: [] }, fields[1]], []), undefined)
})

test('relation identity includes target type and direction, and hidden types stay hidden', () => {
  const types = typeOptions([{ id: 'room', name: '房间' }, { id: 'hidden', name: '隐藏', expands: { catalogVisible: false } }])
  const links = relationships('room', [{ ...rooms, name: '上级', reverseName: '下级' }, { ...rooms, name: '隐藏', targetType: 'hidden' }], types)
  assert.deepEqual(links.map(option => option.label), ['上级 · 房间', '下级 · 房间'])
  assert.notEqual(linkKey(links[0].link), linkKey(links[1].link))
  assert.notEqual(linkKey(rooms), linkKey({ ...rooms, targetType: 'hall' }))
})

test('an incomplete search cannot be presented as proof of absence', () => {
  assert.equal(explain({ status: 'unknown', reason: 'incomplete' }, 'notExists'), 'incomplete')
  assert.equal(explain({ status: 'violated', witness: {} }, 'notExists'), 'prohibited')
  assert.equal(explain({ status: 'violated', dependencies: [{}] }, 'exists'), 'noQualified')
  assert.equal(explain({ status: 'violated', dependencies: [{}], timeline: { handling: [] } }, 'exists'), 'notFound')
  assert.equal(explain({ status: 'violated', dependencies: [{}], candidates: false }, 'exists'), 'notFound')
  assert.equal(outcome({ enabled: true, satisfied: 0, violated: 0, uncertain: 0 }), 'none')
  assert.equal(outcome({ enabled: true, satisfied: 3, uncertain: 1 }), 'unconfirmed')
})

test('same labels from another source or changed types never authorize a stale comparison', () => {
  const restored = readDraft(encode(buildDefinition(draft, roomFields, [])))
  const changed = { ...temperature, member: { ...temperature.member, providerId: 'another' } }
  assert.equal(buildDefinition(restored, [changed, state], []), undefined)
  assert.equal(buildDefinition(restored, [{ ...temperature, kind: 'string' }, state], []), undefined)
  assert.equal(buildDefinition({ ...restored, conditions: Array(43).fill(restored.conditions[0]) }, roomFields, []), undefined)
  const options = facts('room', [{ providerId: 'water', name: '水质', metadata: { properties: [
    { id: 'pH', name: 'pH', valueType: { type: 'double' } },
  ] } }], '是', '否')
  assert.equal(options[0].name, '水质 · pH')
})

test('direct membership requirements are selectable without an indicator or a numeric threshold', () => {
  const status = { member: member('user', 'state'), kind: 'boolean', name: '用户状态' }
  const org = { ...newDraft(), type: 'org', id: 'operations', name: '清理禁用账号的直接角色',
    members: { relation: 'org', targetType: 'user', reverse: true } }
  assert.equal(buildDefinition(org, [status], []), undefined)
  const revoke = encode(buildDefinition({ ...org, operation: 'notExists', filters: [clause(status, 'eq', false)],
    relation: { relation: 'role', targetType: 'role', reverse: false } }, [status], []))
  assert.equal(revoke.requirement.applicableWhen.root.right.value, false)
  assert.equal(revoke.requirement.condition, undefined)
  assert.equal(revoke.metric, undefined)
  const staffing = encode(buildDefinition({ ...newDraft(), type: 'role', id: 'oncall', name: '应急角色必须有可用账号',
    operation: 'exists', relation: { relation: 'role', targetType: 'user', reverse: true },
    conditions: [clause(status, 'eq', true)] }, [], [status]))
  assert.equal(staffing.requirement.condition.root.right.value, true)
  assert.deepEqual(encode(buildDefinition(readDraft(staffing), [], [status])), staffing)
  assert.deepEqual(encode(buildDefinition(readDraft(revoke), [status], [])), revoke)
})

test('a periodic requirement selects the history and keeps the numeric standard separate', () => {
  const reading = { ...temperature, history: true }
  const timing = { type: 'perPeriod', zone: 'Asia/Shanghai', period: 'day', minutes: 5, cases: [], pending: [],
    sample: reading.member }
  const assessment = { minimum: 99, groupBy: 'root' }
  const value = encode(buildDefinition({ ...draft, timing, assessment, conditions: [] }, [reading, state], []))
  assert.equal(value.requirement.timing.duration.minutes, 5)
  assert.equal(value.requirement.timing.sample.member.memberId, 'temperature')
  assert.deepEqual(value.assessment, assessment)
  assert.equal(buildDefinition(readDraft(value), roomFields, []), undefined)
  assert.deepEqual(encode(buildDefinition(readDraft(value), [reading, state], [])), value)
  assert.equal(buildDefinition({ ...draft, timing: { ...timing, minutes: 7 } }, [reading, state], []), undefined)
})

test('occurrences can set different deadlines from original facts and recognize the same attempt', () => {
  const start = { name: '登记时间', member: member('room', 'start'), kind: 'integer', time: true }
  const finish = { name: '完成时间', member: member('record', 'finish'), kind: 'integer', time: true }
  const status = { name: '复核状态', member: member('record', 'status'), kind: 'string' }
  const cases = [true, false].map((value, i) => ({ when: [clause(state, 'eq', value)], minutes: i ? 4320 : 1440 }))
  const timing = { type: 'perOccurrence', zone: 'Asia/Shanghai', period: 'month', cases, startedAt: start.member,
    fulfilledAt: finish.member, pending: [clause(status, 'eq', 'waiting')] }
  const source = { ...draft, filters: [], timing, operation: 'exists', conditions: [clause(status, 'eq', 'accepted')],
    relation: { targetType: 'record', relation: 'associated', reverse: false } }
  const value = encode(buildDefinition(source, [start, state], [finish, status]))
  assert.deepEqual(value.requirement.timing.duration.cases.map(row => row.minutes), [1440, 4320])
  assert.equal(value.requirement.candidateInputs.length, 2)
  assert.deepEqual(encode(buildDefinition(readDraft(value), [start, state], [finish, status])), value)
  assert.equal(buildDefinition(source, [start, state], [status]), undefined)
  assert.equal(buildDefinition({ ...source, timing: { ...timing, cases: [cases[0], cases[0]] } }, [start, state], [finish, status]), undefined)
})

test('history and time fields come from declared capabilities, never from business names', () => {
  const result = facts('unit', [{ providerId: 'meter', identity: true, metadata: { properties: [
    { id: 'x', name: '历史值', valueType: { type: 'double' }, expands: { dataAccess: { history: 'query', pageSize: 200 } } },
    { id: 'y', name: '登记时间', valueType: { type: 'date' } },
    { id: 'sampledAt', name: '采集时间', valueType: { type: 'string' } },
  ] } }], '是', '否')
  assert.deepEqual(result.filter(f => f.time).map(f => f.member.memberId), ['y'])
  assert.deepEqual(result.filter(f => f.history).map(f => f.member.memberId), ['x'])
})

test('a duration supplied by an original numeric fact survives editing without retaining the sample identity', () => {
  const interval = { name: '间隔', member: member('room', 'interval'), kind: 'integer', unit: 'minutes' }
  const reading = { ...temperature, history: true }
  const fields = [interval, reading, state]
  const timing = { type: 'perPeriod', zone: 'UTC', period: 'day', field: interval.member, cases: [], pending: [], sample: reading.member }
  const value = encode(buildDefinition({ ...draft, timing, conditions: [] }, fields, []))
  assert.equal(value.requirement.subjectInputs.find(i => i.alias === value.requirement.timing.duration.field).member.memberId, 'interval')
  assert.equal(value.requirement.timing.sample.member.objectId, undefined)
  assert.deepEqual(encode(buildDefinition(readDraft(value), fields, [])), value)
  assert.equal(buildDefinition({ ...draft, timing: { ...timing, field: state.member }, conditions: [] }, fields, []), undefined)
})

test('capability discovery is independent of business labels, ids and industry', () => {
  const discover = properties => facts('arbitrary', [{ providerId: 'anonymous', identity: true, metadata: { properties } }], '是', '否')
  const numeric = { id: 'completedAt', name: '登记时间', valueType: { type: 'long' } }
  const unsupported = discover([numeric, { ...numeric, id: 'energy', name: '电量', expands: { dataAccess: { history: 'broken' } } }])
  assert.deepEqual(timingChoices(unsupported, true), ['current'])
  assert.equal(isMinuteField(unsupported[0]), false)
  const any = discover([
    { ...numeric, id: 'a', name: '甲', expands: { semanticRole: 'recordedAt' } },
    { ...numeric, id: 'b', name: '乙', expands: { dataAccess: { history: 'read', pageSize: 20 } } },
    { ...numeric, id: 'c', name: '丙', valueType: { type: 'int', unit: 'minutes' } },
    { ...numeric, id: 'd', name: '丁', valueType: { type: 'string' }, expands: { reference: { targetType: 'another' } } },
    { ...numeric, id: 'e', name: '戊', expands: { semanticRole: 'identity' } },
  ])
  for (const expands of [{ semanticRole: 'subjectId' }, { semanticRole: 'quality' }, { graphSubject: true }]) {
    assert.deepEqual(timingChoices(discover([{ ...numeric, valueType: { type: 'date' }, expands }]), true), ['current'])
  }
  assert.equal(any.length, 4)
  assert.equal(any[3].reference.targetType, 'another')
  assert.equal(isMinuteField(any[2]), true)
  assert.deepEqual(timingChoices(any, false), ['current', 'perPeriod'])
  assert.deepEqual(timingChoices(any, true), ['current', 'perPeriod', 'perOccurrence'])
  assert.ok(supportsTiming(any, 'perOccurrence'))
  assert.equal(supportsTiming(any, 'perPeriod'), false)
  assert.ok(supportsTiming([...any, ...discover([{ id: 'z', name: '另一时间', valueType: { type: 'date' } }])], 'perPeriod'))
})

test('only common facts can narrow the scope, and history coverage is checked separately', () => {
  const row = (id, contract, unit, covered, historical, ambiguous = 0) => ({
    providerId: 'room', identity: true, kind: 'property', contract, covered, historical, ambiguous, uniformMember: true,
    metadata: { id, name: '读数', valueType: { type: 'double', unit } },
  })
  const fields = (total, ...rows) => scopeFields('room', { total, fields: rows }, '是', '否')
  const a = row('temp', 'a'.repeat(64), '℃', 2, 1)
  const b = row('temp', 'b'.repeat(64), '℉', 1, 1)
  const base = fields(2, a, b)
  const common = base.find(f => f.unit === '℃')
  const partial = base.find(f => f.unit === '℉')
  assert.notEqual(memberKey(common.member), memberKey(partial.member))
  assert.ok(usable(common))
  const legacy = member('room', 'temp')
  assert.equal(restoreSelections([common], [legacy])[0].member.contract, undefined)
  const savedReference = { ...legacy, contract: 'c'.repeat(64) }
  const previous = { ...legacy, contract: 'e'.repeat(64) }
  const upgraded = fields(2, { ...a, originalContract: savedReference.contract, previousContract: previous.contract })
  assert.deepEqual(restoreSelections(upgraded, [previous])[0].member, previous)
  const reduced = fields(3, { ...a, previousContract: previous.contract })
  assert.equal(restoreSelections(reduced, [previous])[0].member.contract, a.contract)
  assert.deepEqual(restoreSelections(upgraded, [savedReference])[0].member, savedReference)
  assert.equal(restoreSelections(upgraded, [{ ...savedReference, providerId: 'other' }])[0].member.contract, a.contract)
  assert.equal(restoreSelections(base, [savedReference]).find(f => f.unit === '℃').member.contract, a.contract)
  const incomplete = fields(3, { ...a, originalContract: savedReference.contract })
  assert.equal(restoreSelections(incomplete, [savedReference])[0].member.contract, a.contract)
  const mixed = fields(2, { ...a, uniformMember: false })
  assert.equal(restoreSelections(mixed, [legacy])[0].member.contract, a.contract)
  assert.equal(usable(common, true), false)
  const label = (_, { count, total }) => count + '/' + total
  assert.match(fieldOption(partial, label).label, /℉ · 1\/2/)
  assert.equal(fieldOption(partial, label).disabled, true)
  assert.equal(fieldOption(common, label, true).disabled, true)
  assert.equal(factRequest({ ...draft, filters: [clause(partial, 'le', '2')] }, base), undefined)
  const filtered = { ...draft, filters: [clause(common, 'ge', '1')], conditions: [],
    timing: { type: 'perPeriod', zone: 'UTC', period: 'day', minutes: 5, cases: [], pending: [], sample: partial.member } }
  const request = factRequest(filtered, base)
  assert.equal(request.subjectInputs[0].contract, a.contract)
  assert.equal(buildDefinition(filtered, base, []), undefined)
  const narrowed = fields(1, b)
  const saved = encode(buildDefinition(filtered, narrowed, [], [], base))
  assert.equal(saved.requirement.timing.sample.contract, b.contract)
  assert.equal(saved.requirement.timing.sample.member.contract, undefined)
  const edited = readDraft(saved)
  const next = fields(1, { ...b, metadata: { ...b.metadata, id: 'other' } })
  const renamed = fields(1, { ...b, originalContract: b.contract, contract: 'd'.repeat(64) })
  const kept = restoreSelections(renamed, [edited.timing.sample])
  assert.deepEqual(encode(buildDefinition(edited, kept, [], [], base)), saved)
  const bound = restoreSelections(next, [edited.timing.sample])
  assert.deepEqual(encode(buildDefinition(edited, bound, [], [], base)), saved)
  assert.equal(usable(fields(1, { ...a, covered: 1, ambiguous: 1 })[0]), false)
  assert.ok(usable(fields(0, { ...a, covered: 0, historical: 0 })[0]))
})

test('partial completion or interval timestamps cannot make a related path appear valid', () => {
  const start = { ...temperature, time: true }
  const end = { ...start, member: member('room', 'end'), coverage: { total: 2, covered: 1, historical: 0, ambiguous: 0 } }
  assert.equal(supportsTiming([end], 'perOccurrence'), false)
  assert.equal(supportsTiming([start, end], 'perPeriod'), false)
})

test('first page reuses only the matching authorized selection and supports older services', async () => {
  const source = await build({
    stdin: { contents: "export * from './initialSelection';export {shallowRef,effectScope} from 'vue'; export {goalsApi as api} from '../../api/business-goals'",
      resolveDir: resolve(import.meta.dirname, '../views/BusinessGoal') },
    plugins: [{ name: 'goal-api', setup(build) {
      build.onResolve({ filter: /api\/business-goals$/ }, () => ({ path: 'goals', namespace: 'goal-test' }))
      build.onLoad({ filter: /.*/, namespace: 'goal-test' }, () => ({ contents: 'export const goalsApi = {}' }))
    } }],
    bundle: true, format: 'esm', write: false, define: { 'process.env.NODE_ENV': '"production"' },
  })
  const { initialSelection, api } = await import('data:text/javascript;base64,' +
    Buffer.from(source.outputFiles[0].contents).toString('base64'))
  const calls = []
  api.get = async id => { calls.push(id); return { id } }
  const page = { items: [{ id: 'a' }], initial: { id: 'a', revision: 2 } }
  assert.equal(await initialSelection(page), page.initial)
  assert.equal(await initialSelection({ items: [], initial: page.initial }), undefined)
  assert.equal(await initialSelection(page, 'b', AbortSignal.abort()), undefined)
  assert.deepEqual(calls, [])
  assert.equal((await initialSelection(page, 'b')).id, 'b')
  assert.equal((await initialSelection({ items: page.items })).id, 'a')
  assert.equal((await initialSelection({ ...page, initial: { id: 'b' } })).id, 'a')
  assert.deepEqual(calls, ['b', 'a', 'a'])
})

test('progress opens without member queries and discards stale pages and names after a scope change', async () => {
  const source = await build({
    stdin: { contents: "export * from './useGoalResults';export {shallowRef,effectScope} from 'vue'; export {goalsApi as api} from '../../api/business-goals'",
      resolveDir: resolve(import.meta.dirname, '../views/BusinessGoal') },
    plugins: [{ name: 'goal-api', setup(build) {
      build.onResolve({ filter: /api\/business-goals$/ }, () => ({ path: 'goals', namespace: 'goal-test' }))
      build.onLoad({ filter: /.*/, namespace: 'goal-test' }, () => ({ contents: 'export const goalsApi = {}' }))
    } }],
    bundle: true, format: 'esm', write: false, define: { 'process.env.NODE_ENV': '"production"' },
  })
  const { api, useGoalResults, shallowRef, effectScope } =
    await import('data:text/javascript;base64,' + Buffer.from(source.outputFiles[0].contents).toString('base64'))
  const old = { resultVersion: 'v1', periodStart: 0, periodEnd: 100, subjects: 50000 }
  const current = shallowRef(old)
  const selected = shallowRef({ id: 'check', progress: old })
  const calls = []
  let rejectCount = 0
  const denied = []
  const scope = effectScope()
  const view = scope.run(() => useGoalResults(current, selected, value => { rejectCount++; denied.push(value) }))
  let complete
  api.subjects = (id, query, signal) => {
    calls.push({ id, query, signal })
    return new Promise(resolve => { complete = resolve })
  }
  api.names = async rows => { calls.push(rows); return new Map() }
  assert.equal(calls.length, 0)
  const upcoming = []
  api.pending = async (id, query) => {
    upcoming.push({ id, query })
    return { items: [{ subject: { type: 'finding', id: 'f' }, startedAt: 10, deadline: 50, reason: 'notDue' }],
      next: query.cursor ? undefined : 'due-page-2' }
  }
  await view.showPending(50)
  assert.equal(upcoming.length, 0)
  const indexed = { ...old, checkedAt: 30, outlook: { pendingReady: true, notDue: 33, nextDeadline: 50 } }
  selected.value = { id: 'check', progress: indexed }
  current.value = indexed
  await view.showPending(30)
  await view.showPending(50)
  assert.equal(view.state.page.items[0].deadline, 50)
  assert.equal(view.state.dueBefore, 50)
  await view.showSubjects(undefined, 'next')
  assert.deepEqual(upcoming[1], { id: 'check', query: { resultVersion: 'v1', dueBefore: 50, size: 20, cursor: 'due-page-2' } })
  await view.showPending(70)
  assert.equal(upcoming[2].query.cursor, undefined)
  current.value = old
  selected.value = { id: 'check', progress: old }
  assert.equal(view.state.page, undefined)
  assert.equal(view.state.dueBefore, undefined)
  calls.length = 0
  const abandoned = view.showSubjects('missed')
  assert.equal(calls[0].query.resultVersion, 'v1')
  assert.equal(calls[0].query.filter, 'missed')
  current.value = { ...old, resultVersion: 'v2' }
  selected.value = { id: 'second', progress: current.value }
  complete({ items: [{ subject: { type: 'a', id: 'hidden' } }] })
  await abandoned
  assert.ok(calls[0].signal.aborted)
  assert.equal(view.state.page, undefined)
  assert.equal(calls.length, 1)
  const subject = { type: 'asset', id: 'a' }
  const page = view.showSubjects('undecided')
  complete({ items: [{ subject }], next: 'cursor' })
  await page
  assert.deepEqual(calls[2], [{ subject }])
  api.evidence = async (id, query) => { calls.push(query); return { items: [] } }
  await view.showEvidence(subject)
  assert.deepEqual(calls[3].subject, subject)
  assert.equal(calls[3].resultVersion, 'v2')
  const next = view.showSubjects('undecided', 'next')
  assert.equal(calls[4].query.cursor, 'cursor')
  assert.equal(view.state.evidence, undefined)
  complete({ items: [] })
  await next
  api.subjects = async () => { throw Error('denied') }
  await view.showSubjects()
  assert.equal(rejectCount, 1)
  assert.equal(view.state.page, undefined)
  assert.equal(view.state.names.size, 0)
  api.subjects = async () => ({ items: [{ subject }], next: 'private' })
  api.names = async () => { throw { response: { status: 403 } } }
  await view.showSubjects()
  assert.equal(view.state.page, undefined)
  assert.deepEqual(view.state.prior, [])
  api.names = async () => new Map([['asset:a', 'known']])
  await view.showSubjects()
  api.evidence = async () => { throw { status: 404 } }
  await view.showEvidence(subject)
  assert.equal(view.state.page, undefined)
  assert.equal(view.state.active, undefined)
  assert.equal(view.state.names.size, 0)
  assert.deepEqual(denied, [false, true, true])
  const reload = async id => {
    current.value = { ...old, resultVersion: 'fresh' }
    selected.value = { id, revision: 1, progress: current.value }
  }
  await reload('again')
  const recheckScope = effectScope()
  const verify = recheckScope.run(() => useGoalResults(current, selected, () => assert.fail('unexpected denial'), reload))
  let obligation = { key: 'original', status: 'pending' }
  api.evidence = async () => ({ items: [], obligation })
  await verify.showEvidence(subject)
  obligation = { key: 'original', status: 'violated', reason: 'late', fulfilledAt: 101 }
  await verify.recheck(true)
  assert.equal(verify.state.rechecked.reason, 'late')
  obligation = { key: 'different', status: 'satisfied' }
  await verify.recheck(true)
  assert.equal(verify.state.rechecked, null)
  assert.equal(verify.state.evidence, undefined)
  assert.equal(verify.state.active, undefined)
  recheckScope.stop()
  const preview = { outlook: { examples: [{ subject }] } }
  current.value = preview
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(view.state.names.get('asset:a'), 'known')
  api.names = async () => new Promise(resolve => { complete = resolve })
  current.value = { ...preview }
  current.value = undefined
  complete(new Map([['asset:a', 'obsolete']]))
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(view.state.names.size, 0)
  api.names = async () => { throw { status: 403 } }
  current.value = preview
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(denied, [false, true, true, true])
  assert.equal(view.state.names.size, 0)
  scope.stop()
})

test('precise references and whole ratios survive editing and stay separate from member results', () => {
  const base = { ...newDraft(), name: '原期比例', type: 'area', id: 'p', responsible: { type: 'team', id: 'ops' },
    data: true, limits: 'floor', boundary: { groupBy: 'root', lower: 99, unit: '%' } }
  const template = { templateId: 'ratio', version: '1', revision: 3 }
  const direct = { configId: 'linked', template, target: { type: 'meter', id: 'm' }, dataVersion: 'v1',
    output: 'share', cycle: 'day', previous: true, zone: 'UTC', combine: false }
  const saved = encode(buildDefinition({ ...base, metric: direct }, [], []))
  assert.deepEqual(encode(buildDefinition(readDraft(saved), [], [])).metric, direct)
  assert.notEqual(outputKey(direct), outputKey({ ...direct, template: { ...template, revision: 4 } }))
  const source = { providerId: 'metrics', memberId: 'report', revision: 'group', form: 'members' }
  const metric = { source, output: 'rate', cycle: 'month', previous: true, combine: true, zone: 'UTC' }
  const output = { source, output: 'rate', period: 'month', historical: true, combinable: true, wholeRatio: true, unit: '%' }
  const draft = { ...base, members: rooms, metric }
  assert.equal(canAssess(output, metric, base.boundary), true)
  assert.equal(canAssess({ ...output, wholeRatio: false }, metric, base.boundary), false)
  assert.equal(canAssess({ ...output, combinable: false }, metric, base.boundary), false)
  assert.equal(canAssess(output, metric, { ...base.boundary, groupBy: 'subject' }), false)
  const whole = encode(buildDefinition(draft, [], []))
  assert.deepEqual(encode(buildDefinition(readDraft(whole), [], [])).metric, metric)
  for (const patch of [{ template }, { previous: false }, { source: { ...source, form: 'overall' } }]) {
    assert.equal(buildDefinition({ ...draft, metric: { ...metric, ...patch } }, [], []), undefined)
  }
})

test('a published output round-trips the actual target, window, unit and owner without creating a condition', () => {
  const scope = { type: 'region', id: 'a' }
  const metric = { configId: 'linked', output: 'ratio', target: { type: 'building', id: 'west' }, dataVersion: 'v1',
    cycle: 'quarter', zone: 'Asia/Shanghai', combine: false }
  const goal = { ...newDraft(), name: '季度降幅', ...scope, data: true, metric, responsible: { type: 'org', id: 'ops' },
    effectiveFrom: 1790784000000, limits: 'floor', boundary: { groupBy: 'root', lower: 8, unit: '%' } }
  const value = encode(buildDefinition(goal, [], []))
  assert.deepEqual(value.metric, metric)
  assert.equal(value.requirement, undefined)
  assert.equal(value.assessment.minimum, undefined)
  assert.deepEqual(encode(buildDefinition(readDraft(value), [], [])), value)
  for (const change of [{ members: rooms }, { responsible: undefined }, { limits: 'between' },
    { effectiveUntil: goal.effectiveFrom }, { metric: { ...metric, dataVersion: '' } },
    { boundary: { ...goal.boundary, upper: 7 } }]) assert.equal(buildDefinition({ ...goal, ...change }, [], []), undefined)
  assert.equal(readDraft({ ...value, metric: { ...metric, condition: {} } }), undefined)
})

test('combining counts requires a closed period and preserves that choice on edit', () => {
  const metric = { configId: 'linked', output: 'ratio', target: { type: 'building', id: 'west' }, dataVersion: 'v1',
    cycle: 'month', zone: 'Asia/Shanghai', previous: true, combine: true }
  const draft = { ...newDraft(), name: '近月进度', type: 'region', id: 'a', data: true, metric,
    responsible: { type: 'org', id: 'ops' }, limits: 'floor', boundary: { groupBy: 'root', lower: 95, unit: '%' } }
  const saved = encode(buildDefinition(draft, [], []))
  assert.deepEqual(encode(buildDefinition(readDraft(saved), [], [])), saved)
  for (const change of [{ previous: false }, { cycle: 'current' }, { zone: '' }]) {
    assert.equal(buildDefinition({ ...draft, metric: { ...metric, ...change } }, [], []), undefined)
  }
  assert.equal(buildDefinition({ ...draft, boundary: { ...draft.boundary, unit: '' } }, [], []), undefined)
})

test('authority-provided due time is exclusive with duration and belongs to the original record', () => {
  const field = (name, type) => ({ name, member: member(type, name), kind: 'integer', time: true })
  const start = field('registered', 'room'), due = field('expires', 'room'), end = field('passed', 'attempt')
  const timing = { type: 'perOccurrence', zone: 'UTC', period: 'month', cases: [], startedAt: start.member,
    fulfilledAt: end.member, pending: [], byDeadline: true, dueAt: due.member }
  const source = { ...draft, filters: [], timing, operation: 'exists', conditions: [],
    relation: { targetType: 'attempt', relation: 'associated', reverse: false } }
  const value = encode(buildDefinition(source, [start, due], [end]))
  assert.equal(value.requirement.timing.duration, undefined)
  assert.deepEqual(encode(buildDefinition(readDraft(value), [start, due], [end])), value)
  for (const change of [{ dueAt: end.member }, { dueAt: start.member }, { byField: true }]) {
    assert.equal(buildDefinition({ ...source, timing: { ...timing, ...change } }, [start, due], [end]), undefined)
  }
})

test('a reference keeps responsibility and validity independent of the shared measurement', () => {
  const value = { name: '服务水平', requirementRef: 'reference', assessment: { groupBy: 'root', minimum: 95 },
    commitment: { responsible: { type: 'user', id: 'lead' }, effectiveUntil: 1800000000000 } }
  assert.deepEqual(encode(buildDefinition(readDraft(value), [], [])), value)
})

test('one series binds the related scope without a sample, output order or individual config ids', () => {
  const series = { templateId: 'saving', version: '1', revision: 1, signature: 'adjusted' }
  const output = { series, output: 'amount', name: '节能率', unit: '%', historical: true, combined: true, total: 2, covered: 2 }
  const boundary = { groupBy: 'subject', lower: 8, unit: '%', subjectMinimum: 90 }
  const metric = { series, output: 'amount', cycle: 'quarter', zone: 'Asia/Shanghai', combine: false, previous: true }
  const draft = { ...newDraft(), name: '园区季度节能', type: 'area', id: 'park', members: rooms, data: true, metric,
    responsible: { type: 'team', id: 'ops' }, limits: 'floor', boundary }
  assert.equal(outputKey(output), outputKey(metric))
  assert.notEqual(outputKey(output), outputKey({ ...metric, series: { ...series, signature: 'raw' } }))
  assert.equal(covered({ ...output, covered: 1 }), false)
  assert.equal(canAssess(output, metric, boundary), true)
  const value = encode(buildDefinition(draft, [], []))
  assert.deepEqual(value.subject.members, rooms)
  assert.equal(value.metric.configId, undefined)
  assert.equal(value.assessment.subjectMinimum, 90)
  assert.deepEqual(encode(buildDefinition(readDraft(value), [], [])), value)
  const whole = { ...boundary, groupBy: 'root', subjectMinimum: undefined }
  assert.equal(canAssess({ ...output, combined: false }, metric, whole), false)
  assert.equal(canAssess(output, metric, whole), true)
  const combined = encode(buildDefinition({ ...draft, boundary: whole }, [], []))
  assert.deepEqual(encode(buildDefinition(readDraft(combined), [], [])), combined)
  for (const change of [{ members: undefined }, { metric: { ...metric, configId: 'one' } },
    { metric: { ...metric, previous: false } }, { boundary: { ...boundary, groupBy: 'root' } },
    { boundary: { ...boundary, subjectMinimum: 101 } }, { boundary: { ...boundary, subjectMinimum: NaN } }]) {
    assert.equal(buildDefinition({ ...draft, ...change }, [], []), undefined)
  }
})

test('subject share can use only an object condition and cannot survive removal of the scope', () => {
  const draft = { ...newDraft(), type: 'site', id: 'west', members: rooms, name: '开放率', operation: 'condition',
    conditions: [clause(state, 'eq', true)], subjectMinimum: 95 }
  const value = encode(buildDefinition(draft, roomFields, []))
  assert.deepEqual(value.assessment, { groupBy: 'subject', subjectMinimum: 95 })
  assert.deepEqual(encode(buildDefinition(readDraft(value), roomFields, [])), value)
  assert.equal(buildDefinition({ ...draft, members: undefined }, roomFields, []), undefined)
})

test('列表优先采用目标结论，个别对象未达标不等同于占比未达标', () => {
  const row = { enabled: true, satisfied: 9, violated: 1, uncertain: 0 }
  assert.equal(outcome(row), 'gaps')
  assert.equal(outcome({ ...row, verdict: 'achieved' }), 'met')
  assert.equal(outcome({ ...row, verdict: 'undecided' }), 'unconfirmed')
  assert.equal(outcome({ ...row, verdict: 'missed', problem: 'accessDenied' }), 'accessDenied')
})

test('the same declared scope supports individual results, condition counts and an independent whole', () => {
  for (const form of ['members', 'distribution', 'overall']) {
    const source = { providerId: 'service', memberId: 'report', revision: 'v1', form }
    const metric = { source, output: 'rate', cycle: 'quarter', previous: true, combine: false, zone: 'Asia/Shanghai' }
    const output = { source, output: 'rate', period: 'quarter', historical: true, unit: '%', total: 18, covered: 18 }
    const boundary = { groupBy: form === 'overall' ? 'root' : 'subject', lower: 8, unit: '%',
      subjectMinimum: form === 'distribution' ? 90 : undefined }
    const draft = { ...newDraft(), name: '范围考核', type: 'area', id: 'p', members: { ...rooms, reverse: true },
      responsible: { type: 'team', id: 'ops' }, data: true, metric, limits: 'floor', boundary }
    assert.equal(canAssess(output, metric, boundary), true)
    assert.equal(canAssess({ ...output, covered: 16 }, metric, boundary), false)
    assert.equal(canAssess({ ...output, period: 'month' }, metric, boundary), false)
    assert.equal(canAssess({ ...output, source: { ...source, revision: 'v2' } }, metric, boundary), false)
    const definition = encode(buildDefinition(draft, [], []))
    assert.deepEqual(definition.metric, metric)
    assert.deepEqual(encode(buildDefinition(readDraft(definition), [], [])), definition)
    assert.equal(buildDefinition({ ...draft, metric: { ...metric, configId: 'injected' } }, [], []), undefined)
    assert.equal(buildDefinition({ ...draft, metric: { ...metric, previous: false } }, [], []), undefined)
    if (form !== 'overall') assert.equal(buildDefinition({ ...draft, members: undefined }, [], []), undefined)
    if (form === 'distribution') assert.equal(buildDefinition({ ...draft, boundary: { ...boundary, subjectMinimum: undefined } }, [], []), undefined)
  }
})

test('intent comes from scope facts, preserves compatible filters and clears unrelated evidence', () => {
  const base = { ...newDraft(), name: '园区采集', type: 'park', id: 'east',
    members: { relation: 'supply', targetType: 'meter', reverse: false } }
  const sample = { name: '累计电量', member: { ...member('meter', 'kwh'), contract: 'e'.repeat(64) }, kind: 'number', history: true }
  const zone = 'Asia/Shanghai'
  assert.equal(intentOf(base), undefined)
  const slots = selectIntent(base, 'perPeriod', zone)
  assert.equal(intentOf(slots), 'perPeriod')
  slots.timing.minutes = 5
  slots.timing.sample = sample.member
  slots.assessment.minimum = 99
  const stored = encode(buildDefinition(slots, [sample], []))
  assert.equal(stored.requirement.timing.sample.contract, sample.member.contract)
  assert.equal(stored.metric, undefined)
  assert.deepEqual(encode(buildDefinition(readDraft(stored), [sample], [])), stored)
  const perItem = selectIntent({ ...slots, filters: draft.filters }, 'perOccurrence', zone)
  assert.deepEqual(perItem.filters, draft.filters)
  assert.equal(perItem.timing.sample, undefined)
  assert.equal(perItem.timing.period, 'month')
  assert.equal(selectIntent(perItem, 'current', zone).timing, undefined)
  assert.deepEqual(durationUnits(30), ['minutes'])
  assert.deepEqual(durationUnits(1440), ['minutes', 'hours'])
})

test('inspection and urgent maintenance use independent enums, times and directed links in a single round trip', () => {
  const zone = 'Asia/Shanghai'
  for (const inspection of [true, false]) {
    const [type, target] = inspection ? ['finding', 'correction'] : ['request', 'dispatch']
    const priority = { name: '等级', member: member(type, 'priority'), kind: 'integer',
      choices: [1, 2, 3].map(value => ({ label: String(value), value })) }
    const opened = { name: '起算', member: member(type, inspection ? 'reported' : 'received'), time: true, kind: 'integer' }
    const finish = { name: '完成', member: member(target, inspection ? 'submitted' : 'arrived'), time: true, kind: 'integer' }
    const state = { name: '有效性', member: member(target, 'state'), kind: 'string' }
    const rule = selectIntent({ ...newDraft(), type: 'project', id: 'east', name: '按期完成',
      members: { relation: type, targetType: type, reverse: false } }, 'perOccurrence', zone)
    rule.relation = { relation: target, targetType: target, reverse: !inspection }
    rule.timing.startedAt = opened.member
    rule.timing.fulfilledAt = finish.member
    rule.conditions = [clause(state, 'eq', inspection ? 'approved' : 'onsite')]
    if (inspection) {
      rule.timing.cases = [1, 2, 3].map(value => ({ when: [clause(priority, 'eq', value)], minutes: value === 1 ? 1440 : 4320 }))
      rule.timing.pending = [clause(state, 'eq', 'awaiting')]
    } else {
      rule.filters = [clause(priority, 'eq', 3)]
      rule.timing.minutes = 30
    }
    rule.assessment.minimum = inspection ? 95 : 98
    const save = data => encode(buildDefinition(data, [priority, opened], [state, finish]))
    const saved = save(rule)
    assert.equal(saved.requirement.candidateInputs.length, 2)
    assert.equal(saved.requirement.relation.reverse, !inspection)
    assert.equal(saved.metric, undefined)
    assert.deepEqual(save(readDraft(saved)), saved)
  }
})

test('a second assessment keeps the original source id and only its own thresholds', () => {
  const original = { ...newDraft(), name: '逐台考核', requirementRef: 'daily' }
  for (const assessment of [{ groupBy: 'root', minimum: 99 }, { groupBy: 'subject', minimum: 99 },
    { groupBy: 'subject', minimum: 99, subjectMinimum: 95 }]) {
    const saved = encode(buildDefinition({ ...original, assessment }, [], []))
    assert.deepEqual(saved, { name: original.name, requirementRef: 'daily', assessment })
    assert.deepEqual(encode(buildDefinition(readDraft(saved), [], [])), saved)
  }
  assert.equal(buildDefinition({ ...original, assessment: { groupBy: 'root', minimum: 99, subjectMinimum: 95 } }, [], []), undefined)
})

test('changing scope cancels stale facts, outputs are lazy and shared requirements skip both directories', async () => {
  const source = await build({
    stdin: { contents: "export * from './useGoalEditor';export {shallowRef,effectScope} from 'vue'; export {goalsApi as api} from '../../api/business-goals'",
      resolveDir: resolve(import.meta.dirname, '../views/BusinessGoal') },
    plugins: [{ name: 'goal-api', setup(build) {
      build.onResolve({ filter: /api\/business-goals$/ }, () => ({ path: 'goals', namespace: 'goal-test' }))
      build.onLoad({ filter: /.*/, namespace: 'goal-test' }, () => ({ contents: 'export const goalsApi = {}' }))
    } }],
    bundle: true, format: 'esm', write: false, define: { 'process.env.NODE_ENV': '"production"' },
  })
  const { api, useGoalEditor, shallowRef, effectScope } =
    await import('data:text/javascript;base64,' + Buffer.from(source.outputFiles[0].contents).toString('base64'))
  const wait = () => new Promise(resolve => setTimeout(resolve, 0))
  const calls = []
  let previous, cancelled
  api.types = async () => [{ value: 'project', label: '项目' }]
  api.objects = async (_type, _text, _page, id) => ({ options: [{ value: id, label: '项目' }], total: 1 })
  api.relations = async () => []
  api.facts = async ({ subject }, signal) => {
    calls.push(subject.id)
    if (subject.id === 'a') {
      cancelled = signal
      return new Promise(resolve => { previous = resolve })
    }
    return { total: 201, fields: [] }
  }
  api.outputs = async () => { calls.push('outputs'); throw new Error('offline') }
  api.get = async id => ({ id, enabled: true, definition: { name: '按期完成', subject: { type: 'project', id: 'b' },
    requirement: { timing: { type: 'perOccurrence' } } } })
  const draft = shallowRef({ filters: [], conditions: [], name: '按期完成', type: 'project', id: 'a' })
  const scope = effectScope()
  const view = scope.run(() => useGoalEditor(draft, shallowRef(true), key => key))
  try {
    draft.value = { ...draft.value, id: 'b' }
    await wait()
    previous({ total: 1, fields: [] })
    await wait()
    assert.equal(cancelled.aborted, true)
    assert.equal(view.scopeTotal.value, 201)
    assert.deepEqual(calls, ['a', 'b'])
    draft.value = { ...draft.value, data: true }
    await wait()
    assert.equal(view.failed.value, true)
    draft.value = { ...draft.value, data: false }
    await wait()
    assert.equal(view.failed.value, false)
    draft.value = { filters: [], conditions: [], requirementRef: 'source', name: '复用' }
    await wait()
    assert.equal(view.original.value.name, '按期完成')
    assert.equal(view.scopeTotal.value, undefined)
    assert.deepEqual(calls, ['a', 'b', 'outputs'])
  } finally {
    scope.stop()
  }
})

test('only authorized historical references at the selected start are eligible for grouping and survive an edit', () => {
  const request = member('request', 'receivedAt')
  const origin = { name: '接报时间', member: request, kind: 'integer', time: true }
  const assessor = { name: '接报单位', member: member('request', 'company'), kind: 'string',
    reference: { targetType: 'company' }, referenceAt: 'receivedAt',
    coverage: { uniformMember: true, total: 18, covered: 18, historical: 0, ambiguous: 0 } }
  const finish = { name: '到场时间', member: member('dispatch', 'arrival'), kind: 'integer', time: true }
  const d = selectIntent({ ...newDraft(), type: 'site', id: 'east', name: '接报及时率',
    members: { relation: 'requests', targetType: 'request', reverse: false } }, 'perOccurrence', 'Asia/Shanghai')
  d.relation = { relation: 'assigned', targetType: 'dispatch', reverse: false }
  d.timing.startedAt = request
  d.timing.fulfilledAt = finish.member
  d.timing.assessedBy = { member: assessor.member, targetType: 'company' }
  const save = (value, field = assessor) => buildDefinition(value, [origin, field], [finish])
  const body = encode(save(d))
  const roster = readDraft(body)
  roster.confirmation = 'automatic'
  roster.timing.assessedBy.population = { members: { relation: 'assignments', targetType: 'duty', reverse: false },
    unit: member('duty', 'company'), from: member('duty', 'start'), until: member('duty', 'end') }
  const complete = encode(save(roster))
  assert.equal(complete.confirmation, 'automatic')
  assert.equal(complete.requirement.assessedBy.population.scope.id, 'east')
  assert.deepEqual(encode(save(readDraft(complete))), complete)
  assert.equal(save(readDraft(body)).confirmation, undefined)
  roster.timing.assessedBy.population.until = undefined
  assert.equal(save(roster), undefined)
  const binding = body.requirement.assessedBy
  assert.equal(binding.targetType, 'company')
  assert.deepEqual(body.requirement.subjectInputs.find(i => i.alias === binding.alias).member, assessor.member)
  assert.deepEqual(encode(save(readDraft(body))), body)
  for (const delta of [{ referenceAt: undefined }, { referenceAt: 'completedAt' }, { reference: { targetType: 'other' } },
    { member: { ...assessor.member, providerId: 'foreign' } }, { coverage: { ...assessor.coverage, covered: 17 } },
    { coverage: { ...assessor.coverage, ambiguous: 1 } }, { coverage: { ...assessor.coverage, uniformMember: false } }]) {
    assert.equal(save(readDraft(body), { ...assessor, ...delta }), undefined)
  }
  assert.equal(save({ ...d, assessment: undefined }), undefined)
})

const reviewBundle = await build({
  alias: { '@jetlinks-web-core': resolve(import.meta.dirname, '../../../jetlinks-web-core/src') },
  stdin: { contents: "export * from './reviews'; export * from './useGoalReviews'; export {shallowRef,effectScope} from 'vue'; export {goalsApi as api} from '../../api/business-goals'",
    resolveDir: resolve(import.meta.dirname, '../views/BusinessGoal') },
  plugins: [{ name: 'goal-api', setup(builder) {
    builder.onResolve({ filter: /api\/business-goals$/ }, () => ({ path: 'goals', namespace: 'goal-test' }))
    builder.onLoad({ filter: /.*/, namespace: 'goal-test' }, () => ({ contents: 'export const goalsApi = {}' }))
  } }],
  bundle: true, format: 'esm', write: false, define: { 'process.env.NODE_ENV': '"production"' },
})
const reviews = await import('data:text/javascript;base64,' + Buffer.from(reviewBundle.outputFiles[0].contents).toString('base64'))
const reviewGoal = { id: 'owner', enabled: true, revision: 5, progress: { resultVersion: 'current' } }
const due = { id: 'due', revision: 5, recordedAt: 1738339201000, confirmed: false, action: 'close',
  definition: { name: '原标准', assessment: { groupBy: 'root', minimum: 95 }, requirementRef: 'original' },
  basis: { name: '原要求', requirement: { timing: { type: 'perOccurrence', zone: 'Asia/Shanghai' } } },
  progress: { periodStart: 1735660800000, periodEnd: 1738339200000, checkedAt: 1738339200000, phase: 'observing', level: 'root',
    complete: true, verdict: 'achieved', output: { satisfied: 19, total: 20, violated: 1, pending: 0, excluded: 0, unknown: 0, lower: 95, upper: 95, complete: true } } }

test('voluntary confirmation honors the server action independently of attention', () => {
  const part = { revision: 5, writable: true, reviewId: due.id, reasons: [], canConfirm: true }
  const request = (overrides, report = due) => reviews.reviewRequest(reviewGoal, 'confirm', report, undefined, { ...part, ...overrides })
  assert.equal(request({}).action, 'confirm')
  assert.equal(request({ canConfirm: false, reasons: ['confirm'] }), undefined)
  assert.equal(request({ writable: false }), undefined)
  assert.equal(request({}, { ...due, attribution: { populationProof: { complete: false }, groups: [] } }), undefined)
})

test('an effective automatic ratio needs the original location and a fresh impact before correction', () => {
  const selected = { ...due, definition: { ...due.definition, metric: { combine: true } } }
  const part = { writable: true, periodKey: 'segment', revision: selected.revision, reviewId: selected.id,
    effectiveReviewId: selected.id, reasons: ['recheck'] }
  const change = { reviewId: selected.id, impactVersion: 'change', canRetain: false }
  const request = (action, location, impact) => reviews.reviewRequest(reviewGoal, action, selected, '补传', location, impact)
  assert.equal(request('correct', part, change).impactVersion, 'change')
  assert.equal(request('retain', part, change), undefined)
  assert.equal(request('correct', part), undefined)
  assert.equal(request('correct', undefined, change), undefined)
  assert.equal(request('check', part), undefined)
})

test('a closed period uses the frozen threshold and zone and cannot confirm an incomplete check or an ambiguous attribution', () => {
  const { reviewRequest, reviewRows } = reviews
  const act = (action, row, reason) => reviewRequest(reviewGoal, action, row, reason)
  assert.deepEqual(act('check'), { action: 'check', expectedRevision: 5, resultVersion: 'current' })
  assert.deepEqual(act('check', due), { action: 'check', expectedRevision: 5, previousId: 'due', periodAt: due.progress.periodStart })
  assert.deepEqual(act('confirm', due), { action: 'confirm', expectedRevision: 5, previousId: 'due' })
  for (const delta of [{ checkedAt: due.progress.periodEnd - 1 }, { reading: { asOf: due.progress.periodEnd - 1 } }, { complete: false }, { verdict: 'undecided' },
    { problem: 'sourceUnavailable' }, { phase: 'pending' }, { verdict: undefined, distribution: { pending: 1, unknown: 0 } }]) {
    assert.equal(act('confirm', { ...due, progress: { ...due.progress, ...delta } }), undefined)
  }
  for (const attribution of [undefined, { unresolved: 1, groups: [] }, { unresolved: 0, groups: [{ verdict: 'undecided' }] }]) {
    assert.equal(act('confirm', { ...due, basis: { requirement: { assessedBy: { targetType: 'team' } } }, attribution }), undefined)
  }
  const scoped = { ...due, coverage: { from: due.progress.periodStart, until: due.progress.periodStart + 86400000 } }
  const part = { writable: true, reviewId: due.id, revision: due.revision, periodKey: 'segment', reasons: ['confirm'] }
  assert.equal(act('confirm', scoped), undefined)
  assert.equal(reviewRequest(reviewGoal, 'confirm', scoped, undefined, { ...part, writable: false }), undefined)
  assert.deepEqual(reviewRequest(reviewGoal, 'confirm', scoped, undefined, part),
    { action: 'confirm', expectedRevision: 5, previousId: 'due', periodKey: 'segment' })
  assert.match(Object.fromEntries(reviewRows(scoped, 'en_US', key => key)).originalSegment, /Jan 1, 2025/)
  const locked = { ...due, confirmed: true }
  const instant = { ...locked, progress: { ...locked.progress, periodStart: undefined, periodEnd: undefined } }
  assert.equal(act('correct', instant, '当前状态已恢复'), undefined)
  for (const reason of ['', '    ', 'x'.repeat(513)]) assert.equal(act('correct', locked, reason), undefined)
  assert.deepEqual(act('correct', locked, '  撤回  '), { action: 'correct', expectedRevision: 5, previousId: 'due', reason: '撤回' })
  assert.equal(act('check', locked), undefined)
  assert.equal(act('confirm', { ...due, revision: 4 }), undefined)
  const rows = Object.fromEntries(reviewRows(locked, 'en_US', (key, args) => key + (args ? JSON.stringify(args) : '')))
  assert.match(rows.assessmentMode, /95/)
  assert.match(rows.periodView, /Jan 1, 2025.*Jan 31, 2025/)
  assert.equal(rows.reviewBasis, '原要求')
  assert.equal(rows.reviewActual, '95%')
})

test('review history stays lazy, guards old versions, checks export access again, and drops stale responses', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const target = shallowRef(reviewGoal)
  const scope = effectScope()
  const editable = shallowRef(true)
  let denied = 0, refreshed = 0, calls = 0, late
  const v = scope.run(() => useGoalReviews(target, editable, () => denied++, () => refreshed++))
  const latest = { ...due, id: 'locked', confirmed: true, previousId: due.id }
  api.reviews = async (_id, cursor) => {
    calls++
    return cursor ? { items: [due] } : { items: [latest], next: 'earlier' }
  }
  assert.equal(calls, 0)
  await v.show()
  await v.show(true)
  await v.select(due.id)
  assert.equal(v.request('confirm'), undefined)
  await v.select(latest.id)
  editable.value = false
  assert.equal(v.request('check', true), undefined)
  editable.value = true
  v.reason.value = '修正'
  assert.equal(v.request('correct').previousId, latest.id)
  api.report = async () => { throw { response: { status: 403 } } }
  await v.download(() => assert.fail('exported a cached copy'))
  assert.equal(denied, 1)
  assert.equal(v.selected.value, undefined)
  assert.deepEqual(v.items.value, [])
  await v.show()
  api.report = async () => { throw Error('unreachable') }
  await v.compare()
  assert.equal(v.selected.value, undefined)
  assert.equal(v.error.value, 'refreshResults')
  assert.deepEqual(v.items.value, [])
  await v.show()
  api.review = async (_id, body) => { assert.equal(body.resultVersion, 'current'); return latest }
  await v.save('check', true)
  v.close()
  assert.equal(refreshed, 1)
  api.reviews = (_id, _cursor, signal) => new Promise(resolve => { late = { resolve, signal } })
  const old = v.show()
  target.value = { ...reviewGoal, id: 'next' }
  late.resolve({ items: [latest] })
  await old
  assert.equal(late.signal.aborted, true)
  assert.equal(v.selected.value, undefined)
  scope.stop()
})

test('version differences authorize each page and clear both reports on revocation', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  let revoked = 0
  const v = scope.run(() => useGoalReviews(shallowRef(reviewGoal), shallowRef(false), () => revoked++, () => {}))
  const latest = { ...due, id: 'corrected', action: 'correct', previousId: due.id }
  api.reviews = async () => ({ items: [latest] })
  api.report = async () => due
  api.reviewDifferences = async (id, current, previous, cursor) => {
    assert.deepEqual([id, current, previous], [reviewGoal.id, latest.id, due.id])
    if (cursor) throw { response: { status: 403 } }
    return { items: [{ subject: { type: 'finding', id: 'a' } }], next: 'continue' }
  }
  await v.show()
  await v.compare()
  await v.compareChanges()
  assert.equal(v.changes.value.items[0].subject.id, 'a')
  await v.compareChanges(v.changes.value.next)
  assert.equal(revoked, 1)
  for (const field of [v.changes, v.selected, v.previous]) assert.equal(field.value, undefined)
  scope.stop()
})

test('review items are scoped to the selected frozen edition and clear delayed names or evidence on switch and revocation', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  let revoked = 0, late
  const v = scope.run(() => useGoalReviews(shallowRef(reviewGoal), shallowRef(false), () => revoked++, () => {}))
  const latest = { ...due, id: 'later', previousId: 'due', action: 'correct' }
  const requests = []
  const item = { subject: { type: 'claim', id: '1' }, witness: { type: 'report', id: '2' }, assessed: { type: 'team', id: '3' },
    deadline: 1738339199000, count: 1, status: 'pending', reason: 'awaitingReview' }
  api.reviews = async () => ({ items: [latest, due] })
  api.reviewSubjects = async (id, version, cursor) => {
    requests.push([id, version, cursor])
    return cursor ? { items: [], next: undefined } : { items: [item], next: 'another' }
  }
  api.names = async items => new Map(items.map(row => [row.subject.type + ':' + row.subject.id, '授权事项']))
  await v.show()
  assert.equal(requests.length, 0)
  await v.showSubjects()
  assert.deepEqual(requests[0], ['owner', 'later', undefined])
  assert.equal(v.names.value.get('claim:1'), '授权事项')
  await v.showSubjects('next')
  assert.equal(requests[1][2], 'another')
  assert.equal(v.subjects.value.items.length, 0)
  await v.showSubjects('previous')
  assert.equal(v.subjects.value.items[0].witness.id, '2')
  api.names = async () => new Promise(resolve => { late = resolve })
  const pending = v.showSubjects()
  await Promise.resolve()
  await v.select('due')
  late(new Map([['claim:1', '旧数据']]))
  await pending
  assert.equal(v.subjects.value, undefined)
  assert.equal(v.pages.value.length, 0)
  assert.equal(v.names.value.size, 0)
  api.reviewSubjects = async () => { throw { status: 403 } }
  await v.showSubjects()
  assert.equal(revoked, 1)
  assert.equal(v.open.value, false)
  assert.deepEqual(v.items.value, [])
  scope.stop()
})

test('follow-up binds item checks to the visible result or frozen review and clears stale records', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  const goal = shallowRef({ ...reviewGoal, attention: { confirmation: due.id } })
  let denied = 0, calls = 0
  const view = scope.run(() => useGoalReviews(goal, shallowRef(true), () => denied++, () => {}))
  const item = { id: 'issue-key', episode: 'series', event: { subject: { type: 'finding', id: 'a' },
    change: 'opened', periodStart: due.progress.periodStart, observedAt: due.recordedAt } }
  api.reviews = async () => ({ items: [due] })
  api.names = async () => new Map([['finding:a', 'A']])
  api.occurrences = async (_, query) => {
    calls++
    assert.equal(query.reviewId || query.resultVersion, calls === 1 ? 'current' : 'due')
    return { items: [item] }
  }
  await view.show()
  assert.equal(calls, 0)
  await view.occurrences()
  assert.equal(view.targeted(item), undefined)
  await view.occurrences(true)
  assert.deepEqual(view.targeted(item), { action: 'check', expectedRevision: 5, previousId: 'due',
    periodAt: due.progress.periodStart, occurrenceId: 'issue-key' })
  assert.equal(view.targeted({ ...item, id: 'unrelated' }), undefined)
  api.occurrences = async () => { throw { response: { status: 403 } } }
  await view.occurrences(true)
  assert.equal(denied, 1)
  assert.equal(view.events.value, undefined)
  assert.equal(view.eventNames.value.size, 0)
  assert.equal(view.targeted(item), undefined)
  scope.stop()
})

test('verified changes take precedence over confirmation and late pages cannot repopulate a different goal', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  const goal = shallowRef({ ...reviewGoal, attention: { recheck: due.id } })
  const view = scope.run(() => useGoalReviews(goal, shallowRef(true), () => {}, () => {}))
  api.reviews = async () => ({ items: [] })
  api.report = async (_, id) => { assert.equal(id, due.id); return due }
  await view.show()
  assert.equal(view.selected.value.id, due.id)
  assert.equal(view.request('confirm'), undefined)
  let finish
  api.occurrences = async () => new Promise(resolve => { finish = resolve })
  const pending = view.occurrences(true)
  goal.value = { ...reviewGoal, id: 'other' }
  finish({ items: [{ id: 'old' }] })
  await pending
  assert.equal(view.events.value, undefined)
  assert.equal(view.selected.value, undefined)
  scope.stop()
})

test('pending periods use public review identifiers and refresh the original review before selection', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  const goal = shallowRef(reviewGoal)
  let opened = 0
  const view = scope.run(() => useGoalReviews(goal, shallowRef(true), () => {}, () => {}))
  api.pendingPeriods = async (_, cursor) => cursor ? { items: [{ reviewId: due.id, periodStart: due.progress.periodStart,
    reasons: ['confirm', 'handling'] }] } : { items: [], next: 'continue' }
  api.report = async (_, id) => { opened++; assert.equal(id, due.id); return due }
  await view.pendingPeriods()
  assert.equal(view.periods.value.next, 'continue')
  await view.openPeriod('unknown')
  assert.equal(opened, 0)
  await view.pendingPeriods(view.periods.value.next)
  await view.openPeriod(due.id)
  assert.equal(opened, 1)
  assert.equal(view.selected.value.id, due.id)
  goal.value = { ...reviewGoal, id: 'another' }
  assert.equal(view.periods.value, undefined)
  scope.stop()
})

test('period overview uses the original version and never turns a hidden or superseded report into an action', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  const target = shallowRef({ ...reviewGoal, revision: 6 })
  const v = scope.run(() => useGoalReviews(target, shallowRef(true), () => {}, () => {}))
  const old = { ...due, id: 'confirmed', confirmed: true }
  const part = { revision: 5, sourceRevision: 2, periodKey: 'period', writable: true,
    reviewId: due.id, confirmation: old.id, reasons: ['confirm'] }
  const page = { items: [{ start: due.progress.periodStart, parts: [part] }], complete: true }
  const range = [due.progress.periodStart, due.progress.periodEnd]
  api.periods = async () => page
  api.report = async (_, id) => id === old.id ? old : due
  api.pendingPeriods = async () => ({ items: [{ reviewId: due.id, periodStart: range[0], reasons: ['confirm'] }] })
  await v.pendingPeriods()
  await v.openPeriod(due.id)
  assert.equal(v.request('confirm')?.periodKey, 'period')
  await v.byPeriod(range)
  await v.openPart(part, old.id)
  assert.equal(v.request('correct'), undefined)
  await v.openPart(part, due.id)
  assert.deepEqual(v.request('confirm'), { action: 'confirm', expectedRevision: 6, previousId: due.id, periodKey: 'period' })
  await v.byPeriod(range)
  assert.equal(v.selected.value, undefined)
  assert.equal(v.request('confirm'), undefined)
  api.periods = async () => ({ complete: false, items: [] })
  await v.byPeriod(range)
  await v.openPart(part, due.id)
  assert.equal(v.selected.value, undefined)
  scope.stop()
})

test('preview is read only, binds the reviewed facts and refuses retention after a material change', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  const editable = shallowRef(true)
  const v = scope.run(() => useGoalReviews(shallowRef(reviewGoal), editable, () => {}, () => {}))
  const approved = { ...due, confirmed: true }
  let writes = 0
  api.reviews = async () => ({ items: [approved] })
  api.review = async () => { ++writes; return approved }
  api.impact = async () => ({ reviewId: due.id, impactVersion: 'first', canRetain: true, progress: due.progress })
  await v.show()
  await v.previewChange()
  assert.equal(writes, 0)
  v.reason.value = 'same outcome'
  assert.equal(v.request('retain').impactVersion, 'first')
  api.impact = async () => ({ reviewId: due.id, impactVersion: 'second', canRetain: false, progress: due.progress })
  await v.previewChange()
  v.reason.value = 'changed evidence'
  assert.equal(v.request('retain'), undefined)
  assert.equal(v.request('correct').impactVersion, 'second')
  editable.value = false
  assert.equal(v.impact.value, undefined)
  assert.equal(v.request('correct'), undefined)
  scope.stop()
})

test('portfolio opens just the original segment with a fresh period key and no implicit submission', async () => {
  const { api, useGoalReviews, shallowRef, effectScope, originalPart } = reviews
  const scope = effectScope()
  const { periodStart: start, periodEnd: end } = due.progress
  const original = { start, end, from: start + 1, until: end, revision: 3, sourceRevision: 7 }
  const part = { ...original, periodKey: 'fresh', canCheck: true }
  const page = { items: [{ start, end, parts: [{ ...part, sourceRevision: 6 }, part] }] }
  for (const change of [{ from: start }, { revision: 4 }, { sourceRevision: 8 }, { until: end - 1 }, { reviewId: 'stale' }])
    assert.equal(originalPart(page, { ...original, ...change }), undefined)
  assert.equal(originalPart({ items: [...page.items, ...page.items] }, original), undefined)
  const editable = shallowRef(true)
  let refreshed = 0
  const v = scope.run(() => useGoalReviews(shallowRef(reviewGoal), editable, () => {}, () => refreshed++))
  const writes = []
  api.periods = async () => page
  api.review = async (_, body) => { writes.push(body); return due }
  api.reviews = async () => { throw Error('disconnected') }
  await v.openOriginal({ ...original, periodKey: 'stale' })
  assert.deepEqual(v.calendar.value.items[0].parts, [part])
  assert.equal(writes.length, 0)
  await v.fill(part)
  await v.fill(part)
  assert.equal(writes.length, 1)
  assert.equal(writes[0].periodKey, 'fresh')
  assert.equal(v.error.value, 'savedRefreshFailed')
  v.close()
  assert.equal(refreshed, 1)
  await v.openOriginal({ ...original, sourceRevision: 8 })
  assert.equal(v.error.value, 'originalChanged')
  assert.equal(v.calendar.value, undefined)
  editable.value = false
  await v.openOriginal(original)
  await v.fill(part)
  assert.equal(writes.length, 1)
  scope.stop()
})

test('only an authorized missing period can be filled and switching goals cancels an older page', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  const target = shallowRef(reviewGoal)
  const v = scope.run(() => useGoalReviews(target, shallowRef(true), () => {}, () => {}))
  const part = { canCheck: true, periodKey: 'original' }
  const range = [due.progress.periodStart, due.progress.periodEnd]
  const writes = []
  const filled = { ...part, revision: due.revision, canCheck: false, reviewId: due.id, writable: true, reasons: ['confirm'] }
  api.periods = async () => ({ items: [{ start: range[0], parts: [writes.length ? filled : part] }] })
  api.reviews = async () => ({ items: [due] })
  api.review = async (_, body) => { writes.push(body); return due }
  await v.byPeriod(range)
  await v.fill({ ...part })
  await v.fill(part)
  assert.equal(v.calendar.value.items[0].parts[0].reviewId, due.id)
  assert.equal(v.request('confirm')?.periodKey, 'original')
  await v.fill(part)
  assert.deepEqual(writes, [{ action: 'check', expectedRevision: 5, periodAt: range[0], periodKey: 'original' }])
  let finish
  api.periods = () => new Promise(resolve => { finish = resolve })
  const late = v.byPeriod(range)
  target.value = { ...reviewGoal, id: 'next' }
  finish({ items: [{ start: range[0], parts: [part] }] })
  await late
  assert.equal(v.calendar.value, undefined)
  assert.equal(v.selected.value, undefined)
  scope.stop()
})

test('exclusive evidence keeps the original item alias and never upgrades an existing independent goal', () => {
  const start = { name: '接报', member: member('request', 'start'), kind: 'integer', time: true }
  const end = { name: '履行', member: member('record', 'end'), kind: 'integer', time: true }
  const proof = { name: '原事项', member: member('record', 'forItem'), kind: 'string',
    reference: { targetType: 'request' }, referenceAt: 'end' }
  const draft = selectIntent({ ...newDraft(), type: 'site', id: 'east', name: '按原事项核对',
    members: { relation: 'requests', targetType: 'request', reverse: false } }, 'perOccurrence', 'Asia/Shanghai')
  draft.relation = { relation: 'deliveries', targetType: 'record', reverse: false }
  draft.timing.startedAt = start.member
  draft.timing.fulfilledAt = end.member
  const save = (d, field = proof) => buildDefinition(d, [start], [end, field])
  const legacy = encode(save(draft))
  assert.equal(legacy.requirement.evidenceFor, undefined)
  draft.timing.evidenceFor = proof.member
  const body = encode(save(draft))
  const alias = body.requirement.evidenceFor
  assert.deepEqual(body.requirement.candidateInputs.find(i => i.alias === alias).member, proof.member)
  assert.deepEqual(encode(save(readDraft(body))), body)
  assert.deepEqual(encode(save(readDraft(legacy))), legacy)
  assert.equal(save(readDraft(body), { ...proof, referenceAt: 'later' }), undefined)
  assert.equal(save(readDraft(body), { ...proof, reference: { targetType: 'vendor' } }), undefined)
  assert.equal(save({ ...draft, operation: 'notExists' }), undefined)
})

test('opening a portfolio proof rechecks the exact report, rejects late responses and clears revoked content', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  let denied = 0, finish
  const view = scope.run(() => useGoalReviews(shallowRef(reviewGoal), shallowRef(false), () => denied++, () => {}))
  api.report = async (_id, id) => id === 'old' ? new Promise(resolve => { finish = resolve }) : { ...due, id }
  const earlier = view.openReport('old')
  await view.openReport('fresh')
  finish({ ...due, id: 'old' })
  await earlier
  assert.equal(view.selected.value.id, 'fresh')
  assert.equal(view.request('confirm'), undefined)
  api.report = async () => { throw { status: 403 } }
  await view.openReport('revoked')
  assert.equal(denied, 1)
  assert.equal(view.selected.value, undefined)
  assert.deepEqual(view.items.value, [])
  scope.stop()
})

const fulfilmentBundle = await build({
  alias: { '@jetlinks-web-core': resolve(import.meta.dirname, '../../../jetlinks-web-core/src') },
  stdin: {
    contents: "export {useGoalFulfilment} from './useGoalFulfilment'; export {effectScope} from 'vue'; export {goalsApi as api} from '../../api/business-goals'",
    resolveDir: resolve(import.meta.dirname, '../views/BusinessGoal')
  },
  plugins: [{ name: 'goal-portfolio', setup(builder) {
    builder.onResolve({ filter: /api\/business-goals$/ }, () => ({ path: 'goals', namespace: 'portfolio-test' }))
    builder.onResolve({ filter: /^vue-i18n$/ }, () => ({ path: 'i18n', namespace: 'portfolio-test' }))
    builder.onLoad({ filter: /.*/, namespace: 'portfolio-test' }, ({ path }) => ({ contents: path === 'i18n'
      ? "export const useI18n = () => ({ t: key => key, locale: { value: 'en' } })"
      : 'export const goalsApi = { types: async () => [], objects: async () => ({ options: [], more: false }) }' }))
  } }],
  bundle: true, format: 'esm', write: false, define: { 'process.env.NODE_ENV': '"production"' },
})
const portfolio = await import('data:text/javascript;base64,' + Buffer.from(fulfilmentBundle.outputFiles[0].contents).toString('base64'))

test('historical searches use the selected typed owner, discard late names and never reuse a previous grant', async () => {
  const scope = portfolio.effectScope()
  const events = []
  const panel = scope.run(() => portfolio.useGoalFulfilment({ items: [], editable: true }, event => events.push(event)))
  const owner = { type: 'team', id: 'same-id' }
  let query, deliver
  portfolio.api.fulfilment = async input => {
    query = input
    return { items: [{ parts: [{ responsible: owner }] }], complete: true }
  }
  portfolio.api.names = () => new Promise(resolve => { deliver = resolve })
  panel.show()
  panel.mode.value = 'originalOwner'
  panel.type.value = owner.type
  panel.id.value = owner.id
  const old = panel.load()
  await Promise.resolve()
  assert.deepEqual(query.responsible, owner)
  assert.equal(query.selection, 'originalOwner')
  panel.mode.value = 'openPeriods'
  deliver(new Map([['team:same-id', 'Old owner']]))
  await old
  assert.equal(panel.page.value, undefined)
  assert.equal(panel.owners.value.size, 0)
  portfolio.api.names = async () => new Map([['team:same-id', 'Team']])
  await panel.focus('missing')
  assert.equal(query.selection, 'openPeriods')
  assert.equal(query.responsible, undefined)
  assert.equal(query.attention, 'missing')
  assert.equal(panel.owners.value.get('team:same-id'), 'Team')
  portfolio.api.names = async () => { throw { status: 403 } }
  await panel.load('continue')
  assert.deepEqual(events, ['denied'])
  assert.equal(panel.page.value, undefined)
  assert.equal(panel.owners.value.size, 0)
  scope.stop()
})

test('a complete selection is explicit and returning from an action refreshes the original query without its old cursor', async () => {
  const scope = portfolio.effectScope()
  const panel = scope.run(() => portfolio.useGoalFulfilment({ items: [], editable: true }, () => {}))
  const sent = []
  portfolio.api.fulfilment = async input => {
    sent.push(input)
    return { items: [], complete: true, next: 'continue' }
  }
  panel.show()
  panel.ids.value = Array.from({ length: 100 }, (_, n) => 'goal-' + n)
  await panel.load()
  await panel.load('continue')
  assert.equal(panel.continued.value, true)
  assert.equal(sent[1].includeSummary, false)
  await panel.returned()
  assert.equal(sent[2].cursor, undefined)
  assert.deepEqual(sent[2].goalIds, sent[0].goalIds)
  assert.equal(sent[2].fullSelection, true)
  assert.equal(sent[2].includeSummary, true)
  panel.ids.value = [...panel.ids.value, 'extra']
  assert.equal(panel.query.value, undefined)
  assert.equal(panel.page.value, undefined)
  scope.stop()
})

test('cancelling a reservation preserves the report revision and advances the optimistic edit fence', () => {
  const goal = { ...reviewGoal, revision: 7, lifecycle: { activeRevision: 5 } }
  const current = reviews.reviewRequest(goal, 'confirm', due)
  assert.deepEqual(current, { action: 'confirm', expectedRevision: 7, previousId: 'due' })
  const old = { ...due, revision: 3 }
  assert.equal(reviews.reviewRequest(goal, 'confirm', old), undefined)
  const part = { revision: 3, periodKey: 'original', writable: true, reviewId: 'due', reasons: ['confirm'], canConfirm: true }
  assert.equal(reviews.reviewRequest(goal, 'confirm', old, undefined, { ...part, canConfirm: undefined }), undefined)
  assert.deepEqual(reviews.reviewRequest(goal, 'confirm', old, undefined, part),
    { action: 'confirm', expectedRevision: 7, previousId: 'due', periodKey: 'original' })
  assert.deepEqual(reviews.reviewRequest(goal, 'check', old, undefined, part),
    { action: 'check', expectedRevision: 7, previousId: 'due', periodKey: 'original', periodAt: due.progress.periodStart })
})

test('only a complete applicable closure has a settled label and partial findings remain visible', () => {
  const complete = { state: 'settled', applicable: true, complete: true, restrictions: [] }
  assert.equal(reviews.closureLabel(complete), 'settled')
  for (const patch of [{ next: 'cursor' }, { complete: false }, { restrictions: ['pending'] }, { applicable: undefined }])
    assert.equal(reviews.closureLabel({ ...complete, ...patch }), 'closureUnknown')
  assert.equal(reviews.closureLabel({ ...complete, state: 'open', complete: false }), 'unsettled')
  assert.equal(reviews.closureLabel({ ...complete, state: null, applicable: false }), 'closureNone')
})

test('disable requires current revision and explicit absence of live references even for restricted evidence', () => {
  const value = { revision: 12, complete: false, impact: { referenced: false, impactVersion: 'proof' } }
  assert.equal(reviews.disableProof(value, 12), 'proof')
  assert.equal(reviews.disableProof(value, 11), undefined)
  for (const impact of [undefined, { impactVersion: 'proof' }, { referenced: true, impactVersion: 'proof' }])
    assert.equal(reviews.disableProof({ ...value, impact }, 12), undefined)
})

test('comparison drops filtered cursors and totals, retains the assessed identity and links only the effective pair', () => {
  const unit = { type: 'team', id: 'a' }
  const request = reviews.comparisonRequest({ role: 'assessed', object: unit, from: 10, until: 30,
    fullSelection: true, includeSummary: true, attention: 'handling', cursor: 'partial' }, 'g')
  assert.deepEqual(request, { goalIds: ['g'], from: 10, until: 30, assessed: unit, verifyUnit: true, compare: true })
  const pair = { state: 'comparable', beforeStart: 10, afterStart: 20, delta: 5 }
  const page = { complete: true, comparison: { pairs: [pair], limited: false },
    items: [10, 20].map(start => ({ goalId: 'g', start, end: start + 10, parts: [
      { effectiveReviewId: 'r' + start, latest: { reviewId: 'draft' } }] })) }
  assert.deepEqual(reviews.comparedRows(page).get(20), { pair, previous: 'r10', current: 'r20' })
  pair.state = 'partial'
  assert.equal(reviews.comparedRows(page).get(20).previous, undefined)
  page.comparison.limited = true
  assert.equal(reviews.comparedRows(page).size, 0)
  assert.equal(reviews.comparedRows({ items: page.items }).size, 0)
})

test('comparison is opt-in, ignores slow responses and discards the original page on loss of access', async () => {
  const scope = portfolio.effectScope()
  const events = []
  const panel = scope.run(() => portfolio.useGoalFulfilment({ items: [{ id: 'g' }], selected: 'g',
    capabilities: ['periodComparison'], editable: true }, event => events.push(event)))
  let deliver, calls = 0
  const page = { complete: true, items: [{ goalId: 'g', parts: [] }] }
  portfolio.api.fulfilment = async query => {
    calls++
    if (!query.compare) return page
    return new Promise(resolve => { deliver = resolve })
  }
  panel.show()
  await panel.load()
  assert.equal(calls, 1)
  const first = panel.compare('g')
  panel.attention.value = 'missing'
  deliver({ ...page, comparison: { pairs: [] } })
  await first
  assert.equal(panel.comparison.value, undefined)
  portfolio.api.fulfilment = async () => page
  await panel.load()
  await panel.compare('g')
  assert.equal(panel.comparison.value, undefined)
  assert.equal(panel.page.value, page)
  portfolio.api.fulfilment = async () => { throw { status: 403 } }
  await panel.compare('g')
  assert.deepEqual(events, ['denied'])
  assert.equal(panel.page.value, undefined)
  scope.stop()
})

test('object trace is read-only and scoped to the selected report, without continuation or action tokens', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  const view = scope.run(() => useGoalReviews(shallowRef(reviewGoal), shallowRef(false), () => {}, () => {}))
  const subject = { type: 'meter', id: 'm' }, assessed = { type: 'team', id: 't' }
  const item = { id: 'action-token', episode: 'open', event: { subject } }
  api.report = async () => ({ ...due, id: 'b' })
  api.occurrences = async () => ({ items: [item] })
  api.names = async () => new Map()
  await view.openReport('b')
  await view.occurrences(true, 'page')
  let sent
  api.trace = async (_id, query) => { sent = encode(query); return { items: [], trace: { state: 'unknown', reasons: [] } } }
  await view.showTrace(item, assessed, 'a')
  assert.deepEqual(sent, { subject, assessed, reviewId: 'b', previousReviewId: 'a' })
  assert.equal(view.trace.value.page.trace.state, 'unknown')
  api.trace = async () => ({ items: [item] })
  await view.showTrace(item, assessed)
  assert.equal(view.trace.value, undefined)
  view.close()
  assert.equal(view.events.value, undefined)
  scope.stop()
})

test('a stale trace refreshes its parent on close while revocation clears the selection immediately', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  const events = []
  const view = scope.run(() => useGoalReviews(shallowRef(reviewGoal), shallowRef(false),
    () => events.push('denied'), () => events.push('refresh')))
  const entry = { id: 'old', episode: 'one', event: { subject: { type: 'meter', id: 'm' } } }
  api.report = async () => ({ ...due, id: 'b' })
  api.occurrences = async () => ({ items: [entry] })
  api.names = async () => new Map()
  for (const failure of [{ status: 400, code: 'error.business_goal_conflict' }, { response: { status: 403 } }]) {
    await view.openReport('b')
    await view.occurrences(true)
    api.trace = async () => { throw failure }
    await view.showTrace(entry)
    assert.equal(view.trace.value, undefined)
    assert.equal(view.events.value, undefined)
    assert.equal(view.selected.value, undefined)
    if (failure.status === 400) {
      assert.equal(view.error.value, 'refreshResults')
      assert.deepEqual(events, [])
    } else assert.deepEqual(events, ['refresh', 'denied'])
    view.close()
  }
  assert.deepEqual(events, ['refresh', 'denied'])
  scope.stop()
})

test('return from a historical occurrence consumes the location once and never carries a handling token', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  const updates = []
  const view = scope.run(() => useGoalReviews(shallowRef(reviewGoal), shallowRef(false),
    () => updates.push('denied'), location => updates.push(location)))
  const subject = { type: 'finding', id: 'same' }
  const event = { subject, change: 'opened', observedAt: 15, fact: { startedAt: 11 } }
  let reads = 0
  api.report = async () => due
  api.occurrences = async () => ({ items: [{ id: 'proof-' + ++reads, episode: 'first', event }] })
  api.names = async () => new Map()
  view.eventLinks.canOpen = () => true
  view.eventLinks.openReference = async (target, valid) => valid() && target.id === subject.id
  await view.openReport(due.id)
  await view.occurrences(true)
  await view.openEvent(view.events.value.items[0])
  view.returned()
  view.returned()
  assert.equal(reads, 2)
  assert.equal(view.selected.value, undefined)
  assert.equal(view.events.value, undefined)
  assert.deepEqual(encode(updates), [{ goalId: reviewGoal.id, report: due.id, start: due.progress.periodStart,
    end: due.progress.periodEnd, subject, episode: 'first', startedAt: 11, observedAt: 15, change: 'opened' }])
  api.periods = async () => ({ items: [{ start: due.progress.periodStart, end: due.progress.periodEnd,
    parts: [{ reviewId: 'new', effectiveReviewId: 'new' }] }] })
  await view.resume(updates[0])
  assert.equal(view.error.value, 'originalChanged')
  assert.equal(view.selected.value, undefined)
  assert.equal(reads, 2)
  scope.stop()
})

test('action comparison requires the selected original report echo and clears stale results after revocation', async () => {
  const scope = portfolio.effectScope()
  const events = []
  const panel = scope.run(() => portfolio.useGoalFulfilment({ items: [{ id: 'g' }], selected: 'g',
    capabilities: ['periodComparison', 'actionFollowUp'], editable: true }, event => events.push(event)))
  const page = { complete: true, items: [{ goalId: 'g', parts: [] }] }
  let sent, followUp
  portfolio.api.fulfilment = async input => {
    sent = encode(input)
    return input.compare ? { ...page, comparison: { pairs: [], followUp } } : page
  }
  panel.show()
  await panel.load()
  const { from: start, until: end } = panel.query.value
  const selection = { reviewId: 'first', subject: { type: 'finding', id: 'f' }, startedAt: start }
  const action = { goalId: 'g', start, end, selection }
  await panel.follow(action)
  assert.deepEqual(sent.followUp, selection)
  assert.equal(panel.error.value, 'actionUnavailable')
  followUp = { reviewId: 'other', windows: [] }
  await panel.follow(action)
  assert.equal(panel.comparison.value, undefined)
  followUp = { reviewId: 'first', windows: [{ start, end, window: 'mixed' }] }
  await panel.follow(action)
  assert.equal(panel.comparison.value.comparison.followUp, followUp)
  portfolio.api.fulfilment = async () => { throw { status: 403 } }
  await panel.follow(action)
  assert.equal(panel.comparison.value, undefined)
  assert.equal(panel.page.value, undefined)
  assert.deepEqual(events, ['denied'])
  scope.stop()
})

test('a full-period read can never act as a disable preview', () => {
  const result = { full: true, complete: true, applicable: true, state: 'settled', restrictions: [], revision: 9,
    impact: { referenced: false, impactVersion: 'invalid' } }
  assert.equal(reviews.disableProof(result, 9), undefined)
  assert.equal(reviews.closureLabel(result), 'settled')
  assert.equal(reviews.closureLabel({ ...result, complete: false }), 'closureUnknown')
})

test('return matches a single observation across recovery and recurrence without reusing its action token', async () => {
  const { api, useGoalReviews, shallowRef, effectScope } = reviews
  const scope = effectScope()
  const updates = []
  const view = scope.run(() => useGoalReviews(shallowRef(reviewGoal), shallowRef(true),
    () => updates.push('denied'), location => updates.push(location)))
  const subject = { type: 'device', id: 'a' }
  const opened = { id: 'initial', episode: 'one', event: { subject, observedAt: 1, change: 'opened' } }
  const recovered = { id: 'done', episode: 'one', event: { subject, observedAt: 2, change: 'recovered' } }
  const next = { id: 'again', episode: 'two', event: { subject, observedAt: 3, change: 'opened' } }
  let rows = [opened]
  let visits = 0
  api.occurrences = async () => ({ items: rows })
  api.names = async () => new Map()
  view.eventLinks.canOpen = () => true
  view.eventLinks.openReference = async () => { visits++; return true }
  await view.openDeviations()
  await view.openEvent(opened)
  view.returned()
  const fresh = { ...opened, id: 'fresh' }
  rows = [next, recovered, fresh]
  await view.resume(updates[0])
  assert.equal(view.error.value, '')
  assert.equal(view.originalEvent.value, fresh)
  assert.equal(view.targeted(fresh).occurrenceId, 'fresh')
  assert.equal(view.targeted(opened), undefined)
  for (rows of [[next, recovered], [fresh, { ...fresh, id: 'duplicate' }], [{ ...fresh, episode: 'two' }]]) {
    await view.resume(updates[0])
    assert.equal(view.originalEvent.value, undefined)
    assert.equal(view.error.value, 'originalChanged')
  }
  rows = [fresh, { ...fresh, id: 'duplicate' }]
  await view.openDeviations()
  await view.openEvent(fresh)
  assert.equal(visits, 1)
  assert.equal(view.events.value, undefined)
  scope.stop()
})
