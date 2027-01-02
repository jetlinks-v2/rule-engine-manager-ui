import assert from 'node:assert/strict';
import test from 'node:test';
import i18n from '@jetlinks-web-core/locales';
import {
  createAiClientToolCatalogReport,
  createAiClientToolCatalogSnapshot,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolCatalog';
import {
  AI_CLIENT_TOOL_ROUTING_EXPAND_KEY,
  normalizeAiClientToolRoutingMetadata,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolRouting';
import { createBoundedQueryEvidence } from '../agentCapabilities/alarmAnalysis/alarmAnalysis.shared';
import { createAlarmPrefillTool, type AlarmBasics } from '../views/Alarm/Configuration/Save/Base/alarmPrefill';
import { getAlarmConfigurationGuidance } from '../agentCapabilities/alarmAnalysis/configurationGuidance';
import { createAlarmAnalysisTools } from '../agentCapabilities/alarmAnalysis/tools';
import { targetInputs } from '../views/DashBoard/homeAgentToolInputs';
import { createAlarmDashboardTools } from '../views/DashBoard/homeAgentTools';
import { createAiClientToolRuntime, type AiClientToolConfirmationRequest } from '@jetlinks-web-core/layout/components/AiChat/clientTools';
import { createNewNamePrefillTool } from '@jetlinks-web-core/layout/components/AiChat/newNamePrefill';
import { createRuleInstanceTools, ruleInstanceHomeAgentProvider } from '../views/Instance/homeAgentProvider';
import { createI18n } from 'vue-i18n';
import zh from '../locales/lang/zh.json';
import tw from '../locales/lang/zh-TW.json';
import en from '../locales/lang/en.json';
import ja from '../locales/lang/ja.json';

const catalogize = (tool: Record<string, any>) => {
  const routing = normalizeAiClientToolRoutingMetadata(tool);
  return {
    id: tool.id,
    expands: {
      ...(tool.expands || {}),
      ...(routing ? { [AI_CLIENT_TOOL_ROUTING_EXPAND_KEY]: routing } : {}),
    },
    _meta: tool._meta,
  };
};

const reportFor = (tools: readonly Record<string, any>[]) => createAiClientToolCatalogReport(
  tools.map(catalogize),
  {
    requireRouting: false,
    requireResultBindings: true,
  },
);

const toolById = (tools: readonly Record<string, any>[], id: string) => {
  const tool = tools.find((item) => item.id === id);
  assert.ok(tool, id);
  return tool!;
};

test('alarm guidance is scoped to the currently visible configuration menu and add permission', t => {
  const globals = globalThis as any;
  const code = 'rule-engine/Alarm/Configuration';
  const menu = { code };
  let granted = false;
  globals.__ruleEditorActionsTest = { hasPermission: (key: string) => granted && key === code + ':add' };
  t.after(() => { delete globals.__ruleEditorActionsTest; });
  const context = { menus: [menu], findCurrentMenu: () => menu } as any;
  assert.deepEqual(getAlarmConfigurationGuidance(context), []);
  granted = true;
  assert.deepEqual(getAlarmConfigurationGuidance(context), ['alarmPrefill.guidance']);
  assert.deepEqual(getAlarmConfigurationGuidance({ ...context, menus: [] }), []);
  assert.deepEqual(getAlarmConfigurationGuidance({ ...context, findCurrentMenu: () => undefined }), []);
});

test('new alarm prefill uses an immutable confirmation and never saves or replays a proposal', async t => {
  const blank: AlarmBasics = { name: '', targetType: '', level: '', description: '' };
  const form = { ...blank };
  const edited = new Set<keyof AlarmBasics>();
  const levels = [{ value: 1, label: 'Critical' }];
  let current = true;
  const tool = createAlarmPrefillTool({
    form, levels, targets: [{ value: 'device', label: 'Equipment' }], edited, isCurrent: () => current,
  });
  const runtime = createAiClientToolRuntime([tool], { includeHelpTool: false });
  t.after(() => runtime.dispose());
  const proposal = { name: 'Storage alarm', targetType: 'device', level: 1, description: 'Check current readings' };
  const confirmations: string[] = [];
  const invoke = (id: string, args: object, confirm: () => boolean, signal?: AbortSignal) =>
    runtime.handleClientToolCall({
      id, toolName: tool.id, arguments: args, signal,
      requestConfirmation(request) {
        confirmations.push(request.content);
        assert.equal(request.allowArgumentEdits, false);
        return { approved: confirm(), arguments: { name: 'unapproved' } };
      },
    }) as Promise<any>;

  assert.ok(tool.confirm && typeof tool.confirm === 'object' && tool.confirm.requireExplicitApproval);
  for (const invalid of [{}, { name: ' ' }, { name: 'a'.repeat(65) }, { description: 'x'.repeat(201) },
    { targetType: 'removed' }, { level: '1' }, { level: 2 }, { ...proposal, enabled: true }]) {
    assert.equal((await invoke('invalid', invalid, () => true)).code, 'alarm.prefill.invalid');
  }
  assert.equal(confirmations.length, 0);
  const rejected = await invoke('rejected', proposal, () => false);
  assert.equal(rejected.externalExecutionStarted, false);
  for (const label of ['Storage alarm', 'Equipment', 'Critical', 'Check current readings']) {
    assert.ok(confirmations[0].includes(label));
  }
  assert.deepEqual(form, blank);
  assert.equal((await invoke('revoked', proposal, () => { current = false; return true; })).code,
    'alarm.prefill.unavailable');
  current = true;
  assert.equal((await invoke('replaced', proposal, () => { levels[0].label = 'Low'; return true; })).code,
    'alarm.prefill.invalid');
  const controller = new AbortController();
  await assert.rejects(invoke('expired', proposal, () => { controller.abort(); return true; }, controller.signal),
    { name: 'AbortError' });
  assert.deepEqual(form, blank);

  const accepted = await invoke('accepted', proposal, () => true);
  assert.deepEqual(form, proposal);
  assert.deepEqual(accepted.__clientToolOutputs.output0,
    { status: 'prefilled', fields: ['name', 'targetType', 'level', 'description'], saved: false });
  const count = confirmations.length;
  form.name = 'Manual';
  assert.equal((await invoke('accepted', proposal, () => true)).code, 'alarm.prefill.unavailable');
  assert.equal((await invoke('existing', { name: 'Other' }, () => true)).code, 'alarm.prefill.conflict');
  assert.equal(form.name, 'Manual');
  assert.equal(confirmations.length, count);

  form.name = '';
  assert.equal((await invoke('cleared', { name: 'Other' }, () => { edited.add('name'); return true; })).code,
    'alarm.prefill.conflict');
  assert.equal((await invoke('new-attempt', { name: 'Other' }, () => true)).code, 'alarm.prefill.conflict');
  assert.equal(form.name, '');
});

for (const module of ['jetlinks-space-ui', 'device-manager-ui'] as const) {
  test(module + ' fills only the approved name on the same untouched and authorized form', async t => {
    let name = 'Page default';
    let edited = false;
    let authorized = true;
    let scope: string | undefined = 'project-a/parent-a';
    let parent = 'Selected parent';
    const writes: string[] = [];
    const confirmations: AiClientToolConfirmationRequest[] = [];
    const build = () => createNewNamePrefillTool({
      module, scope: () => scope, scopeLabel: () => parent, isCurrent: () => authorized,
      read: () => name, edited: () => edited, set: value => { writes.push(value); name = value; },
      maxLength: 16, label: () => 'New name', description: () => 'Prefill the name without saving.',
    });
    let tool = build();
    const runtime = createAiClientToolRuntime(() => [tool], { includeHelpTool: false });
    t.after(() => runtime.dispose());
    const invoke = (id: string, args: Record<string, unknown>, approve = () => true) =>
      runtime.handleClientToolCall({
        id, toolName: 'home_agent_prefill_name', arguments: args,
        requestConfirmation(request) {
          confirmations.push(request);
          return { approved: approve(), arguments: { name: 'Not approved' } };
        },
      });

    const proposal = { name: 'New area' };
    await invoke('default', proposal);
    assert.equal(name, 'Page default');
    name = '';
    const invalid = [{}, { name: '   ' }, { name: 'x'.repeat(17) }, { ...proposal, id: 'other' }];
    for (const [index, args] of invalid.entries()) {
      await invoke('invalid-' + index, args);
    }
    scope = undefined;
    await invoke('missing-parent', proposal);
    scope = 'project-a/parent-a';
    parent = 'x'.repeat(1201);
    await invoke('truncated-preview', proposal);
    parent = 'Selected parent';
    assert.equal(confirmations.length, 0);
    await invoke('declined', proposal, () => false);
    await invoke('revoked', proposal, () => { authorized = false; return true; });
    authorized = true;
    await invoke('moved', proposal, () => { scope = 'project-a/parent-b'; return true; });
    scope = 'project-a/parent-a';
    await invoke('changed-project', proposal, () => { scope = 'project-b/parent-a'; return true; });
    scope = 'project-a/parent-a';
    await invoke('renamed', proposal, () => { parent = 'Renamed parent'; return true; });
    await invoke('typed', proposal, () => { name = 'My edit'; return true; });
    assert.equal(name, 'My edit');
    name = '';
    await invoke('cleared', proposal, () => { edited = true; return true; });
    await invoke('still-cleared', proposal);
    assert.deepEqual(confirmations.map(item => item.id),
      ['declined', 'revoked', 'moved', 'changed-project', 'renamed', 'typed', 'cleared']);
    assert.equal(name, '');
    assert.deepEqual(writes, []);

    edited = false;
    await assert.rejects(invoke('old-form', proposal, () => {
      tool = build();
      runtime.refreshClientTools();
      return true;
    }), { name: 'AbortError' });
    assert.deepEqual(writes, []);
    const accepted = await invoke('fresh', proposal);
    const shown = confirmations.at(-1)!;
    assert.equal(shown.allowArgumentEdits, false);
    assert.deepEqual(shown.arguments, proposal);
    assert.ok(shown.content.includes(parent) && shown.content.includes(proposal.name));
    assert.deepEqual(accepted.__clientToolOutputs.output0, { status: 'prefilled', fields: ['name'], saved: false });
    assert.deepEqual(writes, [proposal.name]);
    const count = confirmations.length;
    name = '';
    await invoke('fresh', proposal);
    assert.equal(confirmations.length, count);
    assert.deepEqual(writes, [proposal.name]);
  });
}

test('create draft compiles as a defineClientTool write with state-change producer', () => {
  const tools = createRuleInstanceTools();
  const draft = toolById(tools, 'rule_engine_create_rule_draft');
  assert.equal(draft._meta?.clientToolDefinition?.effect, 'WRITE');
  assert.equal(draft.confirm.localConfirmation, true);
  assert.deepEqual(draft.routing?.produces, ['navigation-receipt']);
  assert.equal(JSON.stringify(draft).includes('nextAction'), false);
  assert.equal(JSON.stringify(draft).includes('replyPolicy'), false);

  const report = reportFor(tools);
  assert.equal(report.tools[0]?.contractStatus, 'typed');
  assert.equal(report.summary.malformedContract, 0);
});

test('draft discovery is read-only, and confirmation, menu access and add permission are independent', async (t) => {
  const globals = globalThis as any;
  let granted = true;
  let cancellation: AbortController | undefined;
  let visible = true;
  let writes = 0;
  let navigations = 0;
  const menu = { code: 'rule-engine/Instance', path: '/rule-engine/Instance' };
  const context = {
    currentRoute: {}, findMenu: () => visible ? menu : undefined,
    navigateToMenu: () => { navigations++; return true; },
  } as any;
  globals.__ruleEditorActionsTest = {
    hasPermission: (code: string) => granted && code === 'rule-engine/Instance:add',
    request: (method: string) => {
      if (method === 'get') {
        if (cancellation) cancellation.abort();
        else granted = false;
        return { result: [{ enabled: true, types: ['rule-input', 'function', 'debug', 'rule-output'] }] };
      }
      writes++;
      return { result: { id: 'created' } };
    },
  };
  t.after(() => { delete globals.__ruleEditorActionsTest; });
  const provider = ruleInstanceHomeAgentProvider;
  assert.equal(provider.getCapabilities!(context).length, 1);
  const tools = provider.getClientTools!(context);
  const runtime = createAiClientToolRuntime(tools, { includeHelpTool: false, getContext: () => context });
  t.after(() => runtime.dispose());
  assert.equal(writes, 0);
  assert.equal(navigations, 0);
  const confirmations: string[] = [];
  const invoke = (templateId: string, approve: () => boolean) => runtime.handleClientToolCall({
    id: 'draft-' + confirmations.length, toolName: 'rule_engine_create_rule_draft', arguments: { templateId },
    signal: cancellation?.signal,
    requestConfirmation: request => {
      confirmations.push(request.content);
      return { approved: approve() };
    },
  }) as Promise<any>;
  const cancelled = await invoke('event-action', () => false);
  assert.equal(cancelled.externalExecutionStarted, false);
  assert.deepEqual(confirmations, ['ruleInstance.homeAgent.tool.create.confirmSetup']);
  const denied = await invoke('blank', () => { granted = false; return true; });
  assert.equal(denied.code, 'rule_engine.create_draft.no_permission');
  assert.equal(confirmations[1], 'ruleInstance.homeAgent.tool.create.confirmContent');
  assert.deepEqual(provider.getCapabilities!(context), []);
  assert.deepEqual(provider.getClientTools!(context), []);
  assert.deepEqual(provider.getWorkflowGuides!(context), []);
  granted = true;
  visible = false;
  assert.deepEqual(provider.getClientTools!(context), []);
  assert.equal((await invoke('blank', () => true)).code, 'rule_engine.create_draft.no_permission');
  visible = true;
  assert.equal(provider.getClientTools!(context).length, 1);
  assert.equal((await invoke('manual-transform', () => true)).code, 'rule_engine.create_draft.no_permission');
  granted = true;
  cancellation = new AbortController();
  await assert.rejects(invoke('manual-transform', () => true), { name: 'AbortError' });
  assert.equal(writes, 0);
  assert.equal(navigations, 0);
});

test('a rejected or throwing navigation cannot turn a confirmed creation into a retryable write', async t => {
  const globals = globalThis as any;
  const draft = toolById(createRuleInstanceTools(), 'rule_engine_create_rule_draft');
  let writes = 0;
  let navigations = 0;
  let response: any = { status: 200, result: { id: 'r-1' } };
  globals.__ruleEditorActionsTest = {
    hasPermission: (code: string) => code === 'rule-engine/Instance:add',
    request: (method: string, url: string) => {
      assert.equal(method, 'post');
      assert.equal(url, '/rule-editor/flows/_create');
      writes++;
      return response;
    },
  };
  t.after(() => { delete globals.__ruleEditorActionsTest; });
  for (const outcome of ['false', 'throw', 'accepted']) {
    const context = {
      findMenu: () => ({ code: 'rule-engine/Instance', path: '/rules' }),
      navigateToMenu: () => {
        navigations++;
        if (outcome === 'throw') throw new Error('route unavailable');
        return outcome === 'accepted';
      },
    };
    const before = writes;
    const result = await draft.execute({ name: 'Test draft' }, context, {});
    assert.equal(writes, before + 1);
    assert.equal(result.success, true);
    const receipt = result.__clientToolOutputs.output0;
    assert.equal(receipt.ruleCreated, true);
    assert.equal(receipt.created.id, 'r-1');
    assert.equal(receipt.navigation.query.editorId, 'r-1');
    assert.equal(receipt.navigation.accepted, outcome === 'accepted');
    assert.equal(receipt.summary, 'ruleInstance.homeAgent.tool.create.' +
      (outcome === 'accepted' ? 'summary' : 'navigationFailed'));
    assert.match(receipt.navigation.link, /r-1/);
    if (outcome !== 'accepted') {
      const setup = await draft.execute({ templateId: 'event-action' }, context, {});
      assert.equal(setup.code, 'rule_engine.template.navigation_failed');
      assert.equal(setup.retryable, false);
      assert.equal(writes, before + 1);
    }
  }
  const attempts = navigations;
  for (const invalid of [
    { status: 200, result: {} },
    { status: 200, result: { id: {} } },
    { status: 403, success: false, result: { id: 'r' } },
  ]) {
    response = invalid;
    const failure = await draft.execute({}, {
      findMenu: () => ({ code: 'rule-engine/Instance' }), navigateToMenu: () => { navigations++; return true; },
    }, {});
    assert.equal(failure.success, false);
    assert.equal(failure.retryable, false);
    assert.equal(navigations, attempts);
  }
});

test('agent templates open optional setup or create the shared flow with its thumbnail', async () => {
  const draft = toolById(createRuleInstanceTools(), 'rule_engine_create_rule_draft');
  const writes: Record<string, any>[] = [], navigation: any[] = [];
  const context = {
    findMenu: () => ({ code: 'rule-engine/Instance', path: '/rule-engine/Instance' }),
    navigateToMenu: (...args: any[]) => { navigation.push(args); return true; },
  };
  const globals = globalThis as any;
  let devices = false;
  const queries: string[] = [];
  globals.__ruleEditorActionsTest = { hasPermission: (code: string) => code === 'rule-engine/Instance:add',
    request: (method: string, url: string, body: Record<string, any>) => {
    if (method === 'get') queries.push(url);
    if (method === 'get' && url === '/command-supports/services') {
      return { success: true, result: devices ? [{ id: 'deviceService:device' }] : [] };
    }
    if (method === 'get' && url === '/rule-editor/nodes') return { result: [{ enabled: true, types: ['rule-input', 'function', 'debug', 'rule-output', 'timer', 'command-support', 'zip-input', 'zip-output'] }] };
    assert.equal(method, 'post');
    assert.equal(url, '/rule-editor/flows/_create');
    writes.push(body);
    return { status: 200, result: { id: 'template-rule' } };
  } };
  try {
    const setup = await draft.execute({ templateId: 'event-action', templateParameters: { productId: 'p1' } }, context, {});
    assert.equal(setup.__clientToolOutputs.output0.ruleCreated, false);
    assert.equal(setup.__clientToolOutputs.output0.userInputRequired, true);
    assert.equal(setup.__clientToolOutputs.output0.navigation.accepted, true);
    assert.equal(setup.__clientToolOutputs.output0.created, undefined);
    assert.equal(writes.length, 0);
    assert.deepEqual(navigation[0][1].params.ruleTemplate.parameters, { productId: 'p1' });
    assert.equal(navigation[0][1].params.ruleTemplate.templateId, 'event-action');
    await draft.execute({ templateId: 'manual-transform' }, context, {});
    assert.equal(writes.length, 1);
    assert.match(writes[0].metadata.thumbnailSvg, /^<svg/);
    assert.equal(JSON.parse(writes[0].modelMeta).flows.length, 4);
    assert.equal(navigation[1][1].query.editorId, 'template-rule');
    assert.ok(navigation[1][1].params.ruleTemplateInitialization.initialization.focusNodeId);
    for (const templateId of ['scheduled-query', 'scheduled-query-all']) {
      await draft.execute({ templateId }, context, {});
      const flow = JSON.parse(writes.at(-1)!.modelMeta).flows;
      assert.equal(flow[0].type, 'timer');
      assert.equal(flow.filter((node: any) => node.type === 'command-support').length, templateId === 'scheduled-query' ? 1 : 2);
      assert.match(writes.at(-1)!.metadata.thumbnailSvg, /^<svg/);
      assert.equal(navigation.at(-1)[1].query.editorId, 'template-rule');
      assert.equal(navigation.at(-1)[1].params.ruleTemplate, undefined);
    }
    assert.equal(writes.length, 3);
    assert.ok(!queries.includes('/command-supports/services'));
    await draft.execute({ templateId: 'device-query' }, context, {});
    assert.equal(writes.length, 3);
    devices = true;
    await draft.execute({ templateId: 'device-query' }, context, {});
    assert.equal(writes.length, 4);
    queries.length = 0;
    await draft.execute({ templateId: 'blank' }, context, {});
    assert.deepEqual(queries, []);
    assert.deepEqual(JSON.parse(writes.at(-1)!.modelMeta).flows, []);
  } finally { delete globals.__ruleEditorActionsTest; }
});

test('alarm analysis trend/rank/overview stay typed with temporal and aligned consumers', () => {
  const tools = createAlarmAnalysisTools();
  const report = reportFor(tools);
  const byId = Object.fromEntries(report.tools.map((item) => [item.toolId, item]));

  ['alarm_get_overview', 'alarm_query_trend', 'alarm_query_rank'].forEach((id) => {
    assert.equal(byId[id]?.contractStatus, 'typed', id);
  });
  assert.equal(report.summary.malformedContract, 0);

  const trend = toolById(tools, 'alarm_query_trend');
  assert.ok(trend.routing?.analyticalCapability);
  assert.ok(trend.routing?.analyticalCapability?.argumentBindings?.some((item: any) => item.semantic === 'temporal'));

  const rank = toolById(tools, 'alarm_query_rank');
  assert.equal(rank.routing?.analyticalCapability?.completeness?.boundedBy?.limitArgument, 'limit');
  assert.ok(rank._meta?.resultBindings?.[0]?.fields?.some((field: any) => (
    field.name === 'id' && (field.role === 'dimension' || field.semanticRole === 'dimension')
  )));

  const detail = toolById(tools, 'alarm_get_record_detail');
  const recordIdConsumer = (detail.routing?.consumerPorts || []).find((item: any) => (
    item.name === 'alarm-record-id'
  ));
  assert.equal(recordIdConsumer?.required, true);
  assert.ok(detail.inputs?.some((item: any) => item.id === 'alarmRecordId' && item.required === true));
});

test('global home agent messages keep the owning domain in every built-in locale', () => {
  // The catalog fixture returns the translation key, including dynamically assembled tool keys.
  const catalogs: Record<string, string>[] = [zh, en, ja];
  for (const [domain, tools] of Object.entries({
    alarmDashboard: createAlarmDashboardTools(),
    ruleInstance: createRuleInstanceTools(),
  })) {
    for (const tool of tools) {
      for (const key of [tool.description, tool.displayName, tool.progressText]) {
        assert.ok(key?.startsWith(`${domain}.homeAgent.`), `${tool.id} leaked a shared key ${key}`);
        assert.ok(catalogs.every(messages => messages[key]?.trim()), `${tool.id} missing translation for ${key}`);
      }
    }
  }
});

test('alarm dashboard keeps independent IDs and compiles typed analytical producers', () => {
  const tools = createAlarmDashboardTools();
  const ids = tools.map((item) => item.id);
  assert.deepEqual(ids, [
    'alarm_dashboard_get_overview',
    'alarm_dashboard_get_target_types',
    'alarm_dashboard_get_config_stats',
    'alarm_dashboard_query_records',
    'alarm_dashboard_query_trend',
    'alarm_dashboard_query_rank',
  ]);

  const { wireDefinitions } = createAiClientToolCatalogSnapshot(tools);
  const report = reportFor(tools);
  assert.equal(report.summary.malformedContract, 0);
  ids.forEach((id) => {
    assert.equal(report.tools.find((item) => item.toolId === id)?.contractStatus, 'typed', id);
    const { expands } = toolById(wireDefinitions, id);
    assert.equal(expands?.['x-temporal-scope-argument'], id === 'alarm_dashboard_query_records' ? 'targetType' : undefined, id);
  });
  assert.deepEqual(toolById(wireDefinitions, 'alarm_dashboard_get_overview').expands?.['x-model-compatibility'],
    { legacyArguments: ['recordsLimit', 'format'], replacementTool: 'alarm_dashboard_query_trend' });
  assert.deepEqual(toolById(wireDefinitions, 'alarm_dashboard_query_trend').expands?.['x-model-compatibility'],
    { legacyArguments: ['format'] });

  for (const tool of tools.filter(item => item.id.startsWith('alarm_dashboard_query_'))) {
    const fields = tool.inputs?.map(input => input.id) || [];
    for (const key of ['timeRange', 'startTime', 'endTime']) {
      assert.equal(fields.filter(field => field === key).length, 1, tool.id);
    }
    assert.ok(!fields.includes('from') && !fields.includes('to'), tool.id);
    const schema = toolById(wireDefinitions, tool.id).expands?._schema;
    const current = schema?.oneOf?.find((branch: any) => branch.properties?.timeRange?.enum?.includes('current'));
    assert.equal(!!current, tool.id === 'alarm_dashboard_query_records', tool.id);
    if (current) {
      assert.equal(current.properties.state.const, 'warning');
      assert.equal(tool.routing?.temporalArgumentBinding?.rangeArgument, 'timeRange');
    }
  }
  const rank = toolById(tools, 'alarm_dashboard_query_rank');
  const exclusions = 'alarmDashboard.homeAgent.tool.records.exclusions';
  assert.deepEqual(toolById(tools, 'alarm_dashboard_query_records').routing?.notFor, [exclusions]);
  for (const id of ['alarm_dashboard_get_overview', 'alarm_dashboard_query_trend']) {
    const tool = toolById(tools, id);
    assert.deepEqual(tool.routing?.notFor, ['alarmDashboard.homeAgent.tool.records.description']);
    assert.equal(tool.routing?.analyticalCapability?.semanticKey, 'alarm.history');
    assert.deepEqual(tool.routing?.analyticalCapability?.measures,
      [{ name: 'alarm_count', aggregations: ['sum'], units: ['count'] }]);
  }
  for (const messages of [zh, en, ja]) {
    assert.ok(messages[exclusions]?.trim());
  }
  assert.equal(rank.routing?.analyticalCapability?.completeness?.boundedBy?.limitArgument, 'limit');
  assert.ok(rank._meta?.resultBindings?.[0]?.fields?.some((field: any) => (
    field.name === 'targetId' && (field.role === 'dimension' || field.semanticRole === 'dimension')
  )));
});

test('dashboard target types describe known mappings without closing the catalog or imposing a default', t => {
  const catalogs: Record<string, Record<string, string>> = { zh, en, ja, 'zh-TW': tw };
  const real = createI18n({ legacy: false, locale: 'zh', messages: catalogs, missingWarn: false, fallbackWarn: false });
  t.mock.method(i18n.global, 't', real.global.t);
  for (const [locale, messages] of Object.entries(catalogs)) {
    real.global.locale.value = locale;
    const target = targetInputs().find(input => input.id === 'targetType')!;
    assert.equal(target.required, false);
    assert.equal(target.valueType, 'string');
    assert.ok(target.description.includes(messages['VisionAlarmDataCapability.source.iot']));
    assert.ok(target.description.includes(messages['VisionAlarmDataCapability.source.vision']));
    assert.ok(target.description.includes(`${messages['AlarmGeneralAgent.values.source.iot']}=device`));
    assert.ok(target.description.includes(`${messages['AlarmGeneralAgent.values.source.vision']}=aiTaskMediaTarget`));
  }
});

const trendWindow = {
  timeRange: 'custom',
  startTime: new Date(2026, 3, 12, 9, 30).toISOString(),
  endTime: new Date(2026, 3, 12, 11).toISOString(),
};

test('dashboard time comes from the source bucket, independent of transport order and index', async () => {
  const tools = createAlarmDashboardTools();
  const globals = globalThis as any;
  let time = '2026-04-12 10:00:00';
  const calls: string[] = [];
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string, body: any) => {
    calls.push(url);
    if (url === '/dashboard/_multi' && body[0].group === 'alarmTrend') {
      assert.equal(body.length, 1);
      assert.equal(body[0].measurement, 'trend');
      assert.equal(body[0].params.limit, 24);
      return { success: true, result: [time, '2026-04-12 09:00:00', '2026-04-12 11:00:00'].map((timeString, index) =>
        ({ group: 'alarmTrend', data: { timeString, timestamp: index, value: 5 + index } })) };
    }
    throw new Error('Unexpected overview dependency ' + url);
  } };
  try {
    for (const id of ['alarm_dashboard_query_trend', 'alarm_dashboard_get_overview']) {
      calls.length = 0;
      const legacy = id === 'alarm_dashboard_get_overview';
      const result = await toolById(tools, id).execute({ ...trendWindow, ...(legacy ? { recordsLimit: 2 } : {}) }, {}, {});
      assert.deepEqual(calls, ['/dashboard/_multi']);
      assert.deepEqual(result.outputBindings.map((item: any) => item.name),
        [legacy ? 'alarm-dashboard-overview' : 'alarm-dashboard-trend']);
      assert.equal(result.success, true);
      const [rows] = Object.values(result.__clientToolOutputs) as any[][];
      assert.deepEqual(rows.map(row => row.timestamp), [9, 10, 11].map(hour => new Date(2026, 3, 12, hour).valueOf()));
      assert.deepEqual(rows.map(row => row.value), [6, 5, 7]);
      assert.equal(result.evidence.claims[0].value, 18);
      assert.equal(result.evidence.claims[0].binding, result.outputBindings[0].name);
    }
    for (const value of ['invalid', '2026-04-11 10:00:00', '2026-04-12 08:30:00', '2026-04-12 11:00:01']) {
      time = value;
      for (const id of ['alarm_dashboard_query_trend', 'alarm_dashboard_get_overview']) {
        const invalid = await toolById(tools, id).execute(trendWindow, {}, {});
        assert.equal(invalid.success, false);
        assert.equal(invalid.evidence?.claims?.length ?? 0, 0);
        assert.equal(invalid.__clientToolOutputs, undefined);
      }
    }
  } finally {
    delete globals.__ruleEditorActionsTest;
  }
});

