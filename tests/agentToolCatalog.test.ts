import assert from 'node:assert/strict';
import test from 'node:test';
import i18n from '@jetlinks-web-core/locales';
import {
  createAiClientToolCatalogReport,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolCatalog';
import {
  AI_CLIENT_TOOL_ROUTING_EXPAND_KEY,
  normalizeAiClientToolRoutingMetadata,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolRouting';
import { createBoundedQueryEvidence } from '../agentCapabilities/alarmAnalysis/alarmAnalysis.shared';
import { createAlarmAnalysisTools } from '../agentCapabilities/alarmAnalysis/tools';
import { createAlarmDashboardTools } from '../views/DashBoard/homeAgentTools';
import { createAiClientToolRuntime } from '@jetlinks-web-core/layout/components/AiChat/clientTools';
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

  const report = reportFor(tools);
  assert.equal(report.summary.malformedContract, 0);
  ids.forEach((id) => {
    assert.equal(report.tools.find((item) => item.toolId === id)?.contractStatus, 'typed', id);
  });

  for (const tool of tools.filter(item => item.id.startsWith('alarm_dashboard_query_'))) {
    const fields = tool.inputs?.map(input => input.id) || [];
    for (const key of ['timeRange', 'startTime', 'endTime']) {
      assert.equal(fields.filter(field => field === key).length, 1, tool.id);
    }
    assert.ok(!fields.includes('from') && !fields.includes('to'), tool.id);
  }
  const rank = toolById(tools, 'alarm_dashboard_query_rank');
  const exclusions = 'alarmDashboard.homeAgent.tool.records.exclusions';
  assert.deepEqual(toolById(tools, 'alarm_dashboard_query_records').routing?.notFor, [exclusions]);
  for (const messages of [zh, en, ja]) {
    assert.ok(messages[exclusions]?.trim());
  }
  assert.equal(rank.routing?.analyticalCapability?.completeness?.boundedBy?.limitArgument, 'limit');
  assert.ok(rank._meta?.resultBindings?.[0]?.fields?.some((field: any) => (
    field.name === 'targetId' && (field.role === 'dimension' || field.semanticRole === 'dimension')
  )));
});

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
      const result = await toolById(tools, id).execute({ timeRange: '24h', ...(legacy ? { recordsLimit: 2 } : {}) }, {}, {});
      assert.deepEqual(calls, ['/dashboard/_multi']);
      assert.deepEqual(result.outputBindings.map((item: any) => item.name),
        [legacy ? 'alarm-dashboard-overview' : 'alarm-dashboard-trend']);
      assert.equal(result.success, true);
      const [rows] = Object.values(result.__clientToolOutputs) as any[][];
      assert.deepEqual(rows.map(row => row.timestamp), [9, 10, 11].map(hour => new Date(2026, 3, 12, hour).valueOf()));
      assert.deepEqual(rows.map(row => row.value), [6, 5, 7]);
    }
    time = 'invalid';
    const invalid = await toolById(tools, 'alarm_dashboard_query_trend').execute({ timeRange: '24h' }, {}, {});
    assert.equal(invalid.success, false);
  } finally {
    delete globals.__ruleEditorActionsTest;
  }
});

