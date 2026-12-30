import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'
import { cloneDeep } from 'lodash-es'
import utils from './sceneFormUtils.mjs'
import { parse } from 'vue/compiler-sfc'

const require = createRequire(import.meta.url)
const editor = new URL('../views/SceneLinkage/editor/', import.meta.url)
function load(file, mocks = {}) {
  const exports = {}
  const code = ts.transpileModule(readFileSync(new URL(file, editor), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  new Function('require', 'exports', code)(id => mocks[id] ?? require(id), exports)
  return exports
}
const snapshot = load('sceneDraftSnapshot.ts')
const draftHooks = () => load('useSceneLeaveGuard.ts', {
  './sceneDraftSnapshot': snapshot,
  'vue-router': { onBeforeRouteLeave() {}, onBeforeRouteUpdate() {} },
  'ant-design-vue': { Modal: {} },
})

test('draft comparison ignores generated metadata, retains actual configuration parameters, and tracks restoration', () => {
  const data = vue.reactive({ name: '', trigger: {}, branches: [], options: { summary: '' } })
  const changes = draftHooks().useSceneDraftChanges(() => data)
  assert.equal(changes.dirty.value, false)
  changes.markClean()
  Object.assign(data, { key: 'temporary', options: { summary: 'generated', trigger: { productName: 'loaded' } } })
  assert.equal(changes.dirty.value, false)
  data.name = '新名称'
  assert.equal(changes.dirty.value, true)
  data.name = ''
  assert.equal(changes.dirty.value, false)
  data.trigger = { configuration: { key: 'business-key', options: { value: 1 }, message: { properties: { summary: 1 } } } }
  changes.markClean()
  for (const change of [
    () => { data.trigger.configuration.key = 'changed' },
    () => { data.trigger.configuration.options.value++ },
    () => { data.trigger.configuration.message.properties.summary++ },
  ]) {
    change()
    assert.equal(changes.dirty.value, true)
    changes.markClean()
  }
  data.branches.push({ when: [], then: [] })
  assert.equal(changes.dirty.value, true)
  data.branches.pop()
  assert.equal(changes.dirty.value, false)
})

test('quick visual alarm source changes remain dirty even when only options source IDs change', () => {
  const form = vue.reactive({ triggerKind: 'alarm', alarm: { modes: ['trigger'], options: { sceneId: 's1', taskTarget: 'a1' } } })
  const changes = draftHooks().useSceneDraftChanges(() => form)
  changes.markClean()
  form.alarm.options.taskTarget = 'a2'
  assert.equal(changes.dirty.value, true)
  form.alarm.options.taskTarget = 'a1'
  assert.equal(changes.dirty.value, false)
})

function guardHarness(saveChanges = async () => true, canSave = () => true) {
  const lifecycle = {}, routes = {}, listeners = new Map(), dialogs = []
  let dirty = false, saving = false
  const hooks = load('useSceneLeaveGuard.ts', {
    './sceneDraftSnapshot': snapshot,
    vue: { ...vue, onActivated: fn => { lifecycle.activate = fn }, onDeactivated: fn => { lifecycle.deactivate = fn }, onScopeDispose: fn => { lifecycle.dispose = fn } },
    'vue-router': { onBeforeRouteLeave: fn => { routes.leave = fn }, onBeforeRouteUpdate: fn => { routes.update = fn } },
    'ant-design-vue': { Modal: { confirm: config => {
      const dialog = { config, destroyed: false, update(value) { Object.assign(this.config, value) }, destroy() { this.destroyed = true } }
      dialogs.push(dialog)
      return dialog
    } } },
  })
  const previousWindow = globalThis.window
  globalThis.window = { addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) }
  const guard = hooks.useSceneLeaveGuard(() => dirty, () => saving, key => key, saveChanges, canSave)
  return { guard, lifecycle, routes, listeners, dialogs, setDirty: value => { dirty = value }, setSaving: value => { saving = value },
    cleanup() { lifecycle.dispose(); globalThis.window = previousWindow } }
}

test('route guard handles clean, saving, repeated attempts, cancel, discard and saved navigation', async () => {
  const h = guardHarness()
  try {
    assert.equal(h.routes.leave(), true)
    h.setSaving(true)
    assert.equal(h.routes.leave(), false)
    h.setSaving(false)
    h.setDirty(true)
    const first = h.routes.leave()
    assert.strictEqual(h.routes.leave(), first)
    assert.equal(h.dialogs.length, 1)
    h.dialogs[0].config.onCancel({ triggerCancel: true })
    assert.equal(await first, false)
    const second = h.routes.leave()
    // The previous dialog's delayed close must not dismiss the new decision.
    h.dialogs[0].config.afterClose()
    assert.strictEqual(h.routes.leave(), second)
    h.dialogs[1].config.onOk()
    assert.equal(await second, true)
    h.setDirty(false)
    assert.equal(h.routes.leave(), true)
    h.setDirty(true)
    const later = h.routes.leave()
    assert.equal(h.dialogs.length, 3)
    h.dialogs[2].config.onCancel({ triggerCancel: true })
    assert.equal(await later, false)
  } finally { h.cleanup() }
})

test('refresh protection follows dirty/saving state and releases listeners and unresolved navigation on disposal', async () => {
  const h = guardHarness()
  try {
    const unload = () => {
      const event = { prevented: false, preventDefault() { this.prevented = true } }
      h.listeners.get('beforeunload')(event)
      return event
    }
    assert.equal(unload().prevented, false)
    h.setDirty(true)
    assert.equal(unload().prevented, true)
    h.lifecycle.deactivate()
    assert.equal(unload().prevented, false)
    h.lifecycle.activate()
    h.setDirty(false)
    h.setSaving(true)
    assert.equal(unload().prevented, true)
    h.setSaving(false)
    h.setDirty(true)
    const pending = h.routes.leave()
    h.lifecycle.dispose()
    assert.equal(await pending, false)
    assert.equal(h.dialogs[0].destroyed, true)
    assert.equal(h.listeners.size, 0)
  } finally { h.cleanup() }
})

test('same editor UI navigation does not prompt but different route parameters are guarded', async () => {
  const h = guardHarness()
  try {
    h.setDirty(true)
    assert.equal(h.routes.update({ path: '/editor/a', params: { id: 'a' } }, { path: '/editor/a', params: { id: 'a' } }), true)
    const pending = h.routes.update({ path: '/editor/b', params: { id: 'b' } }, { path: '/editor/a', params: { id: 'a' } })
    h.dialogs[0].config.onCancel({ triggerCancel: true })
    assert.equal(await pending, false)
  } finally { h.cleanup() }
})

test('leave confirmation differentiates close, discard, successful save, failed save and rejected save', async () => {
  for (const result of [true, false, 'reject']) {
    let calls = 0
    const h = guardHarness(async () => { calls++; if (result === 'reject') throw new Error('failed'); return result })
    try {
      h.setDirty(true)
      const closed = h.routes.leave()
      h.dialogs.at(-1).config.onCancel({ triggerCancel: true })
      assert.equal(await closed, false); assert.equal(calls, 0)
      const discarded = h.routes.leave()
      h.dialogs.at(-1).config.onCancel()
      assert.equal(await discarded, true); assert.equal(calls, 0)
      const saved = h.routes.leave()
      const dialog = h.dialogs.at(-1)
      assert.equal(dialog.config.maskClosable, false); assert.equal(dialog.config.closable, true)
      await dialog.config.onOk()
      assert.equal(await saved, result === true); assert.equal(calls, 1)
    } finally { h.cleanup() }
  }
})

test('discard invokes the close callback supplied by Ant before leaving; icon close keeps the draft', async () => {
  const h = guardHarness()
  try {
    h.setDirty(true)
    const discarded = h.routes.leave()
    let closed = false
    h.dialogs.at(-1).config.onCancel(() => { closed = true })
    assert.equal(closed, true)
    assert.equal(await discarded, true)
    const stayed = h.routes.leave()
    const dialog = h.dialogs.at(-1)
    // Ant first runs afterClose, then invokes onCancel with a no-op close function for X / Escape.
    dialog.config.afterClose()
    dialog.config.onCancel(() => {})
    assert.equal(await stayed, false)
  } finally { h.cleanup() }
})

test('离开确认遵守当前保存权限，权限变化后不会误保存或丢弃草稿', async () => {
  let allowed = false, saves = 0
  const h = guardHarness(async () => { saves++; return true }, () => allowed)
  try {
    h.setDirty(true)
    const stay = h.routes.leave()
    const dialog = h.dialogs.at(-1).config
    assert.equal(dialog.okText, 'IotSceneLinkage.confirm.discardChanges')
    assert.equal(dialog.cancelText, 'IotSceneLinkage.action.cancel')
    dialog.onCancel(() => {})
    assert.equal(await stay, false)
    const discard = h.routes.leave()
    await h.dialogs.at(-1).config.onOk()
    assert.equal(await discard, true)
    allowed = true
    const save = h.routes.leave()
    allowed = false
    await h.dialogs.at(-1).config.onOk()
    assert.equal(await save, false)
    assert.equal(saves, 0)
  } finally { h.cleanup() }
})

test('quick timer local validation keeps daily schedules valid and rejects incomplete custom dates', () => {
  const { quickTimerValidation: validate } = load('quickTimerValidation.ts')
  const daily = { triggerKind: 'repeat', repeatMode: 'daily', repeatTime: '08:00', repeatWeekdays: [], repeatMonthDays: [] }
  assert.equal(validate(daily), undefined)
  for (const mode of ['weekly', 'monthly']) {
    const draft = { ...daily, repeatMode: 'custom', repeatCustomMode: mode }
    assert.equal(validate(draft), 'IotSceneLinkage.message.repeatDateRequired')
    draft[mode === 'weekly' ? 'repeatWeekdays' : 'repeatMonthDays'] = [1]
    assert.equal(validate(draft), undefined)
  }
  assert.equal(validate({ triggerKind: 'date' }), 'IotSceneLinkage.message.dateRequired')
  assert.equal(validate({ triggerKind: 'interval', interval: 0 }), 'IotSceneLinkage.message.repeatTimeRequired')
})

function sfcBindings(file, names, context) {
  const { descriptor } = parse(readFileSync(new URL(file, editor), 'utf8'))
  const source = ts.createSourceFile(file, descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const declarations = names.map(name => source.statements.find(node =>
    ts.isFunctionDeclaration(node) && node.name?.text === name || ts.isVariableStatement(node) && node.declarationList.declarations.some(d => d.name.getText(source) === name)))
  assert.ok(declarations.every(Boolean))
  const code = ts.transpileModule(declarations.map(d => d.getText(source)).join('\n'), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return new Function(...Object.keys(context), `${code}; return { ${names.join(',')} }`)(...Object.values(context))
}

function quickPickerOptions(triggers, actions, legacy = true) {
  const context = {
    ...load('triggerPickerOptions.ts'),
    computed: vue.computed, t: key => key, lockedTriggerProviders: vue.ref([]),
    triggerProviders: vue.ref(triggers.map(provider => ({ provider }))), supportedActions: vue.ref(actions),
    addDelay() {}, addNotifyAction() {},
    PROCESS_EXECUTOR: 'thing-process',
    props: { legacy, supportedTriggers: triggers, supportedActions: actions, showTimeRange: true },
  }
  const { triggerOptions, quickActions } = sfcBindings('index.vue', ['triggerOptions', 'actionEditors', 'quickActions'], context)
  const { conditionTypes } = sfcBindings('components/ConditionPickerModal.vue', ['conditionTypes'], context)
  return {
    triggers: [...new Set(triggerOptions.value.map(item => item.category))],
    conditions: conditionTypes.value.map(item => item.key),
    actions: quickActions.value.map(item => item.value),
  }
}

test('新建场景只展示入口比较和时间条件，旧查询动作仍受宿主能力约束', () => {
  const triggers = ['device', 'alarm', 'metric', 'collector']
  const actions = ['device-data', 'alarm-record-query', 'thing-process']
  const picker = quickPickerOptions(triggers, actions, false)
  assert.deepEqual(picker.conditions, ['timeRange', 'compare'])
  assert.deepEqual(picker.actions, [])
  assert.ok(picker.triggers.includes('metric'))
  assert.ok(picker.triggers.includes('collector'))
  assert.deepEqual(quickPickerOptions(triggers, ['device-data'], false).conditions, ['timeRange'])
  assert.deepEqual(quickPickerOptions(triggers, actions, true).conditions, ['timeRange', 'deviceProperty', 'iotAlarmState'])
})

test('快速配置在没有设备和视觉来源时不显示通用告警或告警查询入口', () => {
  assert.deepEqual(quickPickerOptions([], []), {
    triggers: [], conditions: ['timeRange'], actions: [],
  })
  assert.deepEqual(quickPickerOptions(['timer', 'manual', 'alarm'], ['delay', 'alarm-record-query']), {
    triggers: ['timer', 'manual'], conditions: ['timeRange'], actions: ['delay'],
  })
})

test('快速配置未启用告警时保留设备能力，单独注册查询动作不会开放告警状态', () => {
  assert.deepEqual(quickPickerOptions(['device', 'timer', 'manual'], ['device-data', 'alarm-record-query', 'device', 'delay']), {
    triggers: ['device', 'timer', 'manual'], conditions: ['timeRange', 'deviceProperty'], actions: ['device', 'delay'],
  })
})

test('物联与视觉告警按各自来源展示，触发和附加条件分别校验所需能力', () => {
  assert.deepEqual(quickPickerOptions(['device', 'alarm'], ['alarm-record-query']), {
    triggers: ['device', 'iot-alarm'], conditions: ['timeRange', 'iotAlarmState'], actions: [],
  })
  assert.deepEqual(quickPickerOptions(['ai-event', 'alarm'], ['alarm-record-query']), {
    triggers: ['visual-alarm', 'ai-event'], conditions: ['timeRange', 'visualAlarmState'], actions: [],
  })
  assert.deepEqual(quickPickerOptions(['device', 'alarm', 'ai-event', 'multi'], ['device-data', 'sceneNotify']), {
    triggers: ['device', 'iot-alarm', 'visual-alarm', 'ai-event'], conditions: ['timeRange', 'deviceProperty'], actions: ['sceneNotify'],
  })
  assert.deepEqual(quickPickerOptions(['device', 'alarm', 'ai-event'], ['device-data', 'alarm-record-query']).conditions,
    ['timeRange', 'deviceProperty', 'iotAlarmState', 'visualAlarmState'])
})

test('快速配置分别根据后端触发器和动作提供采集器，不依赖设备或告警', () => {
  assert.deepEqual(quickPickerOptions(['collector', 'multi'], []), {
    triggers: ['collector'], conditions: ['timeRange'], actions: [],
  })
  assert.deepEqual(quickPickerOptions(['manual'], ['collector']), {
    triggers: ['manual'], conditions: ['timeRange'], actions: ['collector'],
  })
  assert.deepEqual(quickPickerOptions(['collector', 'timer', 'extension'], ['collector', 'delay', 'extension']), {
    triggers: ['timer', 'collector'], conditions: ['timeRange'], actions: ['collector', 'delay'],
  })
})

test('快速配置新增采集器动作在确认后插入，重新编辑保留动作 ID', () => {
  const form = { actions: [] }, collectorActionIndex = vue.ref(), actionPickerVisible = vue.ref(true)
  const { selectAction, saveCollectorAction, openCollectorAction } = sfcBindings('index.vue', [
    'actionEditors', 'quickActions', 'selectAction', 'openCollectorAction', 'saveCollectorAction', 'updateAction',
  ], {
    form, collectorActionIndex, actionPickerVisible, computed: vue.computed, t: key => key,
    supportedActions: vue.ref(['collector']), addDelay() {}, addNotifyAction() { assert.fail() },
    clearActionValidationIfResolved() {},
  })
  selectAction('device')
  assert.equal(collectorActionIndex.value, undefined)
  selectAction('collector')
  assert.equal(collectorActionIndex.value, 0)
  assert.equal(form.actions.length, 0)
  saveCollectorAction({ handlerType: 'read' }, { pointName: '温度' })
  assert.equal(collectorActionIndex.value, undefined)
  assert.equal(form.actions[0].type, 'collector')
  form.actions[0].actionId = 9
  openCollectorAction(0)
  saveCollectorAction({ handlerType: 'write', value: false }, { pointName: '开关' })
  assert.deepEqual(form.actions, [{ type: 'collector', actionId: 9, config: { handlerType: 'write', value: false }, options: { pointName: '开关' } }])
})

function detailedPickerOptions(triggers, actions, lockedTriggerProviders = []) {
  const props = {
    supportedTriggers: triggers, lockedTriggerProviders,
    triggerProviders: triggers.map(provider => ({ provider })),
    actionProviders: actions.map(provider => ({ provider })),
  }
  const { triggerOptions, multiTriggerOptions, actionOptions, alarmSources } = sfcBindings('detail/DetailedSceneEditor.vue', [
    'triggerOptions', 'alarmSources', 'multiTriggerOptions', 'actionOptions',
  ], {
    ...load('triggerPickerOptions.ts'), props, computed: vue.computed, t: key => key,
    MULTI_TRIGGER_PROVIDERS: ['device', 'timer', 'alarm', 'ai-event'],
  })
  return {
    triggers: triggerOptions.value.map(item => item.value),
    multi: multiTriggerOptions.value.filter(item => !item.disabled).map(item => item.value),
    actions: actionOptions.value.map(item => item.value),
    sources: alarmSources.value,
  }
}

test('详细配置在缺少告警或设备来源时隐藏对应触发器和查询，保留其他后端扩展', () => {
  const actions = ['device-data', 'alarm-record-query', 'notify', 'alarm', 'delay', 'collector']
  assert.deepEqual(detailedPickerOptions(['manual', 'timer', 'collector', 'alarm', 'multi'], actions), {
    triggers: ['timer', 'manual', 'collector'], multi: ['repeat'], actions: ['delay', 'collector'], sources: [],
  })
  assert.deepEqual(detailedPickerOptions(['device', 'timer'], actions), {
    triggers: ['device', 'timer'], multi: ['property', 'repeat'], actions: ['device-data', 'delay', 'collector'], sources: [],
  })
})

test('详细配置首次和追加触发器共用可用来源，触发类型锁不限制告警查询来源', () => {
  assert.deepEqual(detailedPickerOptions(['ai-event', 'alarm', 'multi'], ['alarm-record-query']), {
    triggers: ['visual-alarm', 'ai-event'], multi: ['visual-alarm', 'ai-event'], actions: ['alarm-record-query'], sources: ['visual-ai'],
  })
  assert.deepEqual(detailedPickerOptions(['device', 'alarm', 'multi'], []), {
    triggers: ['device', 'iot-alarm'], multi: ['property', 'iot-alarm'], actions: [], sources: ['iot-device'],
  })
  assert.deepEqual(detailedPickerOptions(['device', 'alarm', 'ai-event', 'multi'], ['alarm-record-query'], ['device']), {
    triggers: ['device', 'iot-alarm', 'visual-alarm', 'ai-event'], multi: ['property'], actions: ['alarm-record-query'], sources: ['iot-device', 'visual-ai'],
  })
})

function preview(rule) {
  const t = key => key.split('.').at(-1)
  const context = { computed: vue.computed, props: { rule, termColumns: {} }, t, calendarTags: vue.ref([]),
    summaryPartsText: parts => parts.map(p => p.text).join(''),
    detailedTriggerSummaryParts: () => [{ text: '设备上线' }],
    detailedConditionSummaryParts: terms => (terms || []).map(term => ({ text: term.description })),
    detailedDebounceSummaryParts: () => [], formatActionParts: action => [{ text: action.description }] }
  return sfcBindings('detail/DetailedSceneRuleSummary.vue', ['asRecords', 'asRecord', 'formatAction', 'formatParallelActionParts', 'previewLines'], context).previewLines.value
}

test('confirming a detailed trigger opens empty first-branch conditions and preserves existing conditions and actions', () => {
  const actions = [{ actions: [{ executor: 'delay', delay: { time: 5 } }] }]
  const data = vue.ref({ branches: [{ when: [], then: actions }], options: { when: [{ terms: [] }] } })
  const triggerPending = vue.ref(true)
  const defaultBranches = [{ when: [{ type: 'and', terms: [{ value: { source: 'fixed' } }] }] }]
  const { completeTriggerConfig } = sfcBindings('detail/DetailedSceneEditor.vue', ['completeTriggerConfig'], {
    data, triggerPending, pendingTriggerSnapshot: {}, defaultBranches,
    cloneDeep: structuredClone, assignmentKey: value => value,
  })
  completeTriggerConfig()
  assert.equal(triggerPending.value, false)
  assert.deepEqual(JSON.parse(JSON.stringify(data.value.branches[0].when)), defaultBranches[0].when)
  assert.notStrictEqual(data.value.branches[0].when, defaultBranches[0].when)
  assert.deepEqual(JSON.parse(JSON.stringify(data.value.branches[0].then)), actions)
  assert.deepEqual(JSON.parse(JSON.stringify(data.value.options.when[0].terms)), [{ terms: [['', 'eq', '', 'and']] }])
  data.value.branches[0].when = [{ column: 'temperature', value: 0 }]
  completeTriggerConfig()
  assert.deepEqual(JSON.parse(JSON.stringify(data.value.branches[0].when)), [{ column: 'temperature', value: 0 }])
})

test('detailed preview preserves independent when/then pairs and otherwise conditions in mixed branches', () => {
  const branch = (description, executeAnyway) => ({ executeAnyway, when: [{ description: `${description}条件` }], then: [{ actions: [{ description: `${description}动作` }] }] })
  const lines = preview({ branches: [branch('首个'), branch('独立', true), branch('否则'), branch('下一独立', true)], options: {} })
  assert.deepEqual(lines.map(line => [line.kind, line.value]), [
    ['when', '设备上线'], ['and', '首个条件'], ['then', '首个动作'],
    ['when', '设备上线'], ['and', '独立条件'], ['then', '独立动作'],
    ['otherwise', 'previewOtherwiseDescription'], ['and', '否则条件'], ['then', '否则动作'],
    ['when', '设备上线'], ['and', '下一独立条件'], ['then', '下一独立动作'],
  ])
  assert.equal(new Set(lines.map(line => line.key)).size, lines.length)
})

test('detailed preview retains trigger, shared conditions and empty-action placeholders for independent branches', () => {
  const lines = preview({ terms: [{ description: '共用门槛' }], branches: [{ then: [] }, { executeAnyway: true, then: [] }], options: {} })
  assert.deepEqual(lines.map(line => line.kind), ['when', 'and', 'then', 'when', 'and', 'then'])
  assert.ok(lines.filter(line => line.kind === 'then').every(line => line.empty))
})

test('failed detailed saves preserve the loaded baseline; only successful saves mark the editor saved', async () => {
  const canonicalDraft = vue.ref({ name: '原始名称' }), saving = vue.ref(false)
  let fail = true, saved = 0, navigations = 0
  const { saveDetailed } = sfcBindings('index.vue', ['saveDetailed'], {
    canonicalDraft, saving, form: {}, originalSnapshot: vue.ref({}), sceneRouteKey: vue.ref('scene'),
    hasUnsupportedLegacyAction: () => false, t: key => key, onlyMessage() {},
    mergeDetailedDraft: (_base, scene) => ({ ...scene }),
    persistCanonicalDraft: async () => { if (fail) throw new Error('save failed') },
    detailedEditor: vue.ref({ revision: 'current', markClean: () => saved++ }),
    savedCurrentRevision: unchanged => unchanged, menuStore: { jumpPage: () => navigations++ },
  })
  await saveDetailed({ name: '修改后的名称' })
  assert.equal(canonicalDraft.value.name, '原始名称')
  assert.equal(saving.value, false)
  assert.equal(saved, 0)
  assert.equal(navigations, 0)
  fail = false
  await saveDetailed({ name: '修改后的名称' })
  assert.equal(canonicalDraft.value.name, '修改后的名称')
  assert.equal(saved, 1)
  assert.equal(navigations, 1)
})

test('取消单触发编辑清除临时输出、还原设备，不回写无关的场景字段', () => {
  const form = vue.reactive({ ...utils.defaultForm(), triggerKind: 'event', deviceIds: ['a'], eventId: 'fault' })
  const editor = sfcBindings('index.vue', ['openScope', 'cancelTriggerScope', 'openTriggerEditor', 'cancelTriggerEditor'], {
    form, ...utils, loadMetadata() {}, deviceTriggerSnapshot: vue.ref(), deviceTriggerWasNew: vue.ref(false),
    deviceTriggerChosen: vue.ref(true), scopeVisible: vue.ref(false), triggerEditorWasNew: vue.ref(false),
    triggerEditorVisible: vue.ref(false), triggerEditorError: vue.ref(), triggerEditorSnapshot: vue.ref(),
  })
  editor.openScope()
  Object.assign(form, { eventOutputId: 'count', eventTermValue: 0, deviceIds: ['b'], name: 'changed' })
  editor.cancelTriggerScope()
  assert.deepEqual(form.deviceIds, ['a'])
  assert.equal(form.eventOutputId, undefined)
  assert.equal(form.eventTermValue, undefined)
  assert.equal(form.name, 'changed')
  form.triggerKind = 'repeat'
  editor.openTriggerEditor()
  form.repeatWeekdays.push(2)
  editor.cancelTriggerEditor()
  assert.deepEqual(form.repeatWeekdays, [])
})

test('事件卡片只在确认后写入输出字段和条件，取消时保留原有范围与空字段', () => {
  const card = vue.reactive({ ...utils.defaultMultiTriggerForm(), triggerKind: 'event', productId: 'p',
    deviceIds: ['a'], eventId: 'fault', triggerReading: { id: 'original' } })
  // 历史配置可能完全没有输出字段，也可能显式保留 undefined。
  delete card.eventOutputId
  const original = cloneDeep(card)
  const editor = sfcBindings('components/MultiTriggerCard.vue', [
    'draft', 'trigger', 'openEditor', 'changeEventOutput', 'closeEditor', 'cancelEditor', 'saveEditor',
  ], {
    ref: vue.ref, computed: vue.computed, props: { trigger: card }, cloneDeep, loadMetadata() {},
    timerError: vue.ref(), deviceTriggerChosen: vue.ref(), createdByPicker: vue.ref(false),
    productSelectorVisible: vue.ref(false), deviceEditorVisible: vue.ref(false), triggerEditorVisible: vue.ref(false),
    isDevice: vue.ref(true), eventOutputOptions: vue.ref([{ value: 'count', label: '次数' }]),
    ...load('quickTimerValidation.ts'),
  })
  const setCount = () => {
    editor.openEditor()
    editor.trigger.value.eventOutputId = 'count'
    editor.changeEventOutput('count')
    editor.trigger.value.eventTermValue = 0
    editor.trigger.value.deviceIds.push('b')
  }
  setCount()
  assert.deepEqual(card, original)
  editor.cancelEditor()
  assert.deepEqual(card, original)
  setCount()
  editor.saveEditor()
  assert.equal(card.eventOutputId, 'count')
  assert.equal(card.eventOutputName, '次数')
  assert.equal(card.eventTermValue, 0)
  assert.equal(card.triggerReading, undefined)
  assert.deepEqual(card.deviceIds, ['a', 'b'])
  editor.openEditor()
  editor.trigger.value.eventOutputId = undefined
  editor.changeEventOutput()
  editor.cancelEditor()
  assert.equal(card.eventOutputId, 'count')
  assert.equal(card.eventTermValue, 0)
})

test('快捷卡片按选中的单个实例加载字段，详细配置保留多选范围', () => {
  const draft = vue.ref({ ...utils.defaultMultiTriggerForm(), triggerKind: 'online', deviceIds: ['a', 'b'],
    triggerReading: { id: 'old' } })
  const props = { legacy: true, detailed: false }
  const methods = sfcBindings('components/MultiTriggerCard.vue', ['selectDevice', 'validateDeviceTrigger'], {
    props, draft, trigger: draft, fixedTriggerDevice: utils.fixedTriggerDevice,
    selectedDeviceTriggerKind: vue.ref('online'), onlyMessage() {}, t: key => key,
  })
  assert.equal(methods.validateDeviceTrigger(), false)
  methods.selectDevice({ id: 'c', name: '设备 C' })
  assert.equal(utils.fixedTriggerDevice(draft.value), 'c')
  assert.equal(draft.value.triggerReading, undefined)
  assert.equal(methods.validateDeviceTrigger(), true)
  props.detailed = true
  draft.value.deviceIds = ['a', 'b']
  methods.selectDevice({ id: 'a', name: '设备 A' })
  assert.deepEqual(draft.value.deviceIds, ['a', 'b'])
  assert.equal(methods.validateDeviceTrigger(), true)
})

test('cancelling a newly selected detailed trigger restores the exact draft and clean state', async () => {
  const original = { name: '', trigger: {}, branches: [{ when: [{ terms: [{ value: { source: 'fixed' } }] }], then: [] }], options: {} }
  const data = vue.ref(structuredClone(original)), triggerPending = vue.ref(false)
  const changes = draftHooks().useSceneDraftChanges(() => data.value)
  changes.markClean()
  const methods = sfcBindings('detail/DetailedSceneEditor.vue', ['changeTrigger', 'selectTriggerFromPicker', 'removeTrigger', 'cancelNewTrigger'], {
    data, triggerPending, pendingTriggerSnapshot: undefined, props: { lockedTriggerProviders: [] },
    triggerPickerVisible: vue.ref(true), getDraft: () => JSON.parse(JSON.stringify(data.value)),
    triggerOptions: vue.ref([{ value: 'timer', provider: 'timer' }]), nextTick: vue.nextTick,
    findSceneCondition: () => undefined, sceneForm: vue.ref(), timerTriggerRef: vue.ref(), deviceRef: vue.ref(), collectorRef: vue.ref(), saasTriggerRef: vue.ref(),
  })
  await methods.selectTriggerFromPicker('visual-alarm')
  assert.deepEqual(JSON.parse(JSON.stringify(data.value)), original)
  await methods.selectTriggerFromPicker('timer')
  assert.deepEqual(data.value.branches[0].when, [])
  assert.equal(changes.dirty.value, true)
  methods.cancelNewTrigger()
  assert.deepEqual(JSON.parse(JSON.stringify(data.value)), original)
  assert.equal(changes.dirty.value, false)
  assert.equal(triggerPending.value, false)
})

test('an unconfirmed operation protects a clean quick draft until it is discarded', () => {
  const operations = { dirty: vue.ref(false) }
  const { hasUnsavedChanges } = sfcBindings('index.vue', ['pendingQuickEdits', 'hasUnsavedChanges'], {
    computed: vue.computed, loadingScene: vue.ref(false), modeResetDirty: vue.ref(false),
    editorMode: vue.ref('quick'), nameEdit: vue.ref(), descriptionEdit: vue.ref(),
    quickChanges: { dirty: vue.ref(false) }, comparisonIndex: vue.ref(), operations,
  })
  assert.equal(hasUnsavedChanges.value, false)
  operations.dirty.value = true
  assert.equal(hasUnsavedChanges.value, true)
  operations.dirty.value = false
  assert.equal(hasUnsavedChanges.value, false)
})

test('concurrent saves share the guard from the first await and release it on validation failure', async () => {
  const saving = vue.ref(false)
  let finish, attempts = 0
  const { save } = sfcBindings('index.vue', ['save'], {
    saving,
    commitHeading: () => { attempts++; return new Promise(resolve => { finish = resolve }) },
  })
  const first = save()
  const second = save()
  assert.equal(attempts, 1)
  finish(false)
  await Promise.all([first, second])
  assert.equal(saving.value, false)
})

test('saving an older revision keeps later edits and retries using the created scene ID', async () => {
  const form = vue.reactive({ ...utils.defaultForm(), triggerKind: 'manual', name: 'A',
    actions: [{ type: 'delay', time: 23, unit: 'seconds' }] })
  utils.buildRequest(form)
  assert.equal(form.branchId, undefined)
  assert.equal(form.actions[0].actionId, undefined)
  const delay = scene => {
    const branch = scene.branches[0]
    const action = branch.then[0].actions[0]
    assert.ok(branch.branchId && action.actionId)
    assert.equal(branch.branchId, form.branchId)
    assert.equal(action.actionId, form.actions[0].actionId)
    return action.delay.time
  }
  const quickChanges = draftHooks().useSceneDraftChanges(() => form)
  quickChanges.markClean()
  let release, submitted, edits = 0, creates = 0, navigations = 0
  const gate = new Promise(resolve => { release = resolve })
  const request = new Promise(resolve => { submitted = resolve })
  const comparisonIndex = vue.ref(0), pendingQuickEdits = vue.ref(false)
  const updateAllowed = vue.ref(false)
  const { save, savePermission } = sfcBindings('index.vue', ['savePermission', 'canSave', 'lockedTriggerRoot', 'persistCanonicalDraft', 'savedCurrentRevision', 'save'], {
    computed: vue.computed, originalSnapshot: vue.ref({}),
    authStore: { hasPermission: key => key === 'list:add' || (key === 'list:update' && updateAllowed.value) },
    form, quickChanges, savedModifyTime: vue.ref(), saving: vue.ref(false), modeResetDirty: vue.ref(false), commitHeading: async () => true,
    quickResetFromDetailed: vue.ref(false), ensureSceneCompatible: async () => true,
    comparisonIndex, pendingQuickEdits, newComparison: vue.ref({ finish() {
      form.name = 'Confirmed'
      comparisonIndex.value = undefined
      return true
    } }),
    operations: { prepareSave: async () => true, reading: vue.ref() }, loadSceneProviders() {},
    validate: async () => true, resolveSceneConditionColumns: async () => ({}), withTriggerFields: async value => value,
    mergeQuickDraft: (_, input) => input, buildRequest: utils.buildRequest, ensureSceneIds: utils.ensureSceneIds,
    quickProjectionBase: vue.ref(), canonicalDraft: vue.ref(), t: key => key, onlyMessage() {},
    menuStore: { jumpPage: () => navigations++ }, sceneRouteKey: vue.ref('list'),
    createSceneLinkage: async scene => { creates++; submitted(delay(scene)); await gate; return { success: true, result: { id: 'created', modifyTime: 10 } } },
    updateSceneLinkage: async (id, scene) => { assert.equal(id, 'created'); assert.equal(scene.modifyTime, 10); assert.equal(delay(scene), 26); edits++; return { success: edits > 1 } },
  })
  const pending = save()
  assert.equal(await request, 23)
  assert.equal(form.name, 'Confirmed')
  form.actions[0].time = 26
  release()
  assert.equal(await pending, false)
  assert.equal(navigations, 0)
  assert.equal(quickChanges.dirty.value, true)
  assert.equal(savePermission.value, 'list:update')
  assert.equal(await save(), false)
  assert.equal(edits, 0)
  updateAllowed.value = true
  assert.equal(await save(), false)
  assert.equal(quickChanges.dirty.value, true)
  assert.equal(await save(), true)
  assert.deepEqual([creates, edits, navigations], [1, 2, 1])
  assert.equal(quickChanges.dirty.value, false)
})

test('both editors keep the last confirmed modification time and reject stale drafts', async () => {
  const savedModifyTime = vue.ref(7), messages = [], sent = []
  const { ensureSceneCompatible, persistCanonicalDraft } = sfcBindings('index.vue', ['ensureSceneCompatible', 'persistCanonicalDraft'], {
    form: { id: 'scene' }, savedModifyTime, canSave: vue.ref(true), lockedTriggerRoot: vue.ref(''), t: key => key, onlyMessage: key => messages.push(key),
    getSceneDetail: async () => ({ result: { modifyTime: 10 } }),
    updateSceneLinkage: async (_, body) => {
      sent.push(body.modifyTime)
      if (sent.length === 2) throw Error('Conflict')
      return { success: true, result: { modifyTime: 8 } }
    },
  })
  assert.equal(await persistCanonicalDraft({ modifyTime: 3 }), 'scene')
  await assert.rejects(persistCanonicalDraft({}), /Conflict/)
  assert.deepEqual(sent, [7, 8])
  assert.equal(savedModifyTime.value, 8)
  assert.equal(await ensureSceneCompatible('scene'), false)
  assert.deepEqual(messages, ['IotSceneLinkage.message.modifiedElsewhere'])
})

test('known list states use the page locale even when the server supplies translated text', () => {
  const { sceneStateLabel } = sfcBindings('../index.vue', ['stateValue', 'sceneStateLabel'], { t: key => key })
  assert.equal(sceneStateLabel({ state: { value: 'started', text: '正常' } }), 'IotSceneLinkage.state.started')
  assert.equal(sceneStateLabel({ state: 'disable' }), 'IotSceneLinkage.state.disable')
  assert.equal(sceneStateLabel({ state: { value: 'other', text: 'Other' } }), 'Other')
})

test('toggle retains the confirmed direction, serializes per scene and requires server confirmation', async () => {
  const pendingIds = vue.ref(new Set()), messages = []
  let finish, calls = 0, reloads = 0, reads = 0
  const { toggle } = sfcBindings('../index.vue', ['toggle'], {
    pendingIds, stateValue: scene => scene.state, t: key => key,
    getSceneDetail: async id => {
      assert.equal(id, 'one')
      reads++
      if (reads === 1) throw new Error('unavailable')
      return { success: true, result: { state: 'disable' } }
    },
    enableScene: () => { calls++; return new Promise(resolve => { finish = resolve }) },
    disableScene: async () => { throw new Error('response lost after commit') },
    onlyMessage: (_, level) => messages.push(level), reload: () => reloads++,
  })
  const scene = { id: 'one', state: 'disable', options: { editorMode: 'detail' }, branches: [{ process: {} }, { process: {} }] }
  const first = toggle(scene, true)
  await toggle(scene, true)
  await new Promise(setImmediate)
  assert.equal(calls, 1)
  finish({ success: false })
  await first
  assert.equal(reloads, 1)
  assert.equal(scene.state, 'disable')
  assert.deepEqual(messages, ['error'])
  const second = toggle(scene, true)
  await new Promise(setImmediate)
  finish({ success: true })
  await second
  assert.equal(scene.state, 'started')
  await toggle(scene, true)
  assert.equal(calls, 2)
  assert.equal(reads, 1)
  await toggle(scene, false)
  assert.equal(reads, 2)
  assert.equal(scene.state, 'disable')
  assert.equal(reloads, 3)
  assert.deepEqual(messages, ['error', 'success', 'warning'])
  assert.equal(pendingIds.value.size, 0)
})

test('scene actions do not grant independent process management permissions', () => {
  const menus = JSON.parse(readFileSync(new URL('../baseMenu.json', import.meta.url), 'utf8'))
  assert.doesNotMatch(JSON.stringify(menus), /"permission":"process-execution"/)
})