test('short trend labels never replace the source coordinates or merge zero buckets', async t => {
  const tools = createAlarmDashboardTools();
  const globals = globalThis as any;
  const requests: Record<string, unknown>[] = [];
  globals.__ruleEditorActionsTest = { request: async (_method: string, _url: string, body: any) => {
    requests.push(body[0].params);
    return { success: true, result: [0, 3].map((value, timestamp) => ({
      group: 'alarmTrend', data: { timeString: `2026-04-12 09:30:${timestamp ? '00' : '10'}`, timestamp, value },
    })) };
  } };
  t.after(() => { delete globals.__ruleEditorActionsTest; });
  const start = Date.parse(trendWindow.startTime);
  const range = { ...trendWindow, endTime: new Date(start + 19_999).toISOString() };
  for (const id of ['alarm_dashboard_get_overview', 'alarm_dashboard_query_trend']) {
    for (const [format, labels] of [
      ['HH:mm:ss', ['09:30:00', '09:30:10']],
      ['yyyy-MM-dd', ['2026-04-12', '2026-04-12']],
      ['yyyy-MM-dd HH:mm', ['2026-04-12 09:30', '2026-04-12 09:30']],
    ] as const) {
      const result = await toolById(tools, id).execute({ ...range, time: '10s', format, targetType: 'device' }, {}, {});
      assert.deepEqual(requests.splice(0), [{
        time: '10s', format: 'yyyy-MM-dd HH:mm:ss', targetType: 'device', limit: 24,
        from: '2026-04-12 09:30:00.000', to: '2026-04-12 09:30:19.999',
      }]);
      assert.equal(result.success, true);
      assert.deepEqual(result.__clientToolOutputs.output0, [
        { timestamp: start, time: labels[0], value: 3 },
        { timestamp: start + 10_000, time: labels[1], value: 0 },
      ]);
      assert.equal(result.evidence.claims[0].value, 3);
    }
  }
});

