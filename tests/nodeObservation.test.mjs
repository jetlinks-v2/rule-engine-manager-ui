import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { build } from 'esbuild'
import { Subject, finalize } from 'rxjs'

const root = new URL('../', import.meta.url)
const staticRoot = new URL(process.env.RULE_EDITOR_STATIC_ROOT || '../../../modules/rule-engine-manager/src/main/resources/static/rule-editor/', root)
async function bundle(entry, plugin) {
  const file = new URL(`.node-observation-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`, root)
  const result = await build({ entryPoints: [new URL(entry, root).pathname], bundle: true, write: false,
    format: 'esm', platform: 'node', external: ['rxjs'], plugins: [plugin] })
  await writeFile(file, result.outputFiles[0].text)
  try { return await import(file.href) } finally { await rm(file) }
}

test('editor subscription isolates origin, frame, connection and rule and releases pause/visibility/disposal', async () => {
  const listeners = new Map(), documentListeners = new Map(), disposal = [], watchers = [], posts = [], reads = []
  globalThis.window = { location: { href: 'http://localhost:9200/' }, addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: name => listeners.delete(name) }
  globalThis.document = { visibilityState: 'visible', addEventListener: (name, fn) => documentListeners.set(name, fn),
    removeEventListener: name => documentListeners.delete(name) }
  globalThis.nodeObservationFixture = { disposal, watchers, observe: (rule, ids) => {
    const subject = new Subject(), call = { rule, ids, subject, cancelled: false }
    reads.push(call)
    return subject.pipe(finalize(() => { call.cancelled = true }))
  } }
  const { useRuleNodeObservation } = await bundle('views/Instance/RuleEditor/useRuleNodeObservation.ts', {
    name: 'transport-boundaries', setup(b) {
      b.onResolve({ filter: /^(vue|vue-i18n)$|\/api\/nodeObservation$|hooks\/useValueUnit$/ }, args => ({ path: args.path, namespace: 'mock' }))
      b.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({ contents: args.path === 'vue'
        ? 'export const watch=(a,b)=>globalThis.nodeObservationFixture.watchers.push(b); export const onScopeDispose=f=>globalThis.nodeObservationFixture.disposal.push(f); export const onActivated=()=>{}; export const onDeactivated=()=>{}'
        : args.path === 'vue-i18n' ? 'export const useI18n=()=>({locale:{value:"zh-CN"}})'
          : args.path.endsWith('useValueUnit') ? 'export const useValueUnits=()=>({load:async()=>{},format:unit=>unit})'
          : 'export const observeRuleNodes=(...args)=>globalThis.nodeObservationFixture.observe(...args)' }))
    },
  })
  try {
    const frameWindow = { postMessage: (data, target) => posts.push({ data, target }) }
    const options = { ruleId: { value: 'rule' }, open: { value: true },
      iframe: { value: { src: 'http://localhost:9200/api/rule-editor/index.html', contentWindow: frameWindow } } }
    const hook = useRuleNodeObservation(options)
    hook.connect()
    const connection = () => posts.at(-1).data.connectionId
    const first = connection()
    const emit = (payload = {}, changes = {}) => listeners.get('message')({ origin: 'http://localhost:9200', source: frameWindow,
      data: { channel: 'jetlinks-rule-node-observation', type: 'scope', ruleId: 'rule', connectionId: first,
        payload: { nodeIds: ['one'], ...payload }, ...changes } })
    emit({}, { connectionId: 'old' }); emit({}, { ruleId: 'other' })
    listeners.get('message')({ origin: 'http://evil.test', source: frameWindow, data: { channel: 'jetlinks-rule-node-observation', type: 'ready', ruleId: 'rule' } })
    assert.equal(reads.length, 0)
    emit({ nodeIds: [] })
    assert.equal(posts.at(-1).data.payload, 'stopped')
    assert.equal(reads.length, 0)
    emit(); emit()
    assert.equal(reads.length, 1)
    assert.deepEqual(reads[0].ids, ['one'])
    reads[0].subject.next({ nodes: [], ruleIds: ['rule'], observationStatus: 'ready', timestamp: 123 })
    assert.equal(posts.at(-1).data.type, 'frame')
    emit({ paused: true })
    assert.equal(reads[0].cancelled, true)
    assert.equal(posts.at(-1).data.payload, 'inactive')
    emit()
    assert.equal(reads.length, 2)
    document.visibilityState = 'hidden'; documentListeners.get('visibilitychange')()
    assert.equal(reads[1].cancelled, true)
    document.visibilityState = 'visible'; documentListeners.get('visibilitychange')()
    const current = connection()
    assert.notEqual(current, first)
    emit()
    assert.equal(reads.length, 2)
    emit({}, { connectionId: current })
    assert.equal(reads.length, 3)
    reads[2].subject.error(new Error('disconnected'))
    assert.equal(posts.at(-1).data.payload, 'unavailable')
    emit({}, { connectionId: current })
    assert.equal(reads.length, 4)
    options.open.value = false; watchers[0]()
    assert.equal(reads[3].cancelled, true)
    disposal.forEach(fn => fn())
    assert.equal(listeners.size, 0)
    assert.equal(documentListeners.size, 0)
  } finally { delete globalThis.window; delete globalThis.document; delete globalThis.nodeObservationFixture }
})

