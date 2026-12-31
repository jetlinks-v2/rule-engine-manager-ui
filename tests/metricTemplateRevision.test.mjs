import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, ref } from 'vue'
import { resolve } from 'node:path'
import { createMetricLoader, flush, sourceRoot } from './helpers/metricRuntime.mjs'
const load = createMetricLoader({ [resolve(sourceRoot, 'components/Metric/api.ts')]: { metricApi: {} } })
const { useTemplateUpdates } = load('components/Metric/template/useTemplateUpdates.ts')
const { useTemplateReferenceLabels } = load('components/Metric/template/useTemplateReferenceLabels.ts')
const { useMetricTemplates } = load('components/Metric/template/useMetricTemplates.ts')
const { localizedTemplate } = load('components/Metric/template/text.ts')
const template = { id: 'power', version: '1', name: '能耗', inputDefinitions: [{ id: 'reading', name: '读数' }],
  parameterDefinitions: [{ id: 'factor', name: '系数' }], parameters: { factor: 1 }, definitions: [{ id: 'usage', name: '用量', expression: 'reading * params.factor' }],
  outputs: [{ metricId: 'usage', label: '用量' }], options: { custom: true, i18nMessages: { name: { en: 'Energy' }, 'input.reading.name': { en: 'Reading' }, 'parameter.factor.name': { en: 'Factor' }, 'rule.usage.name': { en: 'Consumption' }, 'output.usage.label': { en: 'Usage' } } } }
const entity = { id: 'key', name: '能耗', released: true, revision: 2, editRevision: 4, template }
const config = id => ({ id, name: id, revision: 3, templateRevision: 1, state: 'enabled' })
function setup(api) {
  const scope = effectScope(), selected = ref(entity), editable = ref(true)
  return { scope, selected, editable, updates: scope.run(() => useTemplateUpdates(selected, editable, api)) }
}

test('单项更新显式选择目标，保留其他批量选择并沿用修订和CAS', async () => {
  const writes = []
  const state = setup({
    templateRevisions: async () => [], templateReferences: async () => [config('a'), config('b')],
    applyTemplateRevision: async (id, revision, expected) => { writes.push([id, revision, expected]); return { ...config(id), templateRevision: revision, revision: expected + 1 } },
    latest: async () => [],
  })
  try {
    await state.updates.load(); state.updates.selectedIds.value = ['b']
    await state.updates.apply(false, ['a'])
    assert.deepEqual(writes, [['a', 2, 3]])
    assert.deepEqual(state.updates.selectedIds.value, ['b'])
    state.editable.value = false
    await state.updates.apply(false, ['b']); assert.equal(writes.length, 1)
  } finally { state.scope.stop() }
})

test('引用名称按类型去重分页，追加引用只读取新增对象，拒绝非请求名称', async () => {
  const scope = effectScope(), refs = ref(Array.from({ length: 35 }, (_, i) => ({ ownerType: 'device', ownerId: String(i) }))), calls = []
  refs.value.push(refs.value[0], { ownerType: 'product', ownerId: 'p' })
  const provider = ownerType => ({ ownerType, resolveObjects: async ids => { calls.push([ownerType, ids]); return [...ids.map(id => ({ ownerId: id, label: `${ownerType}-${id}` })), { ownerId: 'not-requested', label: 'Hidden' }] } })
  const dimensions = ref([provider('device'), provider('product')])
  const name = scope.run(() => useTemplateReferenceLabels(refs, dimensions))
  try {
    await flush()
    assert.deepEqual(calls.filter(([type]) => type === 'device').map(([, ids]) => ids.length), [32, 3])
    assert.equal(name(refs.value[34]), 'device-34'); assert.equal(name({ownerType:'device',ownerId:'not-requested'}), 'not-requested')
    refs.value.push({ownerType:'device',ownerId:'new'}); await flush()
    assert.deepEqual(calls.at(-1), ['device', ['new']])
    dimensions.value = [{ownerType:'device',resolveObjects:async () => { throw Error('denied') }}]; await flush()
    assert.equal(name(refs.value[0]), '0')
  } finally { scope.stop() }
})