test('only complete, distinct trigger buckets with a safe sum can establish a total', async t => {
  const tools = createAlarmDashboardTools();
  const globals = globalThis as any;
  let buckets: [string, number | null][];
  globals.__ruleEditorActionsTest = { request: async (_method: string, _url: string, body: any) => ({
    success: true,
    result: buckets.slice(0, body[0].params.limit).map(([time, value]) => ({
      group: 'alarmTrend', data: { timeString: `2026-04-12 ${time}:00`, value },
    })),
  }) };
  t.after(() => { delete globals.__ruleEditorActionsTest; });
  for (const id of ['alarm_dashboard_get_overview', 'alarm_dashboard_query_trend']) {
    const tool = toolById(tools, id);
    const read = (data: typeof buckets, limit = 3) => {
      buckets = data;
      return tool.execute({ ...trendWindow, limit }, {}, {});
    };
    for (const limit of [1, 2, 3]) {
      const result = await read([['10:00', 3], ['11:00', 3]], limit);
      assert.equal(result.success, true);
      assert.equal(result.evidence.requestSatisfied, true);
      assert.equal(result.evidence.exhaustive, limit > 2);
      assert.equal(result.evidence.displayTruncated, false);
      assert.equal(result.__clientToolOutputs.output0.length, Math.min(limit, 2));
      assert.equal(result.evidence.claims?.[0]?.value, limit > 2 ? 6 : undefined);
    }
    assert.equal((await read([['10:00', 0]])).evidence.claims[0].value, 0);
    assert.equal((await read([])).evidence.claims, undefined);
    assert.equal((await read([['10:00', 1], ['10:00', 2]])).evidence.claims, undefined);
    assert.equal((await read([['10:00', Number.MAX_SAFE_INTEGER], ['11:00', 1]])).evidence.claims, undefined);
    assert.equal((await read([['10:00', null]])).success, false);
  }
});

