import assert from 'node:assert/strict'
import test from 'node:test'
import { h, ref } from 'vue'
import { createMetricLoader, createMetricRenderer, flush, passthrough, sourceRoot, textContent, walk } from './helpers/metricRuntime.mjs'
import { resolve } from 'node:path'

const context = { ownerType: 'device', ownerId: 'device-a', editable: false }
const config = (id, order, featured = false) => ({ id, name: id, ownerType: context.ownerType, ownerId: context.ownerId, targetType: 'device', targetId: context.ownerId,
  templateId: id, templateVersion: '1', scope: 'single', state: 'enabled', dataVersion: 'v1', enabledAt: 1, presentation: { order, featured }, inputMappings: {}, parameters: {} })
const metricFile = file => resolve(sourceRoot, 'components/Metric', file)
const { metricReadingTime } = createMetricLoader()('components/Metric/presentation.ts')
const { selectDeviceMetricPreview } = createMetricLoader()('components/Metric/overview/deviceMetricPreview.ts')

test('overview previews five in metric order and expands all usable configurations, including ordinary metrics', () => {
  const first = config('featured-1', 1, true)
  const childDefinition = { ...config('define-for-children', 0, true), scope: 'children' }
  const ordinary = Array.from({ length: 6 }, (_, i) => config(`ordinary-${i}`, i))
  const all = [...ordinary].reverse().concat(childDefinition, first)
  assert.deepEqual(selectDeviceMetricPreview(all, context, false).visible.map(c => c.id), [first, ...ordinary.slice(0, 4)].map(c => c.id))
  assert.deepEqual(selectDeviceMetricPreview(all, context, true).visible.map(c => c.id), [first, ...ordinary].map(c => c.id))
  assert.equal(selectDeviceMetricPreview(all, context, false).total, 7)
})

test('概览时效依次采用实际读取、计算和来源时间，不补当前时刻', () => {
  const value = { state: { readView: { time: 5000 } }, evaluationTime: 3000, eventTime: 1000 }
  assert.equal(metricReadingTime(value, 'en').label, 'readAt')
  assert.equal(metricReadingTime(value, 'en').iso, new Date(5000).toISOString())
  assert.equal(metricReadingTime({ ...value, state: undefined }, 'en').label, 'updatedAt')
  assert.equal(metricReadingTime({ eventTime: 1000 }, 'en').label, 'sourceTime')
  for (const missing of [undefined, {}, { eventTime: NaN }]) assert.equal(metricReadingTime(missing, 'en'), undefined)
})