test('node API uses one bounded scope through the platform socket and preserves counter strings', async () => {
  const calls = []
  globalThis.nodeObservationApi = (...args) => { calls.push(args); const subject = new Subject(); queueMicrotask(() => subject.next({ payload: { count: '9007199254740993' } })); return subject }
  const { observeRuleNodes } = await bundle('api/nodeObservation.ts', { name: 'platform-socket', setup(b) {
    b.onResolve({ filter: /^@jetlinks-web\/core$/ }, args => ({ path: args.path, namespace: 'mock' }))
    b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export const wsClient={getWebSocket:(...args)=>globalThis.nodeObservationApi(...args)}' }))
  } })
  try {
    const value = await new Promise(resolve => { const sub = observeRuleNodes('rule', ['one', 'two'], 'en').subscribe(frame => { sub.unsubscribe(); resolve(frame) }) })
    assert.deepEqual(calls[0].slice(1), ['/rule-instance/runtime/nodes/observe', { ruleIds: ['rule'], nodeIds: ['one', 'two'], interval: 2000, locale: 'en' }])
    assert.equal(value.count, '9007199254740993')
  } finally { delete globalThis.nodeObservationApi }
})

class Element {
  constructor(tag) { this.tagName = tag; this.children = []; this.dataset = {}; this.scrollTop = 0; this._text = '' }
  set textContent(value) { this._text = String(value); this.children = [] }
  get textContent() { return this._text + this.children.map(child => child.textContent).join('') }
  append(...nodes) { nodes.forEach(node => { node.parent = this; this.children.push(node) }) }
  replaceChildren(...nodes) { this._text = ''; this.children = []; this.append(...nodes) }
  setAttribute(name, value) { this[name] = value }
  removeAttribute(name) { delete this[name] }
  get nextSibling() { return this.parent?.children[this.parent.children.indexOf(this) + 1] }
  querySelector() { return null }
}

test('monitoring opens on demand without clearing other sidebar preferences', async () => {
  const source = await readFile(new URL('node-observation.js', staticRoot), 'utf8')
  for (const saved of ['runtime-observation', 'debug', null]) {
    let restored = saved
    const parent = { postMessage() {} }
    vm.runInNewContext(source, {
      window: { parent, location: { href: 'http://localhost/api/rule-editor/index.html?_parentOrigin=http%3A%2F%2Flocalhost', hash: '#flow/rule' }, addEventListener() {} },
      RED: { settings: { getLocal: () => restored, removeLocal: key => { assert.equal(key, 'last-sidebar-tab'); restored = null } }, events: { on() {} }, hooks: {add() {}} },
      document: {addEventListener() {}},
      URL, $: fn => fn(),
    })
    assert.equal(restored, saved === 'runtime-observation' ? null : saved)
  }
})