test('dashboard measurements keep both millisecond bounds of the requested local interval', async t => {
  const tools = createAlarmDashboardTools();
  const globals = globalThis as any;
  const requests: unknown[] = [];
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string, body: any) => {
    assert.equal(url, '/dashboard/_multi');
    for (const { measurement, params } of body) requests.push([measurement, params.from, params.to]);
    return { success: true, result: [] };
  } };
  t.after(() => { delete globals.__ruleEditorActionsTest; });

  const range = {
    timeRange: 'custom',
    startTime: new Date(2026, 8, 24, 0, 0, 0, 123).toISOString(),
    endTime: new Date(2026, 8, 24, 23, 59, 59, 999).toISOString(),
  };
  for (const id of ['alarm_dashboard_get_overview', 'alarm_dashboard_query_trend', 'alarm_dashboard_query_rank']) {
    const result = await toolById(tools, id).execute(range, {}, {});
    assert.equal(result.success, true, id);
    if (id !== 'alarm_dashboard_query_rank') {
      assert.deepEqual(result.evidence.requestedRange, {
        start: Date.parse(range.startTime), end: Date.parse(range.endTime),
      });
    }
  }
  assert.deepEqual(requests, ['trend', 'trend', 'rank'].map(measurement =>
    [measurement, '2026-09-24 00:00:00.123', '2026-09-24 23:59:59.999']));
});