test('overview shares uncollapsed cards across limits and loads only visible histories', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const previous = globalThis.document
  const visibility = new Map()
  globalThis.document = { hidden: false, addEventListener: (event, fn) => visibility.set(event, fn), removeEventListener: event => visibility.delete(event) }
  const templateReads = [], snapshots = [], histories = [], diagnoses = []
  const ids = ['first', 'second', 'third', 'normal-0', 'normal-1', 'normal-2', 'normal-3']
  const byOwner = [config('normal-3', 3), config('normal-0', 0), config('normal-1', 1), { ...config('normal-2', 2), outputStorage: { recorded: { mode: 'latest' } }, presentation: { order: 2, summaryOutputs: [] } },
    { ...config('third', 3, true), outputStorage: { recorded: { mode: 'latest' } } },
    { ...config('second', 2, true), inputMappings: undefined }, config('first', 1, true)]
  const sample = (id, value) => ({ metricId: 'reading', value, thingType: 'device', thingId: context.ownerId,
    evaluationTime: Date.now(), dataVersion: 'v1', tags: { enabledAt: 1, configId: id } })
  let readable = true
  const api = {
    byOwner: async (type, ownerId) => {
      assert.equal(type, 'device')
      return ownerId === context.ownerId ? byOwner : ownerId === 'one' ? [{ ...config('alone', 0), ownerId, targetId: ownerId }] : []
    },
    configTemplate: async id => {
      templateReads.push(id)
      return { id, name: id, version: '1', outputs: [{ metricId: 'reading', label: 'Primary status', displayHint: { zh: '状态口径', en: 'Status semantics' }, persist: false, options: id === 'second' ? { cardTrendInput: 'property' } : { cardTrendOutput: 'recorded' } },
        { metricId: 'secondary', label: 'Auxiliary output', unit: 'V' }, { metricId: 'recorded', valueType: 'double', label: 'Recorded output', unit: 'A' }],
        inputDefinitions: [{ id: 'property', name: 'Voltage', valueType: { type: 'double' } }], parameterDefinitions: [], definitions: [] }
    },
    latest: async (ids, target) => {
      assert.equal(target.targetId, ids[0] === 'alone' ? 'one' : context.ownerId)
      snapshots.push(ids)
      if (!readable) return []
      return ids.map(id => ({ configId: id, outputs: id === 'second' ? {} : { reading: sample(id, snapshots.length), secondary: { ...sample(id, snapshots.length + 20), metricId: 'secondary' }, recorded: { ...sample(id, 3), metricId: 'recorded' } } }))
    },
    watchResults() { assert.fail('overview must not subscribe to results or history') },
    watchLatest() { assert.fail('overview must not subscribe to latest results') },
    history(id, request) {
      histories.push({ id, request })
      return Promise.resolve([{ metricId: 'recorded', value: 8 }])
    },
  }
  const load = createMetricLoader({
    [metricFile('api.ts')]: { metricApi: api },
    [metricFile('extensions/MetricCardContent.vue')]: { __esModule: true, default: { inheritAttrs: false,
      props: { context: Object, configuration: Object, output: Object, overview: Boolean, hideOverviewLabel: Boolean, wrapReading: Boolean, value: Object, deviceDetail: Boolean, trendOnly: Boolean, history: Object },
      setup(props, { slots }) {
        return () => props.trendOnly ? h('metric-trend', { id: props.configuration.id, values: props.history?.values }) : h('metric-content', {
          id: props.configuration.id, reading: props.output.metricId, editable: props.context.editable,
          overview: props.overview, hideOverviewLabel: props.hideOverviewLabel, wrapReading: props.wrapReading, detail: props.deviceDetail, readingValue: props.value?.value }, slots['result-action']?.())
      } } },
    'vue-i18n': { useI18n: () => ({ t: (key, args) => key === 'previewTotal' ? String(args.count) : key, locale: ref('en') }) },
  })
  const View = load('components/Metric/overview/MetricDeviceOverview.vue').default
  const { renderer, root } = createMetricRenderer()
  const deviceId = ref(context.ownerId)
  const hideHeading = ref(false)
  const previewLimit = ref(undefined)
  const hideWhenEmpty = ref(false)
  const cardResultAction = result => ({ label: 'Diagnose', run: () => diagnoses.push(result) })
  let navigations = 0
  const readCardInputHistory = async () => ({ values: [] })
  const app = renderer.createApp({ setup: () => () => h(View, { deviceId: deviceId.value, key: deviceId.value, hideHeading: hideHeading.value, previewLimit: previewLimit.value, hideWhenEmpty: hideWhenEmpty.value, cardResultAction, readCardInputHistory },
    { actions: () => h('button', { onClick: () => navigations++ }, 'All metrics') }) })
  for (const [name, tag] of [['a-button','button'], ['a-spin','spin'], ['a-tooltip','tip'], ['a-tag','tag'], ['a-popover','popover'], ['a-range-picker','range-picker'], ['AIcon','icon']]) app.component(name, passthrough(tag))
  try {
    app.mount(root); await flush()
    const cards = () => walk(root, node => node.type === 'metric-content').map(node => node.props)
    const button = label => walk(root, node => node.type === 'button' && textContent(node).trim() === label)[0]
    const details = () => walk(root, node => node.props.class === 'metric-overview-detail metric-device-overview__detail')
    const trends = () => walk(root, node => node.type === 'metric-trend')
    const disclosure = () => walk(root, node => node.type === 'footer').flatMap(footer => walk(footer, node => node.type === 'button'))[0]
    const refresh = () => walk(root, node => node.type === 'button' && node.props['aria-label'] === 'refresh')[0]
    const diagnosis = () => walk(root, node => node.type === 'button' && textContent(node) === 'Diagnose')
    const count = () => walk(root, node => node.props.class === 'metric-device-overview__count')[0]
    assert.deepEqual(cards().map(({id, reading, editable, overview, detail}) => ({id, reading, editable, overview, detail})),
      ['first','second'].map(id => ({ id, reading:'reading', editable:false, overview:true, detail:true })))
    assert.equal(textContent(count()), '7', 'count configurations, not the number of outputs')
    assert.deepEqual(templateReads, ['first', 'second'])
    assert.deepEqual(snapshots, [['first', 'second']])
    assert.deepEqual(histories.map(({ id }) => id), ['first'])
    assert.deepEqual(trends().map(trend => trend.props.id), ['first', 'second'])
    assert.equal(walk(root, node => node.props.class === 'metric-device-overview__item-disclosure').length, 0)
    assert.equal(refresh().props.title, 'refresh')
    assert.equal(walk(root, node => node.type === 'button' && node.props['aria-label'] === 'hour')[0].props['aria-pressed'], true)
    const day = walk(root, node => node.type === 'button' && node.props['aria-label'] === 'day')[0]
    assert.ok(day)
    assert.equal(walk(root, node => node.type === 'button' && node.props['aria-label'] === 'custom').length, 0)
    day.props.onClick(); await flush()
    const bounds = histories.at(-1).request.query.terms[0].value
    assert.equal(bounds[1] - bounds[0], 86_400_000)
    assert.equal(snapshots.length, 1, 'changing history range does not reread the current result')
    await refresh().props.onClick(); await flush()
    assert.equal(snapshots.length, 2)
    assert.equal(histories.length, 3)
    t.mock.timers.tick(14_999); await flush()
    assert.equal(snapshots.length, 2)
    t.mock.timers.tick(1); await flush()
    assert.equal(snapshots.length, 3)
    assert.equal(histories.length, 4)
    globalThis.document.hidden = true
    visibility.get('visibilitychange')()
    t.mock.timers.tick(60_000); await flush()
    assert.equal(snapshots.length, 3, 'the hidden browser tab does not refresh')
    globalThis.document.hidden = false
    visibility.get('visibilitychange')()
    t.mock.timers.tick(15_000); await flush()
    assert.equal(snapshots.length, 4, 'refresh resumes on return')
    assert.equal(histories.length, 5)
    await diagnosis()[1].props.onClick()
    assert.equal(diagnoses[0].reference.configId, 'second')
    assert.equal(diagnoses[0].sample, undefined, 'diagnosis remains available before a result')
    button('All metrics').props.onClick()
    assert.equal(navigations, 1)
    assert.equal(disclosure().props['aria-expanded'], false, 'navigation does not expand the list')
    await disclosure().props.onClick(); await flush()
    assert.deepEqual(cards().map(card => card.id), ids)
    assert.deepEqual(histories.slice(5).map(({ id }) => id), ['normal-0', 'normal-1', 'normal-3'])
    await disclosure().props.onClick(); await flush()
    assert.deepEqual(cards().map(card => card.id), ids.slice(0, 2))
    assert.equal(histories.length, 8, 'collapsing the list retains the two previews')
    hideHeading.value = true; await flush()
    assert.equal(count(), undefined, 'personal layout owns its heading and does not show a count')
    assert.equal(details().length, 2)
    hideHeading.value = false
    deviceId.value = 'device-empty'; await flush()
    assert.equal(count(), undefined)
    assert.ok(button('All metrics'))
    assert.equal(walk(root, node => node.type === 'p' && textContent(node) === 'previewEmpty').length, 1)
    const overviewSection = () => walk(root, node => node.type === 'section')[0]
    hideWhenEmpty.value = true; await flush()
    assert.equal(overviewSection(), undefined, 'edge overview has no block for a device without metrics')
    deviceId.value = context.ownerId; await flush()
    assert.deepEqual(cards().map(card => card.id), ids.slice(0, 2), 'edge overview uses the same compact preview')
    assert.ok(button('All metrics'))
    deviceId.value = 'device-empty'; await flush()
    readable = false
    deviceId.value = context.ownerId; await flush()
    assert.equal(overviewSection(), undefined, 'edge overview has no block when results are inaccessible')
    deviceId.value = 'device-empty'; await flush()
    readable = true
    const initialHistoryCount = histories.length
    hideWhenEmpty.value = false
    previewLimit.value = 5
    deviceId.value = context.ownerId; await flush()
    assert.match(overviewSection().props.class, /\bis-standalone\b/)
    const statusRow = walk(root, node => node.props.class?.startsWith?.('metric-device-overview__reading-row'))[0]
    const primaryReading = walk(statusRow, node => node.props.class?.split?.(' ').includes('metric-device-overview__primary-reading'))[0]
    assert.match(statusRow.props.class, /\bhas-result\b/)
    assert.equal(walk(primaryReading, node => node.type === 'button')[0], diagnosis()[0])
    for (const action of diagnosis()) assert.equal(action.props.type, 'link', 'recommended diagnostics use the shared link style')
    const heading = walk(statusRow, node => node.type === 'h4')[0]
    const label = walk(heading, node => node.props.class === 'metric-output-label__text')[0]
    assert.ok(statusRow.children.indexOf(heading) < statusRow.children.indexOf(primaryReading))
    assert.equal(textContent(walk(root, node => node.props.class === 'metric-device-overview__source')[0]), 'first',
      'the configuration name disambiguates identical output names')
    assert.equal(textContent(label), 'Primary status')
    assert.equal(label.props.title, undefined)
    assert.equal(walk(primaryReading, node => node.props.class === 'metric-output-label__text').length, 0)
    assert.equal(walk(primaryReading, node => node.type === 'metric-content')[0].props.wrapReading, true)
    assert.equal(primaryReading.tagName ?? primaryReading.type, 'div')
    assert.equal(primaryReading.props.tabindex, undefined, 'summary text does not use an overflow popup')
    assert.match(textContent(walk(statusRow, node => node.type === 'time')[0]), /updatedAt/)
    const [firstDetail, , auxiliaryOnly] = details()
    const readings = walk(firstDetail, node => node.props.class?.includes?.('in-readings'))[0]
    const chart = walk(firstDetail, node => node.type === 'metric-trend')[0]
    assert.match(textContent(readings), /Auxiliary output.*Recorded output/)
    assert.equal(walk(statusRow, node => node.props.class?.includes?.('in-readings')).length, 0)
    assert.ok(firstDetail.children.indexOf(readings) < firstDetail.children.indexOf(chart), 'business results precede the chart')
    assert.equal(walk(readings, node => node.type === 'time').length, 2, 'each output carries its own update time')
    assert.deepEqual(cards().map(card => card.id), ids.slice(0, 5))
    assert.equal(details().length, 5)
    assert.equal(walk(auxiliaryOnly, node => node.props.class?.includes?.('in-readings')).length, 1)
    assert.equal(walk(auxiliaryOnly, node => node.type === 'metric-trend').length, 0, 'auxiliary-only metrics do not render a chart placeholder')
    assert.deepEqual(trends().map(trend => trend.props.id), ['first', 'second', 'normal-0', 'normal-1'])
    assert.deepEqual(histories.slice(initialHistoryCount).map(({ id }) => id), ['first', 'normal-0', 'normal-1'])
    const rowDisclosures = () => walk(root, node => node.props.class === 'metric-device-overview__item-disclosure')
    assert.equal(rowDisclosures().length, 0, 'recommended layout has no individual expand buttons')
    await disclosure().props.onClick(); await flush()
    assert.equal(rowDisclosures().length, 0)
    assert.deepEqual(cards().map(card => card.id), ids)
    assert.equal(histories.at(-1).id, 'normal-3', 'newly revealed chart is shown without another click')
    assert.equal(histories.length, initialHistoryCount + 4)
    await disclosure().props.onClick(); await flush()
    assert.deepEqual(cards().map(card => card.id), ids.slice(0, 5))
    assert.equal(histories.length, initialHistoryCount + 4, 'list collapse retains the continuously visible charts')
    assert.deepEqual(walk(root, node => node.props.class === 'metric-device-overview__source').map(n => textContent(n)), ids.slice(0, 5))
    deviceId.value = 'one'; await flush()
    assert.deepEqual(cards().map(card => card.id), ['alone'])
    assert.equal(count(), undefined, 'no count for a single group')
    assert.equal(walk(root, node => node.props.class === 'metric-device-overview__source').length, 0)
    assert.equal(visibility.size, 1)
  } finally {
    app.unmount()
    assert.equal(visibility.size, 0)
    globalThis.document = previous
  }
})