test('hitting a series limit fulfils the bounded read without claiming the whole time range', async t => {
  const tools = createAlarmDashboardTools();
  const globals = globalThis as any;
  globals.__ruleEditorActionsTest = { request: async (_method: string, _url: string, body: any) => ({
    success: true,
    result: ['10:00', '11:00'].slice(0, body[0].params.limit).map(time => ({
      group: 'alarmTrend', data: { timeString: `2026-04-12 ${time}:00`, value: 3 },
    })),
  }) };
  t.after(() => { delete globals.__ruleEditorActionsTest; });
  for (const id of ['alarm_dashboard_get_overview', 'alarm_dashboard_query_trend']) {
    const tool = toolById(tools, id);
    for (const limit of [1, 2, 3]) {
      const result = await tool.execute({ timeRange: '24h', limit }, {}, {});
      assert.equal(result.success, true);
      assert.equal(result.evidence.requestSatisfied, true);
      assert.equal(result.evidence.exhaustive, limit > 2);
      assert.equal(result.evidence.displayTruncated, false);
      assert.equal(result.__clientToolOutputs.output0.length, Math.min(limit, 2));
    }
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
      const result = await toolById(tools, id).execute({ timeRange: '24h' }, {}, { executionContext: { locale } });
      assert.equal(result.success, true);
      const { fields } = result.outputBindings[0];
      const measure = fields.find((field: any) => field.role === 'measure');
      assert.equal(measure.measure, 'alarm_count');
      assert.equal(measure.unit, 'count');
      assert.equal(measure.label, catalogs[language]['alarmDashboard.homeAgent.fields.alarmCount']);
      assert.equal(measure.unitLabel, catalogs[language]['alarmDashboard.unit']);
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
  assert.equal(count.unitLabel, 'alarmDashboard.unit');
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
    const params = { ...filters, targetType: 'device', time: '2h', format: 'yyyy-MM-dd HH:mm:ss', limit: 5 };
    const result = await tool.execute({ timeRange: '24h', ...params }, {}, {});
    assert.equal(result.success, true);
    assert.deepEqual(result.summary.filters, filters);
    assert.deepEqual(result.__clientToolOutputs.output0, []);
    const [{ from, to, ...sent }] = requests.splice(0);
    assert.ok(from && to);
    assert.deepEqual(sent, params);

    const unfiltered = await tool.execute({ timeRange: '24h' }, {}, {});
    assert.equal(unfiltered.success, true);
    assert.equal(unfiltered.summary?.filters, undefined);
    const [request] = requests.splice(0);
    assert.ok(!('targetId' in request) && !('alarmConfigId' in request));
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
  const result = await rank.execute({ timeRange: '24h', limit: 1, order: 'asc' }, {}, {});
  assert.deepEqual(calls, ['/dashboard/_multi']);
  assert.deepEqual(result.__clientToolOutputs.output0, [{ targetId: 'd1', targetName: 'Meter', count: 2 }]);
  assert.equal(result.evidence.supportsAbsenceClaim, false);
  assert.equal(result.evidence.cardinality?.totalCount, undefined);
});

test('alarm record columns keep source values and separate display fields from lookup IDs', async () => {
  const records = toolById(createAlarmDashboardTools(), 'alarm_dashboard_query_records');
  const globals = globalThis as any;
  const first = {
    id: 'a', alarmName: 'High temperature', targetId: 'D', targetName: 'Sensor', targetType: 'device',
    alarmTime: 1793462400000, lastAlarmTime: 1793466000000, level: 1, state: { value: 'warning', text: 'Pending' },
  };
  const second = { id: 'b', alarmName: 'Low pressure', state: 'warning', level: 2 };
  const data = [first, second, { id: 'c' }];
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string) => {
    if (url === '/alarm/config/default/level') return { success: true, result: { levels: [{ level: 1, title: 'Critical' }] } };
    assert.equal(url, '/alarm/record/_query');
    return { success: true, result: { total: data.length, data } };
  } };
  try {
    const result = await records.execute({ timeRange: '24h' }, {}, { executionContext: { locale: 'en' } });
    assert.equal(result.success, true);
    assert.deepEqual(result.summary.filters, { state: 'warning' });
    assert.deepEqual(result.__clientToolOutputs.output0, ['a', 'b', 'c']);
    const [row, legacy, sparse] = result.__clientToolOutputs.output1;
    assert.deepEqual(row, { ...first, stateText: 'Pending', levelName: 'Critical' });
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
    ]);
    const catalogs: Record<string, string>[] = [zh, en, ja];
    for (const { label } of rows.fields) {
      assert.ok(catalogs.every(messages => messages[label]?.trim()), `Missing alarm field translation for ${label}`);
    }
  } finally {
    delete globals.__ruleEditorActionsTest;
  }
});

test('a bounded alarm record page retains target, time field, and independent returned and matching counts', async () => {
  const records = toolById(createAlarmDashboardTools(), 'alarm_dashboard_query_records');
  const globals = globalThis as any;
  let page: any = { total: 12, data: [{ id: 'a', targetId: 'D' }] };
  globals.__ruleEditorActionsTest = { request: async (_method: string, url: string) =>
    ({ success: true, result: url === '/alarm/record/_query' ? page : {} }) };
  const read = (state?: string) => records.execute({ targetId: 'D', limit: 1, timeRange: '24h', state }, {}, {});
  const recordSet = (result: any) => result.outputBindings.find((binding: any) => binding.name === 'alarm-dashboard-records');
  try {
    const result = await read();
    assert.equal(result.success, true);
    assert.equal(result.summary.filters.targetId, 'D');
    assert.equal(result.summary.timeColumn, 'lastAlarmTime');
    assert.equal(recordSet(result).label, 'alarmDashboard.homeAgent.tool.records.label · TabComponent.index.165152-15');
    assert.equal(recordSet(result).fields.find((field: any) => field.name === 'stateText').label,
      'AlarmDataCapability.output.stateText');
    assert.equal(result.summary.filters.state, 'warning');
    assert.equal(result.evidence.requestedRange.end - result.evidence.requestedRange.start, 86400000);
    assert.equal(result.evidence.cardinality.totalCount, 12);
    assert.equal(result.evidence.cardinality.returnedCount, 1);
    assert.equal(result.evidence.exhaustive, false);
    page = { data: [] };
    const unknown = await read();
    assert.equal(unknown.evidence.supportsAbsenceClaim, false);
    assert.equal(unknown.evidence.cardinality?.totalCount, undefined);
    page = { total: 0, data: [] };
    const empty = await read();
    assert.equal(empty.evidence.cardinality.totalCount, 0);
    const rows = recordSet(empty);
    assert.equal(rows.label, recordSet(result).label);
    const normal = await read('normal');
    assert.equal(normal.summary.filters.state, 'normal');
    assert.equal(recordSet(normal).label, 'alarmDashboard.homeAgent.tool.records.label · TabComponent.index.165152-16');
    assert.equal(recordSet(await read('other')).label, 'alarmDashboard.homeAgent.tool.records.label');
    assert.equal(rows.recordPath, '$');
    assert.equal(rows.recordCount, 0);
    assert.equal(empty.outputBindings.find((binding: any) => binding.name === 'alarm-dashboard-record-id')?.recordPath,
      undefined);
    assert.equal(empty.complete, true);
    page = { total: 0 };
    assert.equal((await read()).success, false);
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