test('dashboard aggregates keep measure identity and resolve display labels at execution', async t => {
  const tools = createAlarmDashboardTools();
  const globals = globalThis as any;
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string, body: any) => {
    assert.equal(url, '/dashboard/_multi');
    const { group, measurement } = body[0];
    const data = measurement === 'trend'
      ? { timeString: '2026-04-12 09:00:00', value: 3 }
      : { value: { targetId: 'D', targetName: 'Meter', count: 3 } };
    return { success: true, result: [{ group, data }] };
  } };
  t.after(() => { delete globals.__ruleEditorActionsTest; });
  const catalogs: Record<string, Record<string, string>> = { zh, en, ja, 'zh-TW': tw };
  const real = createI18n({ legacy: false, locale: 'zh', messages: catalogs, fallbackWarn: false });
  t.mock.method(i18n.global, 't', real.global.t);
  for (const id of ['alarm_dashboard_get_overview', 'alarm_dashboard_query_trend']) {
    for (const [locale, language] of [['zh-CN', 'zh'], ['zh-TW', 'zh-TW'], ['en-US', 'en'], ['ja-JP', 'ja']]) {
      const result = await toolById(tools, id).execute(trendWindow, {}, { executionContext: { locale } });
      assert.equal(result.success, true);
      const messages = catalogs[language];
      assert.equal(result.outputBindings[0].label, messages['alarmDashboard.homeAgent.tool.trend.requestedTarget']
        .replace('{target}', messages['alarmDashboard.homeAgent.tool.records.anyTarget']));
      const { fields } = result.outputBindings[0];
      const measure = fields.find((field: any) => field.role === 'measure');
      assert.equal(measure.measure, 'alarm_count');
      assert.equal(measure.unit, 'count');
      assert.equal(measure.aggregation, 'sum');
      assert.equal(measure.label, catalogs[language]['alarmDashboard.homeAgent.fields.alarmCount']);
      assert.deepEqual(result.evidence.claims, [{
        id: 'triggerTotal', binding: result.outputBindings[0].name, label: measure.label, value: 3, format: 'integer',
        measure: measure.measure, statistic: 'sum', unit: measure.unit, visibility: 'user',
      }]);
      assert.equal(measure.unitLabel, catalogs[language]['alarmDashboard.homeAgent.fields.triggerUnit']);
      assert.notEqual(measure.unitLabel, catalogs[language]['alarmDashboard.unit']);
      assert.ok(measure.unitLabel?.trim());
      assert.ok(fields.every((field: any) => !('key' in field) && !('unitKey' in field)
        && (field.role === 'measure' || !field.unitLabel)));
    }
  }
  // A partial rank has a declared measure but no proof of the requested ordering or population.
  const rank = toolById(tools, 'alarm_dashboard_query_rank');
  const [declared] = rank._meta.resultBindings;
  const count = declared.fields.find((field: any) => field.role === 'measure');
  assert.equal(count.measure, 'alarm_count');
  assert.equal(count.unit, 'count');
  assert.equal(count.unitLabel, 'alarmDashboard.homeAgent.fields.triggerUnit');
  for (const limit of [undefined, 5]) {
    const result = await rank.execute({ timeRange: '24h', limit }, {}, { executionContext: { locale: 'en-US' } });
    assert.equal(result.success, true);
    assert.equal(result.requestSatisfied, false);
    assert.equal(result.outputBindings[0].fields, undefined);
    assert.equal(result.outputBindings[0].ordering, undefined);
    assert.equal(result.outputBindings[0].totalCount, undefined);
    assert.equal(result.evidence.supportsAbsenceClaim, false);
  }
});