test('名称异步返回不能覆盖切换后对象，卸载停止后续分页', async () => {
  const scope = effectScope(), refs = ref([{ownerType:'device',ownerId:'old'}]), pending = []
  const dimensions = ref([{ownerType:'device',resolveObjects:ids => new Promise(resolve => pending.push({ids,resolve}))}])
  const name = scope.run(() => useTemplateReferenceLabels(refs, dimensions))
  refs.value = [{ownerType:'device',ownerId:'new'}]; await flush()
  pending[1].resolve([{ownerId:'new',label:'New'}]); await flush()
  pending[0].resolve([{ownerId:'old',label:'Old'}]); await flush()
  assert.equal(name(refs.value[0]), 'New'); assert.equal(name({ownerType:'device',ownerId:'old'}), 'old')
  refs.value = Array.from({length:40}, (_,i) => ({ownerType:'device',ownerId:`next-${i}`})); await flush()
  scope.stop(); pending[2].resolve(pending[2].ids.map(id => ({ownerId:id,label:'Late'}))); await flush()
  assert.equal(pending.length, 3); assert.equal(name(refs.value[0]), 'next-0')
})

test('语言切换仅生成展示视图，公式和来源标识保留且原模板可往返', () => {
  const before = JSON.stringify(template)
  const en = localizedTemplate(template, 'en-US')
  assert.equal(en.name, 'Energy'); assert.equal(en.inputDefinitions[0].name, 'Reading')
  assert.equal(en.parameterDefinitions[0].name, 'Factor'); assert.equal(en.outputs[0].label, 'Usage')
  assert.equal(en.definitions[0].expression, 'reading * params.factor')
  assert.equal(en.inputDefinitions[0].id, 'reading')
  assert.equal(localizedTemplate(template, 'zh-CN').name, '能耗')
  assert.equal(JSON.stringify(template), before)
})

test('已发布模板保存/发布携带编辑修订，撤销恢复发布内容且完整模式锁定身份', async () => {
  const scope = effectScope(), editable = ref(true)
  const calls = [], notifications = []
  const pending = { ...entity, editRevision: 5, draft: { ...template, definitions: [{ id: 'usage', expression: 'reading + 1' }] } }
  const view = scope.run(() => useMetricTemplates(editable, {
    queryTemplates: async () => ({ data: [], total: 0 }),
    saveTemplate: async (value, revision) => { calls.push(['save', revision]); return pending },
    releaseTemplate: async (id, revision) => { calls.push(['release', revision]); return { ...pending, draft: null, revision: 3, editRevision: 6, template: pending.draft } },
    discardTemplateDraft: async (id, revision) => { calls.push(['discard', revision]); return { ...entity, editRevision: 6 } },
  }, undefined, message => notifications.push(message)))
  try {
    view.open(entity); assert.equal(view.readOnly.value, false)
    view.switchMode('full'); view.fullText.value = view.fullText.value.replace('id: power', 'id: other')
    await view.save(); assert.equal(calls.length, 0); assert.deepEqual(notifications, ['publishedTemplateIdentityLocked']); assert.equal(view.error.value, '')
    view.open(pending); await view.discardDraft()
    assert.equal(view.draft.value.definitions[0].expression, 'reading * params.factor')
    assert.deepEqual(calls, [['discard', 5]])
    view.open(entity); await view.release()
    assert.deepEqual(calls.slice(1), [['save', 4], ['release', 5]])
    assert.equal(view.selected.value.revision, 3)
    view.open(pending); view.newVersion()
    assert.equal(view.draft.value.definitions[0].expression, 'reading + 1')
    assert.equal(view.draft.value.version, '2'); assert.equal(view.selected.value, undefined)
    editable.value = false; await view.discardDraft(); assert.equal(calls.length, 3)
  } finally { scope.stop() }
})

test('新版本继承本地改名，首次保存成功前一直需要离开确认', async () => {
  const scope = effectScope()
  let fail = true
  const editable = ref(true)
  const view = scope.run(() => useMetricTemplates(editable, {
    queryTemplates: async () => ({ data: [entity] }),
    saveTemplate: async value => {
      if (fail) throw Error('offline')
      return { id: 'copy', template: value, released: false }
    },
  }, undefined, () => {}))
  try {
    view.open()
    assert.equal(view.hasChanges.value, false)
    view.open(entity)
    view.draft.value.name = '新名称'
    view.newVersion()
    assert.equal(view.draft.value.name, '新名称')
    editable.value = false
    assert.equal(view.hasChanges.value, true)
    editable.value = true
    assert.equal(view.hasChanges.value, true)
    await view.save()
    assert.equal(view.hasChanges.value, true)
    fail = false
    await view.save()
    assert.equal(view.hasChanges.value, false)
  } finally { scope.stop() }
})