test('native adapter renders exact zero/counts, restores native status, rejects stale frames and leaves the flow clean', async () => {
  const handlers = {}, events = {}, hooks = {}, posts = [], sidebars = [], filtered = [], raf = [], shown = [], documentEvents = {}, selectedNodes = []
  const original = { text: 'original' }, node = { id: 'one', z: 'rule', name: '<sensor>', status: original }
  const canvas = [node, {id:'note',z:'rule',name:'Annotation'}, {id:'other',z:'another',name:'Other workspace'}]
  const statusElement = new Element('g')
  const statusLabel = new Element('text')
  statusElement.querySelector=selector=>selector==='.red-ui-flow-node-status-label'?statusLabel:null
  statusElement.classList = {toggle:(name,enabled)=>{statusElement.className=enabled?name:''}}
  const nodeElement = {querySelector:selector=>selector==='.red-ui-flow-node-status-group'?statusElement:null}
  let sidebarReady = false
  const document = { activeElement: undefined, createElement: tag => new Element(tag),
    createElementNS: (namespace,tag)=>{assert.equal(namespace,'http://www.w3.org/2000/svg');return new Element(tag)},
    getElementById: id => id === node.id ? nodeElement : id === 'red-ui-sidebar' || (id === 'red-ui-sidebar-content' && sidebarReady) ? new Element('div') : null,
    addEventListener: (name,handler,capture)=>{assert.equal(capture,true);documentEvents[name]=handler} }
  const parent = { postMessage: data => posts.push(data) }
  const window = { parent, location: { href: 'http://localhost/api/rule-editor/index.html?_parentOrigin=http%3A%2F%2Flocalhost', hash: '#flow/rule' },
    addEventListener: (name, fn) => { handlers[name] = fn } }
  let dirtyWrites = 0, debugShown = false
  const RED = { settings: { getLocal: () => null },
    nodes: { node: id => canvas.find(node=>node.id===id), eachNode: fn => canvas.forEach(fn), dirty: (...args) => { if (args.length) dirtyWrites++; return false },
      fontAwesome:{getIconUnicode:name=>({'fa-play':'▶','fa-sign-out':'↗','fa-tasks':'≡','fa-hourglass':'⌛','fa-bar-chart':'▥','fa-pause':'Ⅱ','fa-refresh':'↻'}[name])} },
    utils: {separateIconPath:path=>({module:path.split('/')[0],file:path.split('/')[1]})},
    hooks: {add:(name,handler)=>{hooks[name]=handler}},
    workspaces: { active: () => 'rule' }, view: { selection: () => ({ nodes: [] }), redrawStatus: n => {statusLabel.textContent=n.status?.text||''},
      select: selection=>{selectedNodes.push(Array.from(selection.nodes,node=>node.id));events['view:selection-changed'](selection)} },
    events: { on: (name, fn) => { events[name] = fn } }, sidebar: { addTab: tab => sidebars.push(tab), show: id => { shown.push(id); debugShown = id === 'debug' } },
    debug: { filterNodes: ids => filtered.push(ids) } }
  vm.runInNewContext(await readFile(new URL('node-observation.js', staticRoot), 'utf8'),
    { window, document, RED, URL, Map, Set, CSS: { escape: value => value }, requestAnimationFrame: fn => { raf.push(fn); return raf.length },
      cancelAnimationFrame: () => {}, $: fn => fn() })
  const labels = Object.fromEntries(['title', 'nodeMetrics', 'loading', 'unavailable', 'inactive', 'running', 'partial', 'partialRunning', 'paused', 'unknown', 'stopped',
    'selectNode', 'emptyCanvas', 'observedOnly', 'refresh', 'resumeRefresh', 'pauseRefresh', 'showStatus', 'onlyDeployed', 'empty', 'viewLogs',
    'replicas', 'sampledAt', 'worker', 'task'].map(key => [key, key]))
  const send = (type, payload, connectionId = 'new') => handlers.message({ origin: 'http://localhost', source: parent,
    data: { channel: 'jetlinks-rule-node-observation', type, payload, connectionId, ruleId: 'rule' } })
  send('connect', { labels, locale: 'en' })
  assert.equal(sidebars.length, 0)
  sidebarReady = true
  events['workspace:change']()
  assert.equal(sidebars.length, 1)
  events['view:selection-changed']({ nodes: [] })
  assert.deepEqual(shown, [])
  events['workspace:change']()
  assert.equal(sidebars.length, 1)
  const snapshot = (values, primary = []) => ({ values: Object.fromEntries(Object.entries(values).map(([id,value])=>[id,{available:true,value}])),
    metadata: { properties: Object.keys(values).map(id=>({id,name:id,valueType:{type:'double'},expands:{presentation:{primary:primary.includes(id)}}})) } })
  const common = snapshot({executionRate:0, outputRate:0, buffered:'0', executionCount:'9007199254740993', errorCount:'5'}, ['executionRate','outputRate','buffered'])
  common.metadata.properties.filter(p=>['executionRate','outputRate'].includes(p.id)).forEach(p=>{p.valueType.unit='/s'})
  common.metadata.properties.slice(0,3).forEach((p,i)=>{p.expands.icon=['font-awesome/fa-play','font-awesome/fa-sign-out','font-awesome/fa-tasks'][i]})
  const custom = snapshot({lag:250, hidden:42,maximum:0,samples:0,maximumAt:0,epochAt:0,peak:42,ready:false}, ['lag'])
  custom.metadata.properties[0].valueType.unit='milliseconds'
  custom.metadata.properties[0].expands.icon='font-awesome/fa-hourglass'
  custom.metadata.properties.find(p=>p.id==='hidden').expands.icon='font-awesome/fa-unknown'
  custom.metadata.properties.find(p=>p.id==='hidden').valueType.unit='dimensionless'
  custom.metadata.properties.find(p=>p.id==='samples').valueType.unit={id:'dimensionless',symbol:''}
  custom.metadata.properties.find(p=>p.id==='maximum').expands.metric={sampleCountProperty:'samples'}
  custom.metadata.properties.find(p=>p.id==='maximumAt').expands.metric={semantic:'timestamp',valueProperty:'maximum'}
  custom.metadata.properties.find(p=>p.id==='epochAt').expands.metric={semantic:'timestamp'}
  custom.metadata.properties.find(p=>p.id==='epochAt').valueType.unit='milliseconds'
  custom.metadata.properties.find(p=>p.id==='peak').expands.metric={availableProperty:'ready'}
  const runtime = { timestamp: 1234, ruleIds: ['rule'], observationStatus: 'ready', metricMetadata:common.metadata, unitSymbols:{milliseconds:'ms',dimensionless:''},
    nodes: [{ ruleId: 'rule', nodeId: 'one', runtimeState: 'running',
    metrics:{...common,metadata:undefined}, replicas:[{workerId:'host',metrics:{...common,metadata:undefined},observations:{values:{},observations:{queue:custom}}}], runningReplicas:1, totalReplicas:1 }] }
  send('frame', runtime)
  assert.equal(node.status.fill, 'green')
  assert.match(node.status.text, /^executionRate 0\/s/)
  assert.match(node.status.text, /buffered 0/)
  assert.match(node.status.text, /lag 250 ms/)
  const compactText = () => statusLabel.children.map(part=>part.children.filter(child=>child.tagName!=='title').map(child=>child.textContent).join('')).join('|')
  assert.match(compactText(), /▶0\/s\|↗0\/s\|≡0\|⌛250 ms/)
  assert.doesNotMatch(compactText(), /executionRate|outputRate|buffered|lag/)
  const concise = {...common,metadata:{...common.metadata,properties:common.metadata.properties.map(p=>p.id==='buffered'?{...p,expands:{...p.expands,presentation:{primary:true,hideWhenZero:true}}}:p)},
    values:{...common.values,executionRate:{available:true,value:5.888}}}
  send('frame', {...runtime,metricMetadata:concise.metadata,nodes:[{...runtime.nodes[0],metrics:concise}]})
  assert.match(compactText(), /▶5\.9\/s/)
  assert.doesNotMatch(compactText(), /≡/)
  assert.match(sidebars[0].content.textContent, /buffered0/)
  send('frame', {...runtime,metricMetadata:concise.metadata,nodes:[{...runtime.nodes[0],metrics:{...concise,values:{...concise.values,buffered:{available:true,value:'2'}}}}]})
  assert.match(compactText(), /≡2/)
  send('frame', {...runtime,metricMetadata:concise.metadata,nodes:[{...runtime.nodes[0],metrics:{...concise,values:{...concise.values,buffered:{available:false,value:null}}}}]})
  assert.match(compactText(), /≡—/)
  send('frame', runtime)
  assert.equal(statusLabel.children[0].children.find(child=>child.tagName==='title').textContent, 'executionRate 0/s')
  RED.view.redrawStatus(node)
  hooks['viewRedrawNode.nodeObservation']({node})
  assert.match(compactText(), /▶0\/s/)
  assert.doesNotMatch(node.status.text, /hidden/)
  assert.match(sidebars[0].content.textContent, /hidden42/)
  assert.doesNotMatch(sidebars[0].content.textContent, /dimensionless/)
  const section = sidebars[0].content.children.at(-2).children[0]
  assert.equal(section.children.find(child=>child.tagName==='dl').children[1].className, 'node-observation-primary')
  const customList = section.children.filter(child=>child.tagName==='dl')[1]
  assert.equal(customList.children.find(child=>child.tagName==='dt' && child.textContent.endsWith('epochAt')).nextSibling.textContent, new Date(0).toLocaleString('en'))
  assert.ok(customList.children.find(child=>child.tagName==='dt' && child.textContent.endsWith('hidden')).textContent.startsWith('▥'), 'unknown icon uses the native generic metric icon')
  assert.match(sidebars[0].content.textContent, /maximum—/)
  assert.match(sidebars[0].content.textContent, /maximumAt—/)
  assert.match(sidebars[0].content.textContent, /peak—/)
  assert.match(sidebars[0].content.textContent, /1970/)
  assert.doesNotMatch(sidebars[0].content.textContent, /selectNode|Annotation|Other workspace/)
  assert.equal(sidebars[0].content.children.at(-1).disabled, true, 'logs still require an explicit node selection')
  send('frame', {...runtime,nodes:[...runtime.nodes,{...runtime.nodes[0],nodeId:'other'}]})
  assert.doesNotMatch(sidebars[0].content.textContent, /Other workspace/)
  events['view:selection-changed']({nodes:[canvas[1]]})
  assert.match(sidebars[0].content.textContent, /Annotationempty/)
  assert.doesNotMatch(sidebars[0].content.textContent, /<sensor>/)
  events['view:selection-changed']({nodes:[]})
  assert.match(sidebars[0].content.textContent, /<sensor>/)
  send('frame', {...runtime,nodes:[]})
  assert.match(sidebars[0].content.textContent, /emptyCanvas/)
  assert.doesNotMatch(sidebars[0].content.textContent, /<sensor>/)
  send('frame', runtime)
  events['view:selection-changed']({nodes:[node]})
  assert.equal(sidebars[0].content.children.at(-1).disabled, false)
  const invalidSamples = {...custom,values:{...custom.values,samples:{available:true,value:true}}}
  send('frame', {...runtime,nodes:[{...runtime.nodes[0],replicas:[{workerId:'host',metrics:common,observations:{values:{},observations:{queue:invalidSamples}}}]}]})
  assert.match(sidebars[0].content.textContent, /maximum—/)
  const other = {...custom,values:{...custom.values,lag:{available:true,value:37}}}
  send('frame', {...runtime,nodes:[{...runtime.nodes[0],replicas:[runtime.nodes[0].replicas[0],{workerId:'other',metrics:common,observations:{values:{},observations:{queue:other}}}],runningReplicas:2,totalReplicas:2}]})
  assert.match(node.status.text, /replicas 1: lag 250 ms/)
  assert.match(node.status.text, /replicas 2: lag 37 ms/)
  assert.doesNotMatch(node.status.text, /lag 287/)
  send('frame', {...runtime,nodes:[{...runtime.nodes[0],runtimeState:'partial'}]})
  assert.match(node.status.text, /^partialRunning/)
  const missing = {...common,values:{...common.values,buffered:{available:false,value:99}}}
  send('frame', { ...runtime, nodes: [{ ...runtime.nodes[0], metrics:missing }] })
  assert.match(node.status.text, /buffered —/)
  assert.match(sidebars[0].content.textContent, /9007199254740993/)
  assert.match(sidebars[0].content.textContent, /<sensor>/)
  assert.deepEqual(shown, [])
  assert.equal(statusElement.role, 'button')
  assert.equal(statusElement.tabindex, '0')
  assert.match(statusElement['aria-label'], /title.*<sensor>/)
  const interact = (type, overrides={}) => {
    const event = {type,button:0,target:{closest:()=>statusElement.className==='node-observation-status'?statusElement:null},
      stopped:false,prevented:false,stopPropagation(){this.stopped=true},preventDefault(){this.prevented=true},...overrides}
    documentEvents[type](event)
    return event
  }
  for (const type of ['mousedown','mouseup','dblclick']) assert.equal(interact(type).stopped, true)
  assert.equal(selectedNodes.length, 0, 'pressing the status does not start a node action')
  assert.equal(interact('click').prevented, true)
  assert.equal(interact('keydown',{key:'Enter'}).prevented, true)
  assert.equal(interact('keydown',{key:' '}).prevented, true)
  assert.deepEqual(selectedNodes, [['one'],['one'],['one']])
  assert.deepEqual(shown, ['runtime-observation','runtime-observation','runtime-observation'])
  assert.equal(interact('keydown',{key:'ArrowRight'}).stopped, false)
  assert.equal(interact('click',{button:2}).stopped, false)
  assert.equal(interact('click',{target:{closest:()=>null}}).stopped, false)
  shown.length = 0
  send('state', 'unavailable', 'old')
  assert.equal(node.status.fill, 'green')
  send('frame', { ...runtime, observationStatus: 'partial' })
  assert.equal(node.status.fill, 'yellow')
  assert.match(sidebars[0].content.textContent, /observedOnly/)
  send('state', 'unavailable')
  assert.equal(node.status, original)
  assert.equal(statusLabel.textContent, 'original')
  assert.equal(statusElement.role, undefined)
  assert.equal(statusElement.tabindex, undefined)
  assert.equal(statusElement.dataset.observationNode, undefined)
  assert.equal(interact('click').stopped, false, 'native status remains unchanged after monitoring releases it')
  assert.doesNotMatch(sidebars[0].content.textContent, /9007199254740993/)
  sidebars[0].content.children.at(-1).onclick()
  assert.equal(debugShown, true)
  assert.equal(filtered[0][0], 'one')
  sidebars[0].content.children[0].children[0].onclick()
  assert.equal(posts.at(-1).payload.paused, true)
  sidebars[0].content.children[0].children[0].onclick()
  handlers.pagehide()
  assert.equal(posts.at(-1).payload.paused, true)
  send('connect', { labels, locale: 'en' }, 'restored')
  assert.equal(posts.at(-1).payload.paused, false)
  assert.equal(dirtyWrites, 0)
})