test('dashboard series bind only the supported equality filters and report sent values', async t => {
  const tools = createAlarmDashboardTools();
  const real = createI18n({ legacy: false, locale: 'zh', messages: { zh }, fallbackWarn: false });
  t.mock.method(i18n.global, 't', real.global.t);
  const globals = globalThis as any;
  const requests: Record<string, unknown>[] = [];
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string, body: any) => {
    assert.equal(url, '/dashboard/_multi');
    assert.equal(body[0].measurement, 'trend');
    requests.push(body[0].params);
    return { success: true, result: [] };
  } };
  t.after(() => { delete globals.__ruleEditorActionsTest; });

  for (const id of ['alarm_dashboard_get_overview', 'alarm_dashboard_query_trend']) {
    const tool = toolById(tools, id);
    const capability = tool.routing.analyticalCapability;
    assert.deepEqual(capability.filters, ['target_id', 'alarm_config_id']);
    assert.deepEqual(capability.grains, []);
    assert.deepEqual(capability.argumentBindings.filter((binding: any) => binding.semantic === 'filter'), [
      { semantic: 'filter', axis: 'target_id', operator: 'eq', valueArgument: 'targetId', valueCardinality: 'exactly-one', encoding: 'scalar' },
      { semantic: 'filter', axis: 'alarm_config_id', operator: 'eq', valueArgument: 'alarmConfigId', valueCardinality: 'exactly-one', encoding: 'scalar' },
    ]);
    const filters = { targetId: 'D1', alarmConfigId: 'A1' };
    const params = { ...filters, targetType: 'device', time: '2h', format: 'yyyy-MM-dd HH:mm', limit: 5 };
    const result = await tool.execute({ timeRange: '24h', ...params }, {}, {});
    assert.equal(result.success, true);
    assert.deepEqual(result.summary.filters, filters);
    assert.equal(result.summary.requestedTargetType, 'device');
    assert.equal(result.outputBindings[0].label, '告警触发次数（按分组起点） · 请求范围（物联设备告警）');
    assert.deepEqual(result.__clientToolOutputs.output0, []);
    const [{ from, to, ...sent }] = requests.splice(0);
    assert.ok(from && to);
    assert.deepEqual(sent, params);

    const unfiltered = await tool.execute({ timeRange: '24h' }, {}, {});
    assert.equal(unfiltered.success, true);
    assert.equal(unfiltered.summary?.filters, undefined);
    assert.equal(unfiltered.summary?.requestedTargetType, undefined);
    assert.equal(unfiltered.outputBindings[0].label, '告警触发次数（按分组起点） · 请求范围（不限对象类型）');
    const [request] = requests.splice(0);
    assert.equal(request.format, 'yyyy-MM-dd HH:mm:ss');
    assert.ok(!('targetType' in request) && !('targetId' in request) && !('alarmConfigId' in request));

    const vision = await tool.execute({ timeRange: '24h', targetType: 'aiTaskMediaTarget' }, {}, {});
    assert.equal(vision.summary.requestedTargetType, requests.shift()?.targetType);
    assert.equal(vision.summary.filters, undefined);
    assert.equal(vision.outputBindings[0].label, '告警触发次数（按分组起点） · 请求范围（视联智能告警）');
    assert.deepEqual(vision.__clientToolOutputs.output0, unfiltered.__clientToolOutputs.output0);
  }
});

test('alarm configuration counts expose three localized root measures and keep independent values', async t => {
  const globals = globalThis as any;
  const counts: Record<string, number> = { total: 7, enabled: 2, disabled: 3 };
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string, body: any) => {
    assert.equal(url, '/alarm/config/_count');
    return { success: true, result: counts[body.terms?.[0]?.value ?? 'total'] };
  } };
  t.after(() => { delete globals.__ruleEditorActionsTest; });
  const catalogs: Record<string, Record<string, string>> = { zh, en, ja, 'zh-TW': tw };
  const config = toolById(createAlarmDashboardTools(), 'alarm_dashboard_get_config_stats');
  const [declaration] = config._meta.resultBindings;
  assert.equal(declaration.recordPath, '$');
  const labels = Object.keys(counts).map(name => `alarmDashboard.homeAgent.fields.configStats.${name}`);
  assert.deepEqual(declaration.fields.map((field: any) => field.label), labels);
  const real = createI18n({ legacy: false, locale: 'zh', messages: catalogs, fallbackWarn: false });
  t.mock.method(i18n.global, 't', real.global.t);
  for (const [locale, language] of [['zh-Hant', 'zh'], ['zh-TW', 'zh-TW'], ['en-US', 'en'], ['ja-JP', 'ja']]) {
    const result = await config.execute({}, {}, { executionContext: { locale } });
    assert.equal(result.success, true);
    assert.deepEqual(result.__clientToolOutputs.output0, { ok: true, ...counts });
    const [binding] = result.outputBindings;
    assert.equal(binding.name, 'alarm-dashboard-config-stats');
    const title = catalogs[language]['alarmDashboard.homeAgent.tool.configStats.label'];
    assert.ok(title?.trim());
    assert.equal(binding.label, title);
    assert.equal(binding.recordPath, '$');
    assert.deepEqual(binding.fields.map(({ name, type, role, unit, label }: any) => [name, type, role, unit, label]),
      Object.keys(counts).map((name, index) => {
        const label = catalogs[language][labels[index]];
        assert.ok(label?.trim(), `Missing ${language} translation for ${name}`);
        return [name, 'integer', 'measure', 'count', label];
      }));
  }
});

test('configuration counts, bounded rankings and period records use separate sources', async t => {
  const tools = createAlarmDashboardTools();
  const globals = globalThis as any;
  const calls: string[] = [];
  let enabled: unknown = '0';
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string, body: any) => {
    calls.push(url);
    if (url === '/alarm/config/_count') {
      const state = body.terms?.[0]?.value;
      assert.deepEqual(body, state ? { terms: [{ column: 'state', value: state }] } : {});
      return { success: true, result: state === 'enabled' ? enabled : 7 };
    }
    assert.equal(url, '/dashboard/_multi');
    assert.equal(body.length, 1);
    assert.equal(body[0].measurement, 'rank');
    assert.equal(body[0].params.group, 'targetId');
    assert.equal(body[0].params.order, 'asc');
    assert.equal(body[0].params.limit, 1);
    return { success: true, result: [{ group: 'alarmRank', data: {
      value: { targetId: 'd1', targetName: 'Meter', count: 2 },
    } }] };
  } };
  t.after(() => { delete globals.__ruleEditorActionsTest; });
  const config = toolById(tools, 'alarm_dashboard_get_config_stats');
  assert.deepEqual((await config.execute({}, {}, {})).__clientToolOutputs.output0,
    { ok: true, total: 7, enabled: 0, disabled: 7 });
  assert.deepEqual(calls, Array(3).fill('/alarm/config/_count'));
  for (const invalid of [null, false, '', 'invalid', -1, 0.5]) {
    enabled = invalid;
    assert.equal((await config.execute({}, {}, {})).success, false);
  }
  calls.length = 0;
  const records = toolById(tools, 'alarm_dashboard_query_records');
  assert.equal((await records.execute({ state: 'warning' }, {}, {})).success, false);
  assert.equal(calls.length, 0);
  const rank = toolById(tools, 'alarm_dashboard_query_rank');
  assert.deepEqual(rank.expands['x-model-compatibility'], { legacyArguments: ['group'] });
  for (const filter of [{ group: 'level' }, { groupBy: 'alarmConfigId' }]) {
    const rejected = await rank.execute({ timeRange: '24h', ...filter }, {}, {});
    assert.equal(rejected.success, false);
    assert.equal(rejected.__clientToolOutputs, undefined);
  }
  assert.equal(calls.length, 0);
  const result = await rank.execute({ timeRange: '24h', limit: 1, order: 'asc', group: 'targetId' }, {}, {});
  assert.deepEqual(calls, ['/dashboard/_multi']);
  assert.deepEqual(result.__clientToolOutputs.output0, [{ targetId: 'd1', targetName: 'Meter', count: 2 }]);
  assert.equal(result.evidence.supportsAbsenceClaim, false);
  assert.equal(result.evidence.cardinality?.totalCount, undefined);
});