test('新版本按同模板的版本目录递增，不覆盖已有草稿', async () => {
  const scope = effectScope(), writes = [], notifications = []
  const row = (version, id = template.id, released = true) => ({ ...entity, id: `${id}:${version}`, released, template: { ...template, id, version } })
  const base = row('2'), existingDraft = row('4', template.id, false)
  const rows = [row('1'), base, existingDraft, row('99', 'other'), row('v4'), row('v6', template.id, false), row('stable')]
  const view = scope.run(() => useMetricTemplates(ref(true), {
    queryTemplates: async () => ({ data: rows, total: rows.length }),
    saveTemplate: async (value, revision) => { writes.push([value.version, revision]); return row(value.version, value.id, false) },
  }, undefined, message => notifications.push(message)))
  try {
    view.open(); assert.equal(view.draft.value.version, '1')
    await view.load()
    for (const [source, expected] of [[row('v4'), 'v7'], [row('stable'), '5'], [base, '5']]) {
      view.open(source); view.newVersion(); assert.equal(view.draft.value.version, expected)
    }
    assert.deepEqual(writes, [])
    view.draft.value.version = '4'; await view.save()
    assert.deepEqual(notifications, ['templateVersionExists']); assert.deepEqual(writes, [])
    assert.equal(view.draft.value.version, '4'); assert.equal(view.error.value, '')
    view.draft.value.version = '5'; await view.save()
    assert.deepEqual(writes, [['5', undefined]])
  } finally { scope.stop() }
})

test('新建和两种编辑模式都不能覆写其他草稿，只有原目标能沿用编辑修订', async () => {
  const scope = effectScope(), writes = [], notices = []
  const row = (id, version) => ({ ...entity, id: id + ':' + version, released: false, template: { ...template, id, version } })
  const a = row('a', '1'), rows = [a, row('a', '2'), row('b', '1')]
  const view = scope.run(() => useMetricTemplates(ref(true), {
    queryTemplates: async () => ({ data: rows }),
    saveTemplate: async (value, revision) => {
      writes.push([value.id, value.version, revision])
      return row(value.id, value.version)
    },
  }, undefined, message => notices.push(message)))
  try {
    await view.load()
    view.open()
    view.draft.value.id = 'a'
    await view.save()
    view.open(a)
    view.draft.value.version = '2'
    await view.save()
    view.open(a)
    view.switchMode('full')
    view.fullText.value = JSON.stringify({ ...template, id: 'b', version: 1 })
    assert.equal(await view.release(), false)
    assert.equal(view.selected.value.id, a.id)
    assert.equal(view.hasChanges.value, true)
    assert.deepEqual(writes, [])
    assert.deepEqual(notices, Array(3).fill('templateVersionExists'))
    view.open(a)
    view.switchMode('full')
    view.fullText.value = JSON.stringify({ ...a.template, name: '更名', version: 1 })
    await view.save()
    view.switchMode('form')
    view.draft.value.id = 'c'
    await view.save()
    assert.deepEqual(writes, [['a', '1', a.editRevision], ['c', '1', undefined]])
  } finally { scope.stop() }
})

test('应用期间撤销指标读取权限，停止后续写入且补读模板历史，不重读引用', async () => {
  const scope = effectScope(), readable = ref(true), pending = Promise.withResolvers()
  let reads = 0, writes = 0, histories = 0
  const updates = scope.run(() => useTemplateUpdates(ref(entity), readable, {
    templateRevisions: async () => { histories++; return [{ revision: 2, publishedAt: 1 }] },
    templateReferences: async () => { reads++; return [config('a'), config('b')] },
    applyTemplateRevision: async () => { writes++; return pending.promise },
  }, readable))
  try {
    await updates.load()
    const applying = updates.apply(false, ['a', 'b'])
    readable.value = false
    await updates.load()
    assert.deepEqual(updates.references.value, [])
    pending.resolve(config('a'))
    await applying
    assert.equal(reads, 1)
    assert.equal(writes, 1)
    assert.equal(histories, 2)
    assert.deepEqual(updates.revisions.value.map(row => row.revision), [2])
    assert.deepEqual(updates.outcomes.value, {})
  } finally { scope.stop() }
})

test('按引用分页应用，沿用配置CAS，反馈读取失败不误报保存失败', async () => {
  const rows = Array.from({ length: 35 }, (_, i) => config(String(i).padStart(2, '0'))), applied = [], cursors = []
  const state = setup({
    templateRevisions: async () => [{ revision: 2, publishedAt: 1 }],
    templateReferences: async (_key, cursor) => { cursors.push(cursor); return rows.filter(item => !cursor || item.id > cursor).slice(0, 32) },
    applyTemplateRevision: async (id, revision, expected) => { applied.push([id, revision, expected]); return { ...config(id), templateRevision: revision, revision: expected + 1 } },
    latest: async () => { throw new Error('Feedback unavailable') },
  })
  try {
    await state.updates.load(); assert.equal(state.updates.references.value.length, 32)
    await state.updates.apply(true)
    assert.equal(applied.length, 35); assert.deepEqual(applied[0], ['00', 2, 3])
    assert.deepEqual(cursors, [undefined, undefined, '31'])
    assert.deepEqual(state.updates.summary.value, { saved: 35, failed: 0 })
    assert.equal(Object.keys(state.updates.outcomes.value).length, 32)
    assert.equal(state.updates.references.value[0].revision, 4)
    assert.match(state.updates.outcomes.value['00'].error, /Feedback unavailable/)
  } finally { state.scope.stop() }
})