test('alarm record columns keep source values and separate display fields from lookup IDs', async t => {
  const records = toolById(createAlarmDashboardTools(), 'alarm_dashboard_query_records');
  assert.equal(records.routing.evidencePolicy, 'required');
  assert.deepEqual(records.routing.validationHints, ['structured-output-exists']);
  const globals = globalThis as any;
  const first = {
    id: 'a', alarmName: 'High temperature', targetId: 'D', targetName: 'Sensor', targetType: 'device',
    alarmTime: 1793462400000, lastAlarmTime: 1793466000000, level: 1, state: { value: 'warning', text: 'Pending' },
  };
  const second = { id: 'b', alarmName: 'Low pressure', state: 'warning', level: 2 };
  const vision = { ...first, id: 'v', targetType: 'aiTaskMediaTarget' };
  const data = [first, second, { id: 'c', targetType: 'private-target' }, vision];
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string) => {
    if (url === '/alarm/config/default/level') return { success: true, result: { levels: [{ level: 1, title: 'Critical' }] } };
    assert.equal(url, '/alarm/record/_query');
    return { success: true, result: { total: data.length, data } };
  } };
  try {
    const result = await records.execute({ timeRange: '24h', state: 'warning' }, {}, { executionContext: { locale: 'en' } });
    assert.equal(result.success, true);
    assert.deepEqual(result.summary.filters, { state: 'warning' });
    assert.deepEqual(result.__clientToolOutputs.output0, ['a', 'b', 'c', 'v']);
    const [row, legacy, sparse] = result.__clientToolOutputs.output1;
    assert.deepEqual(row, { ...first, stateText: 'Pending', levelName: 'Critical', sourceText: 'AlarmGeneralAgent.values.source.iot' });
    assert.equal(legacy.state, second.state);
    assert.equal(legacy.stateText, second.state);
    assert.equal(legacy.levelName, undefined);
    assert.equal(sparse.stateText, undefined);
    assert.equal(sparse.alarmTime, undefined);
    const lookup = result.outputBindings.find((binding: any) => binding.name === 'alarm-dashboard-record-id');
    const rows = result.outputBindings.find((binding: any) => binding.name === 'alarm-dashboard-records');
    assert.equal(lookup.fields, undefined);
    assert.equal(rows.recordPath, '$');
    assert.equal(rows.recordCount, data.length);
    assert.deepEqual(rows.fields.map(({ name, type, role, encoding }: any) => [name, type, role, encoding]), [
      ['alarmName', 'string', 'label', undefined],
      ['lastAlarmTime', 'timestamp', 'temporal_dimension', 'epoch-millis'],
      ['alarmTime', 'timestamp', 'temporal_dimension', 'epoch-millis'],
      ['stateText', 'string', 'state', undefined],
      ['level', 'integer', 'dimension', undefined],
      ['levelName', 'string', 'label', undefined],
      ['targetName', 'string', 'label', undefined],
      ['sourceText', 'string', 'dimension', undefined],
    ]);
    const catalogs: Record<string, string>[] = [zh, en, ja];
    for (const { label } of rows.fields) {
      assert.ok(catalogs.every(messages => messages[label]?.trim()), `Missing alarm field translation for ${label}`);
    }
    const messages = { zh, en, ja, 'zh-TW': tw };
    const real = createI18n({ legacy: false, locale: 'zh', messages, fallbackWarn: false });
    t.mock.method(i18n.global, 't', real.global.t);
    for (const [locale, labels] of Object.entries(messages)) {
      const page = await records.execute({ timeRange: 'today' }, {}, { executionContext: { locale } });
      const items = page.__clientToolOutputs.output1;
      const unknown = labels['alarmDashboard.homeAgent.tool.records.unconfirmedSource'];
      assert.deepEqual(items.map((item: any) => item.sourceText), [
        labels['AlarmGeneralAgent.values.source.iot'], unknown, unknown, labels['AlarmGeneralAgent.values.source.vision'],
      ]);
      assert.equal(items[3].targetName, first.targetName);
      assert.equal(items[3].targetType, vision.targetType);
      assert.equal(page.summary.filters.targetType, undefined);
    }
  } finally {
    delete globals.__ruleEditorActionsTest;
  }
});

test('current alarms keep earlier active records without widening a dated query or its target', async t => {
  const records = toolById(createAlarmDashboardTools(), 'alarm_dashboard_query_records');
  const real = createI18n({ legacy: false, locale: 'zh', messages: { zh }, fallbackWarn: false });
  t.mock.method(i18n.global, 't', real.global.t);
  const globals = globalThis as any;
  const start = new Date(2026, 6, 5).getTime();
  const now = start + 3600000;
  const rows = [start - 1000, start + 1000].map((alarmTime, i) => ({ id: String(i), alarmTime, state: 'warning', targetType: 'device' }));
  const requests: any[] = [];
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string, body: any) => {
    if (url !== '/alarm/record/_query') return { success: true, result: {} };
    requests.push(body);
    const window = body.terms.find((term: any) => term.termType === 'btw')?.value;
    const data = rows.filter(row => !window || (row.alarmTime >= window[0] && row.alarmTime <= window[1]));
    return { success: true, result: { total: data.length, data } };
  } };
  const read = (args: Record<string, unknown>) => records.execute({ targetType: 'device', ...args }, {}, {
    environment: { turnStartedAt: now, timeZone: 'Asia/Tokyo' }, executionContext: { locale: 'zh' },
  });
  const filters = { terms: [
    { column: 'state', value: 'warning', termType: 'eq' },
    { column: 'targetType', value: 'device', termType: 'eq' },
  ] };
  try {
    let clock = Date.parse('2026-07-04T17:30:00.000Z');
    t.mock.method(Date, 'now', () => clock);
    const dated = await read({ timeRange: 'today', state: 'warning' });
    assert.deepEqual(requests[0].terms, [filters, { column: 'alarmTime', termType: 'btw', value: [start, now] }]);
    assert.equal(dated.evidence.cardinality.totalCount, 1);
    clock += 60000;
    const current = await read({ timeRange: 'current' });
    assert.match(dated.summary.queriedAt, /02:30:00\.000 GMT\+09:00/);
    assert.match(current.summary.queriedAt, /02:31:00\.000 GMT\+09:00/);
    assert.deepEqual(requests[1].terms, [filters]);
    assert.equal(current.evidence.cardinality.totalCount, 2);
    assert.equal(current.evidence.requestedRange, undefined);
    assert.equal(current.summary.timeColumn, undefined);
    assert.equal(current.summary.filters.state, 'warning');
    assert.equal(current.summary.label, zh['alarmDashboard.homeAgent.tool.records.label']);
    const binding = current.outputBindings.find((item: any) => item.name === 'alarm-dashboard-records');
    assert.equal(binding.label, '告警记录（不含处理状态） · 物联设备告警 · 不限触发时间 · 告警中');
    assert.equal((await read({ timeRange: 'current', state: 'warning' })).success, true);
    for (const conflict of [{ state: 'normal' }, { state: 'all' }, { startTime: start }, { endTime: now }, { timeColumn: 'lastAlarmTime' }]) {
      assert.equal((await read({ timeRange: 'current', ...conflict })).success, false);
    }
    assert.equal((await read({ state: 'warning' })).success, false);
    assert.equal(requests.length, 3);
  } finally {
    delete globals.__ruleEditorActionsTest;
  }
});

test('a bounded alarm record page retains target, time field, and independent returned and matching counts', async t => {
  const records = toolById(createAlarmDashboardTools(), 'alarm_dashboard_query_records');
  const real = createI18n({ legacy: false, locale: 'zh', messages: { zh, en, ja, 'zh-TW': tw }, fallbackWarn: false });
  t.mock.method(i18n.global, 't', real.global.t);
  const globals = globalThis as any;
  let page: any = { total: 12, data: [{ id: 'a', targetId: 'D' }] };
  let request: any;
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string, body: any) => {
    if (url === '/alarm/record/_query') request = body;
    return { success: true, result: url === '/alarm/record/_query' ? page : {} };
  } };
  const read = (state?: string, limit = 1) => records.execute({ targetId: 'D', limit, timeRange: '24h', state }, {}, { executionContext: { locale: 'zh' } });
  const recordSet = (result: any) => result.outputBindings.find((binding: any) => binding.name === 'alarm-dashboard-records');
  const defaultScope = '告警记录（不含处理状态） · 不限对象类型 · 指定对象（未显示名称） · 本轮开始';
  try {
    const result = await read();
    assert.equal(result.success, true);
    assert.equal(result.summary.filters.targetId, 'D');
    assert.notEqual(result.evidence.supportsAbsenceClaim, true);
    assert.equal(result.summary.timeColumn, 'alarmTime');
    assert.equal(recordSet(result).label, defaultScope + ' · 全部状态');
    assert.equal(recordSet(result).fields.find((field: any) => field.name === 'stateText').label,
      '告警状态');
    assert.deepEqual(result.summary.filters, { targetId: 'D' });
    assert.equal(result.evidence.requestedRange.end - result.evidence.requestedRange.start, 86400000);
    assert.equal(result.evidence.cardinality.totalCount, 12);
    assert.equal(result.evidence.cardinality.returnedCount, 1);
    assert.equal(result.evidence.exhaustive, false);
    assert.equal(result.evidence.requestSatisfied, true);
    assert.equal(result.evidence.facts.hasMore, true);
    assert.equal(recordSet(result).totalCount, 12);
    assert.notEqual(result.outputBindings[0].totalCount, 12);
    const short = await records.execute({ timeRange: '24h', limit: 5 }, {}, {});
    assert.equal(short.evidence.requestSatisfied, false);
    const preview = [{ id: 'a', targetId: 'D' }];
    for (const { data, limit, satisfied } of [
      { data: preview, limit: 1, satisfied: true },
      { data: preview, limit: 5, satisfied: false },
      { data: [], limit: 1, satisfied: false },
    ]) {
      page = { data };
      const unknown = await read(undefined, limit);
      const binding = recordSet(unknown);
      assert.equal(request.pageSize, limit);
      assert.equal(unknown.status, 'partial');
      assert.equal(unknown.evidence.requestSatisfied, satisfied);
      assert.equal(unknown.evidence.exhaustive, false);
      assert.equal(unknown.evidence.supportsAbsenceClaim, false);
      assert.deepEqual(unknown.evidence.cardinality, { kind: 'preview', displayedCount: data.length });
      assert.equal(unknown.evidence.totalCount, undefined);
      assert.equal(unknown.evidence.facts?.hasMore, undefined);
      assert.equal(binding.recordCount, data.length);
      assert.equal(binding.complete, satisfied);
      assert.equal(binding.exhaustive, false);
      assert.equal(binding.totalCount, undefined);
    }
    page = { total: 0, data: [] };
    const empty = await read();
    assert.equal(empty.evidence.cardinality.totalCount, 0);
    assert.equal(empty.evidence.resultStatus, 'empty');
    assert.equal(empty.evidence.supportsAbsenceClaim, true);
    const rows = recordSet(empty);
    assert.equal(rows.label, recordSet(result).label);
    const normal = await read('normal');
    assert.equal(normal.summary.filters.state, 'normal');
    assert.equal(recordSet(normal).label, defaultScope + ' · 无告警');
    request = undefined;
    assert.equal((await read('other')).success, false);
    assert.equal((await records.execute({ timeRange: 'today', timeColumn: 'createdAt' }, {}, {})).success, false);
    assert.equal(request, undefined);
    for (const [targetType, source] of [['device', '物联设备告警'], ['aiTaskMediaTarget', '视联智能告警']]) {
      const scoped = await records.execute({ targetType, state: 'all', timeRange: 'today' }, {}, {});
      const { start, end } = scoped.evidence.requestedRange;
      assert.deepEqual(request.terms, [
        { terms: [{ column: 'targetType', value: targetType, termType: 'eq' }] },
        { column: 'alarmTime', termType: 'btw', value: [start, end] },
      ]);
      assert.deepEqual(request.sorts, [{ name: 'lastAlarmTime', order: 'desc' }]);
      assert.equal(recordSet(scoped).label, `告警记录（不含处理状态） · ${source} · 本轮开始 · 全部状态`);
    }
    const custom = await records.execute({ targetType: 'private-target', timeRange: '24h', state: 'warning', timeColumn: 'lastAlarmTime' }, {}, {});
    assert.deepEqual(request.terms[0].terms[0], { column: 'state', value: 'warning', termType: 'eq' });
    assert.deepEqual(request.terms[0].terms[1], { column: 'targetType', value: 'private-target', termType: 'eq' });
    assert.equal(request.terms[1].column, 'lastAlarmTime');
    assert.equal(custom.summary.timeColumn, 'lastAlarmTime');
    assert.equal(recordSet(custom).label, '告警记录（不含处理状态） · 指定对象类型 · 最近触发 · 告警中');
    assert.equal(rows.recordPath, '$');
    assert.equal(rows.recordCount, 0);
    assert.equal(empty.evidence.facts.hasMore, false);
    assert.deepEqual(empty.outputBindings.map((binding: any) => binding.name), ['alarm-dashboard-records']);
    assert.equal(empty.complete, true);
    page = { total: 0 };
    assert.equal((await read()).success, false);
  } finally {
    delete globals.__ruleEditorActionsTest;
  }
});

test('alarm record scope names only the same authorized target or a complete identifier supplied by the user', async t => {
  const records = toolById(createAlarmDashboardTools(), 'alarm_dashboard_query_records');
  const real = createI18n({ legacy: false, locale: 'zh', messages: { zh, en, ja, 'zh-TW': tw }, fallbackWarn: false });
  t.mock.method(i18n.global, 't', real.global.t);
  const globals = globalThis as any;
  const args = { targetId: 'sensor-8', targetType: 'device', alarmConfigId: 'private-rule', timeRange: 'today',
    state: 'warning', timeColumn: 'lastAlarmTime' };
  const row = { targetId: args.targetId, targetType: args.targetType, targetName: '库房温度计' };
  let data: any[] = [];
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string) => ({
    success: true, result: url === '/alarm/record/_query' ? { total: data.length, data } : {},
  }) };
  const read = async (userMessage = '', locale = 'zh') => {
    const result = await records.execute(args, {}, { executionContext: { userMessage, locale } });
    assert.equal(result.success, true);
    assert.equal(result.summary.filters.targetId, args.targetId);
    const binding = result.outputBindings.find((item: any) => item.name === 'alarm-dashboard-records');
    assert.equal(binding.totalCount, data.length);
    assert.ok(!binding.label.includes(args.alarmConfigId));
    return binding.label;
  };
  try {
    const scoped = (target: string) =>
      `告警记录（不含处理状态） · 物联设备告警 · ${target} · 已指定告警配置 · 最近触发 · 告警中`;
    const unverified = scoped('指定对象（未显示名称）');
    assert.equal(await read('看看 sensor-80 和 other-sensor-8'), unverified);
    assert.equal(await read('看看 sensor-8 的告警'), scoped('sensor-8'));
    for (const [locale, catalog] of [['en', en], ['zh-TW', tw], ['ja', ja]] as const) {
      const label = await read('', locale);
      assert.ok(label.includes(catalog['alarmDashboard.homeAgent.tool.records.specificTarget']));
      assert.ok(label.includes(catalog['alarmDashboard.homeAgent.tool.records.specificConfig']));
      assert.ok(label.endsWith(catalog['TabComponent.index.165152-15']));
    }
    data = [row, row];
    assert.equal(await read(), scoped(row.targetName));
    for (const change of [{ targetId: 'other' }, { targetType: 'other' }, { targetName: '其他设备' }]) {
      data = [row, { ...row, ...change }];
      assert.equal(await read(), unverified);
    }
    data = [{ ...row, targetName: row.targetId }];
    assert.equal(await read(), unverified);
    data = [{ ...row, targetName: '库房'.repeat(80) }];
    assert.equal(await read(), unverified);
  } finally {
    delete globals.__ruleEditorActionsTest;
  }
});

test('bounded rank evidence never publishes an unproven population total', () => {
  const evidence = createBoundedQueryEvidence(20, 20);
  assert.equal(evidence.truncated, true);
  assert.equal(evidence.exhaustive, false);
  assert.equal(evidence.supportsAbsenceClaim, false);
  assert.equal(evidence.facts.evidenceWindow.returnedCount, 20);
  assert.equal(evidence.facts.evidenceWindow.requestedLimit, 20);
  assert.equal(evidence.facts.evidenceWindow.exhaustive, false);
  assert.equal(evidence.facts.evidenceWindow.populationCountSupported, false);
  assert.equal(evidence.cardinality.kind, 'preview');
  assert.equal('totalCount' in evidence.cardinality, false);
  assert.equal(JSON.stringify(evidence).includes('"total"'), false);
  assert.equal(JSON.stringify(evidence).includes('totalCount'), false);

  const empty = createBoundedQueryEvidence(0, 10);
  assert.equal(empty.supportsAbsenceClaim, false);
  assert.equal(empty.facts.evidenceWindow.returnedCount, 0);
});