test('保存或装载失败读取实际配置，重试使用最新CAS且切换不回填旧引用', async () => {
  const applied = []
  let fail = true, releaseRead
  const state = setup({
    templateRevisions: async () => [], templateReferences: async () => [config('c')],
    applyTemplateRevision: async (_id, revision, expected) => { applied.push(expected); if (fail) throw new Error('Load failed'); return { ...config('c'), revision: 5, templateRevision: revision } },
    getResultConfig(...args) { return this.getConfig(...args) },
    getConfig: async () => ({ ...config('c'), revision: 4, templateRevision: 2 }), latest: async () => [],
  })
  try {
    await state.updates.load(); state.updates.selectedIds.value = ['c']; await state.updates.apply(false)
    assert.deepEqual(state.updates.summary.value, { saved: 0, failed: 1 })
    assert.equal(state.updates.references.value[0].revision, 4)
    fail = false; await state.updates.apply(false); assert.deepEqual(applied, [3, 4])
    state.selected.value = { ...entity, id: 'other' }
    assert.deepEqual(state.updates.selectedIds.value, []); assert.equal(state.updates.references.value.length, 0)
  } finally { state.scope.stop() }
})

test('异步读取和撤权保护：旧页面不回填、批量不继续、修订按游标读取', async () => {
  let finish, writes = 0
  const pending = new Promise(resolve => { finish = resolve })
  const state = setup({
    templateReferences: async () => pending,
    templateRevisions: async (_key, before) => before ? [{ revision: 2, publishedAt: 1 }] : Array.from({ length: 32 }, (_, i) => ({ revision: 34 - i, publishedAt: 1 })),
    applyTemplateRevision: async () => { writes++; state.editable.value = false; return { ...config('a'), state: 'disabled' } },
  })
  try {
    const reading = state.updates.load(); state.selected.value = { ...entity, id: 'next' }
    finish([config('old')]); await reading
    assert.equal(state.updates.references.value.length, 0)
    await state.updates.load(); assert.equal(state.updates.hasMoreRevisions.value, true)
    await state.updates.loadRevisions(); assert.equal(state.updates.revisions.value.at(-1).revision, 2)
    assert.equal(state.updates.hasMoreRevisions.value, false)
    state.updates.references.value = [config('a'), config('b')]; state.updates.selectedIds.value = ['a', 'b']
    await state.updates.apply(false); assert.equal(writes, 1); assert.equal(state.updates.applying.value, false)
    await state.updates.apply(false); assert.equal(writes, 1)
  } finally { state.scope.stop() }
})

test('引用读取失败不反显为没有引用，重试成功后才确定空态', async () => {
  let fail = true
  const state = setup({ templateRevisions: async () => [], templateReferences: async () => { if (fail) throw new Error('timeout'); return [] } })
  try {
    await state.updates.load()
    assert.equal(state.updates.referencesLoaded.value, false); assert.match(state.updates.referenceError.value, /timeout/)
    fail = false; await state.updates.load()
    assert.equal(state.updates.referencesLoaded.value, true); assert.equal(state.updates.referenceError.value, '')
  } finally { state.scope.stop() }
})

test('引用续页失败保留前页与选择，重试沿用游标且不覆盖历史错误', async () => {
  const cursors = []
  const state = setup({
    templateRevisions: async () => { throw new Error('history') },
    templateReferences: async (_, cursor) => {
      cursors.push(cursor)
      if (!cursor) return Array.from({ length: 32 }, (_, i) => config(String(i)))
      if (cursors.length === 2) throw new Error('timeout')
      return [config('32')]
    },
  })
  try {
    const u = state.updates
    await u.load()
    u.selectedIds.value = ['4']
    await u.loadMore()
    assert.equal(u.references.value.length, 32)
    assert.match(u.referenceError.value, /timeout/)
    await u.loadMore()
    assert.deepEqual(cursors, [undefined, '31', '31'])
    assert.deepEqual(u.selectedIds.value, ['4'])
    assert.equal(u.references.value.length, 33)
    assert.equal(u.hasMore.value, false)
    assert.equal(u.referenceError.value, '')
    assert.match(u.error.value, /history/)
  } finally { state.scope.stop() }
})
