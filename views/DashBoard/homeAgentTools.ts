import i18n from '@jetlinks-web-core/locales';
import dayjs from 'dayjs';
import { parseDateTime } from '@jetlinks-web-core/utils/time';
import type { HomeAgentCapabilityContext } from '@jetlinks-web-core/layout/components/AiChat/homeAgentCapabilities';
import {
  clientToolOutput,
  clientToolResult,
  defineClientTool,
  defineClientToolAnalyticalProducer,
  defineClientToolBoundedAnalyticalProducer,
  defineClientTools,
  type AiClientToolOutputField,
  type ClientToolAnalyticalAuthoring,
  type ClientToolAnalyticalSemanticIntentBindingDefinition,
  type ClientToolDefinition,
  type ClientToolInput,
  type ClientToolOutput,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolApi';
import { defineClientToolTemporalRange } from '@jetlinks-web-core/layout/components/AiChat/clientToolDefinition';
import {
  DOMAIN_AGENT_TIME_PRESETS,
  DomainAgentInputError,
  bindDomainAgentTimeRange,
  createDomainAgentClaim,
  createDomainAgentPreviewCardinality,
  createDomainAgentRecordSetCardinality,
  createDomainAgentTimeScopeContract,
  domainAgentEnumValueType,
  domainAgentIntegerValueType,
  resolveDomainAgentEnum,
  resolveDomainAgentTimeRange,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools';
import {
  dashboard,
  getAlarm,
  getAlarmConfigCount,
  getAlarmLevel,
  type DashboardMeasurementRequest,
} from '@rule-engine-manager-ui/api/dashboard';
import { getTargetTypes } from '@rule-engine-manager-ui/api/configuration';
import {
  createBoundedQueryEvidence,
  formatLocalDateTime,
} from '../../agentCapabilities/alarmAnalysis/alarmAnalysis.shared';
import { ALARM_RECORD_STATE_FILTER, resolveAlarmRecordTargetType } from '../../agentCapabilities/alarmAnalysis/alarmData.service';
import { ALARM_RECORD_SOURCES } from '../../agentCapabilities/alarmAnalysis/constants';
import { metricDateFormat } from '../../components/Metric/time';
import { alarmEnum } from '../Alarm/Log/utils/alarmPresentation';
import { metricInputs, recordInputs, recordStates, recordTimeColumns, targetInputs } from './homeAgentToolInputs';

export const ALARM_DASHBOARD_OVERVIEW_TOOL = 'alarm_dashboard_get_overview';
export const ALARM_TARGET_TYPE_CAPABILITY = 'alarm.dashboard.target-type.lookup';
export const ALARM_DASHBOARD_TARGET_TYPES_TOOL = 'alarm_dashboard_get_target_types';
export const ALARM_DASHBOARD_CONFIG_STATS_TOOL = 'alarm_dashboard_get_config_stats';
export const ALARM_DASHBOARD_RECORDS_TOOL = 'alarm_dashboard_query_records';
export const ALARM_DASHBOARD_TREND_TOOL = 'alarm_dashboard_query_trend';
export const ALARM_DASHBOARD_RANK_TOOL = 'alarm_dashboard_query_rank';

type ApiResponse<T> = { status?: number; success?: boolean; result?: T; message?: string };
type DashboardResponseItem = { group?: string; data?: Record<string, any> };
type ToolArgs = Record<string, any>;

const t = (key: string, args?: unknown[], locale?: string) => locale
  ? i18n.global.t(key, args || [], { locale })
  : i18n.global.t(key, args as any);

const DEFAULT_TREND_PARAMS = {
  time: '1h',
  format: 'yyyy-MM-dd HH:mm:ss',
  limit: 24,
};

const DEFAULT_RANK_PARAMS = {
  group: 'targetId',
  order: 'desc',
  limit: 10,
};

const toDashboardFailure = (error: unknown) => {
  if (error instanceof DomainAgentInputError) {
    return clientToolResult.failure({
      code: error.code,
      message: error.message,
      failureDisposition: error.failureDisposition,
      recoveryAction: error.recoveryAction,
      retryable: error.retryable,
      repair: error.repair,
    });
  }
  return clientToolResult.failure({
    code: 'alarm_dashboard.request_failed',
    message: error instanceof Error && error.message ? error.message : 'alarm dashboard request failed',
    failureDisposition: 'dependency',
    recoveryAction: 'retry',
    retryable: true,
  });
};

const runDashboardTool = async <T>(action: () => Promise<T>) => {
  try {
    return await action();
  } catch (error) {
    return toDashboardFailure(error);
  }
};

const ensureSuccess = <T>(response: ApiResponse<T> | undefined): T => {
  if (response?.success === false || (response?.status !== 200 && response?.success !== true)) {
    throw new Error(response?.message || 'alarm dashboard request failed');
  }
  return (response.result ?? null) as T;
};

const toCount = (value: unknown, locale?: string) => {
  const count = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new Error(t('alarmDashboard.homeAgent.tool.invalidCount', undefined, locale));
  }
  return count;
};

const normalizeText = (value: unknown) => String(value || '').trim();

const clampLimit = (value: unknown, defaultValue: number, max = 100) => {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) {
    return defaultValue;
  }
  return Math.min(max, Math.max(1, Math.floor(numberValue)));
};

const dashboardTimeScope = (includeCurrent: boolean) => {
  const scope = createDomainAgentTimeScopeContract({
    timeRange: t(includeCurrent ? 'alarmDashboard.homeAgent.tool.records.range' : 'alarmDashboard.homeAgent.tool.timeRange.preset'),
    startTime: t('alarmDashboard.homeAgent.tool.timeRange.startTime'),
    endTime: t('alarmDashboard.homeAgent.tool.timeRange.endTime'),
  });
  if (!includeCurrent) return scope;
  const binding = scope.temporalArgumentBinding;
  scope.inputs = scope.inputs.map(input => input.id === binding.rangeArgument
    ? { ...input, valueType: domainAgentEnumValueType([...DOMAIN_AGENT_TIME_PRESETS, 'current']) }
    : input);
  scope.inputAlternatives.push({
    required: [binding.rangeArgument],
    when: { input: binding.rangeArgument, oneOf: ['current'] },
    alsoWhen: [{ input: 'state', equals: ALARM_RECORD_STATE_FILTER.warning }],
    forbidden: [binding.startArgument, binding.endArgument, 'timeColumn'],
  });
  // Current activity is a state predicate, not a relative interval to freeze at turn start.
  scope.temporal = defineClientToolTemporalRange<Record<string, unknown>>({
    ...binding,
    resolveArguments: (args, now) => args.timeRange === 'current' ? args : bindDomainAgentTimeRange(args, now),
  });
  return scope;
};

const pickMetricParams = (args: ToolArgs, defaults: Record<string, any>, timeZone?: string, range = resolveDomainAgentTimeRange(args)) => {
  const params: Record<string, any> = {
    ...defaults,
    from: formatLocalDateTime(range.start, timeZone),
    to: formatLocalDateTime(range.end, timeZone),
    time: args.time || args.interval || defaults.time,
    format: args.format || defaults.format,
    targetType: normalizeText(args.targetType) || undefined,
    targetId: normalizeText(args.targetId) || undefined,
    alarmConfigId: normalizeText(args.alarmConfigId) || undefined,
  };

  return {
    ...Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== '')),
    limit: clampLimit(args.limit, defaults.limit || 10),
  };
};

const createRequest = (
  measurement: 'trend' | 'rank',
  group: string,
  params: Record<string, any>,
): DashboardMeasurementRequest => ({
  dashboard: 'alarm',
  object: 'record',
  measurement,
  dimension: 'agg',
  group,
  params,
});

const getDashboardItems = async (request: DashboardMeasurementRequest) => {
  const response = await dashboard([request]) as ApiResponse<DashboardResponseItem[]>;
  return ensureSuccess<DashboardResponseItem[]>(response);
};

// Interval uses calendar units for months and quarters. A partial first bucket can start before the query.
const coversStart = (bucket: dayjs.Dayjs, interval: string, start: number, timeZone?: string) => {
  const match = /^([1-9]\d*)([yqMwdhmsS])$/.exec(interval);
  if (!match) return false;
  const [, amount, unit] = match;
  const end = unit === 'q' ? bucket.add(Number(amount) * 3, 'month')
    : bucket.add(Number(amount), unit === 'S' ? 'ms' : unit as dayjs.ManipulateType);
  return parseDateTime(end.format('YYYY-MM-DD HH:mm:ss.SSS'), timeZone) > start;
};

// timeString is the only bucket coordinate. A display format may omit the date or collapse adjacent buckets.
const trendCoordinateFormat = (format: string, interval: string) => {
  const unit = interval.slice(-1);
  const precision: Record<string, string> = { h: 'HH', m: 'mm', s: 'ss', S: 'SSS' };
  const calendarTime = /^yyyy[-/]?MM[-/]?dd(?:(?: |'T')?HH(?::?mm(?::?ss(?:\.SSS)?)?)?)?$/;
  if (calendarTime.test(format) && format.includes(precision[unit] ?? 'dd')) return format;
  return unit === 'S' ? `${DEFAULT_TREND_PARAMS.format}.SSS` : DEFAULT_TREND_PARAMS.format;
};

const toTrendSeries = (
  items: DashboardResponseItem[], range: { start: number; end: number }, interval: string, displayFormat?: string, locale?: string, timeZone?: string,
) => items
  .filter((item) => item.group === 'alarmTrend')
  .map((item) => {
    // The dashboard's numeric timestamp is a bucket index. Only timeString carries the bucket time.
    const time = item.data?.timeString;
    const bucket = typeof time === 'string' ? dayjs(time) : null;
    if (!bucket?.isValid()) throw new Error(t('alarmDashboard.homeAgent.tool.trend.invalidTime', undefined, locale));
    const timestamp = timeZone ? parseDateTime(time, timeZone) : bucket.valueOf();
    if (timestamp > range.end || (timestamp < range.start && !coversStart(bucket, interval, range.start, timeZone))) {
      throw new Error(t('alarmDashboard.homeAgent.tool.trend.invalidTime', undefined, locale));
    }
    return {
      time: displayFormat ? bucket.format(displayFormat) : time,
      value: toCount(item.data?.value, locale),
      timestamp,
    };
  })
  .sort((left, right) => left.timestamp - right.timestamp);

const toRankItems = (items: DashboardResponseItem[], group: string, locale?: string) => items
  .filter((item) => item.group === group)
  .map(({ data }) => ({
    targetId: normalizeText(data?.value?.targetId),
    targetName: normalizeText(data?.value?.targetName || data?.value?.targetId),
    count: toCount(data?.value?.count, locale),
  }));

// AlarmMeasurementUtils applies these equalities before resolving the target type's asset scope.
const TREND_FILTER_BINDINGS = [
  { axis: 'target_id', operator: 'eq', valueArgument: 'targetId' },
  { axis: 'alarm_config_id', operator: 'eq', valueArgument: 'alarmConfigId' },
] as const;

const TREND_FILTERS = {
  filters: TREND_FILTER_BINDINGS.map(binding => binding.axis),
  filterBindings: TREND_FILTER_BINDINGS,
};

const queryAlarmTrend = async (args: ToolArgs = {}, locale?: string, _userMessage?: string, timeZone?: string) => {
  const range = resolveDomainAgentTimeRange(args);
  const params: Record<string, any> = pickMetricParams(args, DEFAULT_TREND_PARAMS, timeZone, range);
  const coordinateFormat = trendCoordinateFormat(timeZone ? DEFAULT_TREND_PARAMS.format : params.format, params.time);
  const displayFormat = coordinateFormat === params.format ? undefined : metricDateFormat(params.format);
  params.format = coordinateFormat;
  const items = await getDashboardItems(createRequest('trend', 'alarmTrend', params));
  const filters = Object.fromEntries(Object.entries(params).filter(([key]) =>
    TREND_FILTER_BINDINGS.some(binding => binding.valueArgument === key)));
  // The asset-scoped endpoint does not attest a target-type equality.
  const requestedTargetType: string | undefined = params.targetType;
  const series = toTrendSeries(items, range, params.time, displayFormat, locale, timeZone);
  // The history endpoint counts triggers per bucket and provides no total or hasMore at the limit.
  const exhaustive = series.length < params.limit
    && series.every((bucket, index) => index === 0 || bucket.timestamp > series[index - 1].timestamp);
  const total = series.reduce((sum, bucket) => sum + bucket.value, 0);
  return clientToolResult.success({ series, requestedTargetType }, {
    requestedRange: { start: range.start, end: range.end },
    exhaustive,
    claims: exhaustive && series.length > 0 && Number.isSafeInteger(total) ? [
      createDomainAgentClaim('triggerTotal', i18n.global.t(TREND_COUNT.key, {}, { locale }), total, 'integer', {
        measure: TREND_COUNT.measure, statistic: TREND_COUNT.aggregation, unit: TREND_COUNT.unit,
      }),
    ] : [],
    summary: {
      ...(Object.keys(filters).length ? { filters } : {}),
      ...(requestedTargetType ? { requestedTargetType } : {}),
    },
  });
};

const queryAlarmRank = async (args: ToolArgs = {}, locale?: string, timeZone?: string) => {
  const params = {
    ...pickMetricParams(args, DEFAULT_RANK_PARAMS, timeZone),
    group: resolveDomainAgentEnum(args.group ?? args.groupBy, [DEFAULT_RANK_PARAMS.group], {
      name: 'group', defaultValue: DEFAULT_RANK_PARAMS.group, unsupportedValueRecovery: 'terminal',
    }),
    order: normalizeText(args.order || DEFAULT_RANK_PARAMS.order).toLowerCase() === 'asc' ? 'asc' : 'desc',
  };
  const items = await getDashboardItems(createRequest('rank', 'alarmRank', params));
  return { params, items: toRankItems(items, 'alarmRank', locale) };
};

const getConfigStats = async (_args: ToolArgs, locale?: string) => {
  const [total, enabled, disabled] = await Promise.all([
    getAlarmConfigCount({}),
    getAlarmConfigCount({ terms: [{ column: 'state', value: 'enabled' }] }),
    getAlarmConfigCount({ terms: [{ column: 'state', value: 'disabled' }] }),
  ]);
  return {
    ok: true,
    total: toCount(ensureSuccess<number>(total), locale),
    enabled: toCount(ensureSuccess<number>(enabled), locale),
    disabled: toCount(ensureSuccess<number>(disabled), locale),
  };
};

const CONFIG_STATS_FIELDS = ['total', 'enabled', 'disabled'] as const;

const getTargetTypeOptions = async () => {
  const response = await getTargetTypes() as ApiResponse<Array<Record<string, any>>>;
  const items = ensureSuccess<Array<Record<string, any>>>(response).map((item) => ({
    id: normalizeText(item.id),
    name: normalizeText(item.name),
    supportTriggers: item.supportTriggers || [],
  }));
  return { ok: true, items };
};

const queryAlarmRecords = async (args: ToolArgs = {}, locale?: string, userMessage?: string) => {
  const limit = clampLimit(args.limit || args.pageSize, 10, 50);
  const current = args.timeRange === 'current';
  const state = args.state ?? (current ? ALARM_RECORD_STATE_FILTER.warning : ALARM_RECORD_STATE_FILTER.all);
  if (current && (state !== ALARM_RECORD_STATE_FILTER.warning || args.timeColumn !== undefined
    || args.startTime !== undefined || args.endTime !== undefined)) {
    throw new DomainAgentInputError('TIME_RANGE_CONFLICT', t('alarmDashboard.homeAgent.tool.records.range', undefined, locale));
  }
  const range = current ? undefined : resolveDomainAgentTimeRange(args);
  const timeColumn = args.timeColumn ?? 'alarmTime';
  if (!recordTimeColumns.includes(timeColumn)) {
    throw new DomainAgentInputError('INVALID_TIME_COLUMN', t('alarmDashboard.homeAgent.tool.records.timeColumn', undefined, locale));
  }
  if (!recordStates.includes(state)) {
    throw new DomainAgentInputError('INVALID_ALARM_STATE', t('alarmDashboard.homeAgent.tool.records.state', undefined, locale));
  }
  const filters = [
    { column: 'state', value: state === ALARM_RECORD_STATE_FILTER.all ? undefined : state },
    { column: 'targetType', value: normalizeText(args.targetType) || undefined },
    { column: 'targetId', value: normalizeText(args.targetId) || undefined },
    { column: 'alarmConfigId', value: normalizeText(args.alarmConfigId) || undefined },
  ].filter((item) => item.value);
  const terms: Record<string, any>[] = filters.length
    ? [{ terms: filters.map((item) => ({ ...item, termType: 'eq' })) }]
    : [];
  if (range) terms.push({
    column: timeColumn,
    termType: 'btw',
    value: [range.start, range.end],
  });
  const [levelsResponse, recordsResponse] = await Promise.all([
    getAlarmLevel().catch(() => undefined),
    getAlarm({
      pageIndex: 0,
      pageSize: limit,
      sorts: [{ name: 'lastAlarmTime', order: 'desc' }],
      terms,
    }),
  ]);
  const levels = (levelsResponse && ensureSuccess<Record<string, any>>(levelsResponse)?.levels) || [];
  const records = ensureSuccess<{ data?: Array<Record<string, any>>; total?: number }>(recordsResponse);
  if (!Array.isArray(records?.data)) throw new Error(t('alarmDashboard.homeAgent.tool.records.invalidPage', undefined, locale));
  const data = records.data.map((item) => ({
    id: item.id,
    alarmName: item.alarmName,
    targetId: item.targetId,
    targetName: item.targetName,
    targetType: item.targetType,
    sourceText: i18n.global.t(
      (item.targetType && targetTypeLabelKey(item.targetType)) || 'alarmDashboard.homeAgent.tool.records.unconfirmedSource',
      {}, { locale },
    ),
    state: item.state,
    level: item.level,
    levelName: levels.find((level: any) => level.level === item.level)?.title,
    alarmTime: item.alarmTime,
    lastAlarmTime: item.lastAlarmTime,
  }));
  const total = records.total;
  if (total != null && (!Number.isSafeInteger(total) || total < data.length)) {
    throw new Error(t('alarmDashboard.homeAgent.tool.records.invalidPage', undefined, locale));
  }
  const applied = Object.fromEntries(filters.map(({ column, value }) => [column, value]));
  const { targetId, targetType } = applied;
  const first = data[0];
  // A filter is not a display grant. Use the user's exact identifier or a name confirmed by this page only.
  const sameTarget = targetId && data.every(row =>
    row.targetId === targetId && row.targetType === (targetType || first.targetType));
  const namedId = sameTarget && targetId.length <= 64 && userMessage?.match(/[a-zA-Z0-9_-]+/g)?.includes(targetId);
  const name = typeof first?.targetName === 'string' ? first.targetName.trim() : '';
  const namedTarget = sameTarget && (targetType || total === data.length) && name && name !== targetId
    && data.every(row => row.targetName === first.targetName);
  return {
    ok: true,
    timeRange: range && { column: timeColumn, from: range.start, to: range.end },
    pageSize: limit,
    filters: applied,
    displayTarget: namedId ? targetId : namedTarget ? name : undefined,
    items: data,
    total,
    summary: total == null
      ? t('alarmDashboard.homeAgent.tool.records.returned', [data.length], locale)
      : t('alarmDashboard.homeAgent.tool.records.summary', [total, data.length], locale),
  };
};

const bindDashboardIntents = (
  intents: readonly string[],
  criterion: string,
  measures: readonly string[],
  dimensions: readonly string[],
): readonly [
  ClientToolAnalyticalSemanticIntentBindingDefinition,
  ...ClientToolAnalyticalSemanticIntentBindingDefinition[],
] => intents.map(intent => ({
  intent,
  criterion,
  measures: [...measures] as [string, ...string[]],
  dimensions: [...dimensions] as [string, ...string[]],
})) as unknown as [
  ClientToolAnalyticalSemanticIntentBindingDefinition,
  ...ClientToolAnalyticalSemanticIntentBindingDefinition[],
];

const DASHBOARD_RECORD_FIELDS = [
  { name: 'alarmName', type: 'string', role: 'label', key: 'AlarmDataCapability.output.alarmName' },
  { name: 'lastAlarmTime', type: 'timestamp', role: 'temporal_dimension', encoding: 'epoch-millis', key: 'AlarmPresentation.latest' },
  { name: 'alarmTime', type: 'timestamp', role: 'temporal_dimension', encoding: 'epoch-millis', key: 'AlarmPresentation.first' },
  { name: 'stateText', type: 'string', role: 'state', key: 'AlarmDataCapability.output.stateText' },
  { name: 'level', type: 'integer', role: 'dimension', key: 'AlarmDataCapability.output.level' },
  { name: 'levelName', type: 'string', role: 'label', key: 'AlarmDataCapability.output.levelText' },
  { name: 'targetName', type: 'string', role: 'label', key: 'alarmDashboard.homeAgent.fields.targetName' },
  { name: 'sourceText', type: 'string', role: 'dimension', key: 'DeviceAlarm.column.source' },
] as const;

// Keep machine fields and translations separate. Resolve display text again for the executing conversation.
type DashboardColumn = AiClientToolOutputField & { key: string; unitKey?: string };
const dashboardColumns = (columns: readonly DashboardColumn[]) => {
  const display = ({ key, unitKey }: Pick<DashboardColumn, 'key' | 'unitKey'>, locale?: string) => {
    const translate = (id: string) => locale ? i18n.global.t(id, {}, { locale }) : t(id);
    return { label: translate(key), ...(unitKey ? { unitLabel: translate(unitKey) } : {}) };
  };
  return {
    fields: columns.map(({ key, unitKey, ...field }) => ({ ...field, ...display({ key, unitKey }) })),
    fieldLabels: (field: AiClientToolOutputField, locale: string) => {
      const column = columns.find(item => item.name === field.name);
      return column && display(column, locale);
    },
  };
};

const alarmCount = (name: string): DashboardColumn => ({
  name, type: 'integer', role: 'measure', format: 'integer', measure: 'alarm_count', unit: 'count',
  aggregation: 'count', key: 'alarmDashboard.homeAgent.fields.alarmCount', unitKey: 'alarmDashboard.homeAgent.fields.triggerUnit',
});

const TREND_COUNT = { ...alarmCount('value'), aggregation: 'sum' };
const DASHBOARD_TREND_FIELDS: DashboardColumn[] = [
  { name: 'timestamp', type: 'timestamp', role: 'temporal_dimension', axis: 'time', encoding: 'epoch-millis', key: 'alarmDashboard.homeAgent.fields.time' },
  { name: 'time', type: 'string', role: 'label', key: 'alarmDashboard.homeAgent.fields.time' },
  TREND_COUNT,
];

const DASHBOARD_RANK_FIELDS: DashboardColumn[] = [
  { name: 'targetId', type: 'string', role: 'dimension', key: 'alarmDashboard.homeAgent.fields.targetId' },
  { name: 'targetName', type: 'string', role: 'label', key: 'alarmDashboard.homeAgent.fields.targetName' },
  alarmCount('count'),
];

const DASHBOARD_TREND_CAPABILITY = defineClientToolAnalyticalProducer<Record<string, any>>({
  producerKey: 'alarm.dashboard.trend',
  factKey: 'alarm.history',
  subjects: ['alarm'],
  measures: [{ name: 'alarm_count', aggregations: ['sum'], units: ['count'] }],
  dimensions: ['time'],
  ...TREND_FILTERS,
  grains: [],
  criteria: ['trend'],
  semanticIntentBindings: bindDashboardIntents(
    [t('alarmDashboard.homeAgent.tool.trend.description')],
    'trend',
    ['alarm_count'],
    ['time'],
  ),
  ordering: [{ axis: 'timestamp', direction: 'asc' }],
  coverage: 'complete-or-partial',
  output: 'alarm-dashboard-trend',
});

const DASHBOARD_OVERVIEW_CAPABILITY = defineClientToolAnalyticalProducer<Record<string, any>>({
  producerKey: 'alarm.dashboard.overview',
  factKey: 'alarm.history',
  subjects: ['alarm'],
  measures: [{ name: 'alarm_count', aggregations: ['sum'], units: ['count'] }],
  dimensions: ['time'],
  ...TREND_FILTERS,
  grains: [],
  criteria: ['summary'],
  semanticIntentBindings: bindDashboardIntents(
    [t('alarmDashboard.homeAgent.tool.overview.description')],
    'summary',
    ['alarm_count'],
    ['time'],
  ),
  ordering: [{ axis: 'timestamp', direction: 'asc' }],
  coverage: 'complete-or-partial',
  output: 'alarm-dashboard-overview',
});

const DASHBOARD_RANK_CAPABILITY = defineClientToolBoundedAnalyticalProducer<Record<string, any>>({
  producerKey: 'alarm.dashboard.rank',
  factKey: 'alarm.history',
  subjects: ['alarm'],
  measures: [{ name: 'alarm_count', aggregations: ['count'], units: ['count'] }],
  dimensions: ['target'],
  filters: [],
  grains: [],
  criterion: {
    name: 'rank',
    measure: 'alarm_count',
    direction: 'desc',
    valueField: 'count',
    coordinateField: 'targetId',
    axis: 'target',
  },
  semanticIntentBindings: bindDashboardIntents(
    [t('alarmDashboard.homeAgent.tool.rank.description')],
    'rank',
    ['alarm_count'],
    ['target'],
  ),
  boundedBy: 'limit',
  output: 'alarm-dashboard-rank',
});

const defineDashboardTool = (
  definition: ClientToolDefinition<Record<string, any>, HomeAgentCapabilityContext, any>,
) => defineClientTool(definition);

const readDashboardTool = (
  id: string,
  extraInputs: ClientToolInput[],
  output: ClientToolOutput<any> | ClientToolOutput<any>[],
  execute: (args: ToolArgs, locale?: string, userMessage?: string, timeZone?: string) => Promise<unknown>,
  options: {
    capabilities: [string, ...string[]];
    intents?: string[];
    notFor?: string[];
    compatibility?: { legacyArguments?: string[]; replacementTool?: string };
    requireStructuredOutput?: boolean;
    timeScoped?: true | 'records';
    temporalScopeArgument?: string;
    analytical?: ClientToolAnalyticalAuthoring<Record<string, any>>;
  },
) => {
  const contract = options.timeScoped ? dashboardTimeScope(options.timeScoped === 'records') : undefined;
  const tool = defineDashboardTool({
    id,
    description: {
      text: t(`alarmDashboard.homeAgent.tool.${toolLocaleKey(id)}.description`),
      capabilities: options.capabilities,
      ...(options.intents?.length ? { intents: options.intents } : {}),
      ...(options.notFor?.length ? { notFor: options.notFor } : {}),
      help: t(`alarmDashboard.homeAgent.tool.${toolLocaleKey(id)}.help`),
    },
    presentation: {
      displayName: t(`alarmDashboard.homeAgent.tool.${toolLocaleKey(id)}.displayName`),
      progressText: t(`alarmDashboard.homeAgent.tool.${toolLocaleKey(id)}.progressText`),
    },
    inputs: [...extraInputs, ...(contract?.inputs || [])],
    inputAlternatives: contract?.inputAlternatives,
    ...(contract ? { temporal: contract.temporal } : {}),
    ...(options.analytical ? { analytical: options.analytical } : {}),
    effect: { kind: 'READ' },
    output,
    owner: { module: 'rule-engine-manager-ui', group: 'alarm-dashboard' },
    execute: (args, _context, call) => runDashboardTool(() =>
      execute(args, call?.executionContext?.locale, call?.executionContext?.userMessage, call?.environment?.timeZone)),
  });
  if (options.requireStructuredOutput) {
    tool.routing = { ...tool.routing, evidencePolicy: 'required', validationHints: ['structured-output-exists'] };
  }
  return options.compatibility || options.temporalScopeArgument ? {
    ...tool,
    expands: {
      ...tool.expands,
      ...(options.compatibility ? { 'x-model-compatibility': options.compatibility } : {}),
      ...(options.temporalScopeArgument ? { 'x-temporal-scope-argument': options.temporalScopeArgument } : {}),
    },
  } : tool;
};

const toolLocaleKey = (id: string) => ({
  [ALARM_DASHBOARD_OVERVIEW_TOOL]: 'overview',
  [ALARM_DASHBOARD_TARGET_TYPES_TOOL]: 'targetTypes',
  [ALARM_DASHBOARD_CONFIG_STATS_TOOL]: 'configStats',
  [ALARM_DASHBOARD_RECORDS_TOOL]: 'records',
  [ALARM_DASHBOARD_TREND_TOOL]: 'trend',
  [ALARM_DASHBOARD_RANK_TOOL]: 'rank',
}[id] || id);

const targetTypeLabelKey = (targetType?: string) => {
  if (!targetType) return 'alarmDashboard.homeAgent.tool.records.anyTarget';
  const source = ALARM_RECORD_SOURCES.find(type => resolveAlarmRecordTargetType(type) === targetType);
  return source ? `AlarmGeneralAgent.values.source.${source}` : undefined;
};

// Both public IDs have always delivered a single ordered series. Keep the original binding names.
const trendOutput = (name: string) => clientToolOutput.aggregateSeries<{
  series: ReturnType<typeof toTrendSeries>;
  requestedTargetType?: string;
}>({
  name,
  shape: 'time-series.summary',
  select: result => result.series,
  resolveLabel: ({ requestedTargetType }, _value, _fields, locale) => {
    const key = targetTypeLabelKey(requestedTargetType);
    return key ? i18n.global.t('alarmDashboard.homeAgent.tool.trend.requestedTarget', {
      target: i18n.global.t(key, {}, { locale }),
    }, { locale }) : undefined;
  },
  recordPath: '$',
  ...dashboardColumns(DASHBOARD_TREND_FIELDS),
  ordering: { keys: [{ field: 'timestamp', direction: 'asc' }], producerGuaranteed: true },
});

export const createAlarmDashboardTools = () => defineClientTools<HomeAgentCapabilityContext>([
  readDashboardTool(
    ALARM_DASHBOARD_OVERVIEW_TOOL,
    [
      ...metricInputs(),
      { id: 'recordsLimit', name: 'recordsLimit', description: t('alarmDashboard.homeAgent.tool.overview.recordsLimit'), required: false, valueType: 'number' },
    ],
    trendOutput('alarm-dashboard-overview'),
    queryAlarmTrend,
    {
      capabilities: ['alarm.dashboard.overview.aggregate'],
      compatibility: { legacyArguments: ['recordsLimit', 'format'], replacementTool: ALARM_DASHBOARD_TREND_TOOL },
      intents: [t('alarmDashboard.homeAgent.tool.overview.description')],
      notFor: [t('alarmDashboard.homeAgent.tool.records.description')],
      timeScoped: true,
      analytical: DASHBOARD_OVERVIEW_CAPABILITY,
    },
  ),
  readDashboardTool(
    ALARM_DASHBOARD_TARGET_TYPES_TOOL,
    [],
    [
      clientToolOutput.lookup({
        name: 'alarm-dashboard-target-type-id',
        shape: 'alarm.target-type-ids',
        select: (result: any) => (Array.isArray(result.items) ? result.items.map((item: any) => item?.id).filter(Boolean) : []),
      }),
      clientToolOutput.recordSet({
        name: 'alarm-dashboard-target-types',
        shape: 'alarm.target-types',
        recordPath: '$',
        resolveLabel: (_result, _value, _fields, locale) => i18n.global.t('Io.index.945942-22', {}, { locale }),
        select: (result: any) => result.items,
      }),
    ],
    getTargetTypeOptions,
    { capabilities: [ALARM_TARGET_TYPE_CAPABILITY] },
  ),
  readDashboardTool(
    ALARM_DASHBOARD_CONFIG_STATS_TOOL,
    [],
    clientToolOutput.detail({
      name: 'alarm-dashboard-config-stats',
      shape: 'alarm.config-stats',
      resolveLabel: (_result, _value, _fields, locale) => i18n.global.t('alarmDashboard.homeAgent.tool.configStats.label', {}, { locale }),
      recordPath: '$',
      ...dashboardColumns(CONFIG_STATS_FIELDS.map(name => ({
        name, type: 'integer', role: 'measure', unit: 'count', key: `alarmDashboard.homeAgent.fields.configStats.${name}`,
      }))),
    }),
    getConfigStats,
    { capabilities: ['alarm.dashboard.config.aggregate'] },
  ),
  readDashboardTool(
    ALARM_DASHBOARD_RECORDS_TOOL,
    recordInputs(),
    [
      clientToolOutput.lookup({
        name: 'alarm-dashboard-record-id',
        shape: 'alarm.record-ids',
        optional: true,
        select: (page: Awaited<ReturnType<typeof queryAlarmRecords>>) => {
          const ids = page.items.map(item => item.id).filter(Boolean);
          return ids.length ? ids : undefined;
        },
      }),
      clientToolOutput.recordSet({
        name: 'alarm-dashboard-records',
        shape: 'alarm.records',
        recordPath: '$',
        ...dashboardColumns(DASHBOARD_RECORD_FIELDS),
        resolveLabel: (page: Awaited<ReturnType<typeof queryAlarmRecords>>, _value, _fields, locale) => {
          const { targetType, targetId, alarmConfigId, state } = page.filters;
          const translate = (key: string) => i18n.global.t(key, {}, { locale });
          const sourceKey = targetTypeLabelKey(targetType) || 'alarmDashboard.homeAgent.tool.records.specificType';
          const timeKey = !page.timeRange ? 'alarmDashboard.homeAgent.tool.records.anyTime'
            : page.timeRange.column === 'alarmTime' ? 'AlarmPresentation.first' : 'AlarmPresentation.latest';
          const stateKey = state === ALARM_RECORD_STATE_FILTER.warning ? 'TabComponent.index.165152-15'
            : state === ALARM_RECORD_STATE_FILTER.normal ? 'TabComponent.index.165152-16' : 'DeviceAlarm.record.allStatus';
          const label = (target?: string) => [
            translate('alarmDashboard.homeAgent.tool.records.label'), translate(sourceKey),
            targetId && (target || translate('alarmDashboard.homeAgent.tool.records.specificTarget')),
            alarmConfigId && translate('alarmDashboard.homeAgent.tool.records.specificConfig'),
            translate(timeKey), translate(stateKey),
          ].filter(Boolean).join(' · ');
          // The SDK caps output labels at 120 characters. Never truncate an identity or drop the applied filters.
          const scoped = label(page.displayTarget);
          return scoped.length <= 120 ? scoped : label();
        },
        // Preserve the original state dictionary and the legacy string value for existing consumers.
        select: (page: Awaited<ReturnType<typeof queryAlarmRecords>>) => page.items.map(item => ({
          ...item,
          stateText: alarmEnum(item.state).text || undefined,
        })),
      }),
    ],
    async (args, locale, userMessage, timeZone) => {
      const queriedAt = Date.now();
      const page = await queryAlarmRecords(args, locale, userMessage);
      const returnedCount = page.items.length;
      const range = page.timeRange;
      const scope = {
        requestedRange: range && { start: range.from, end: range.to },
        summary: {
          label: i18n.global.t('alarmDashboard.homeAgent.tool.records.label', {}, { locale }),
          queriedAt: new Intl.DateTimeFormat('en-CA', {
            timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hourCycle: 'h23',
            hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, timeZoneName: 'longOffset',
          }).format(queriedAt),
          timeColumn: range?.column, filters: page.filters, returned: returnedCount, total: page.total,
          ...(returnedCount && { stateMeaning: t('alarmDashboard.homeAgent.tool.records.stateMeaning', undefined, locale) }),
        },
      };
      if (page.total == null) {
        return clientToolResult.partial(page, {
          ...scope,
          requestSatisfied: page.pageSize > 0 && returnedCount === page.pageSize,
          exhaustive: false,
          supportsAbsenceClaim: false,
          cardinality: createDomainAgentPreviewCardinality({ displayedCount: returnedCount }),
          warnings: [page.summary],
        });
      }
      const hasMore = returnedCount < page.total;
      return clientToolResult.success(page, {
        ...scope,
        ...(page.total === 0 ? { status: 'empty' as const, supportsAbsenceClaim: true } : {}),
        requestSatisfied: returnedCount === Math.min(page.pageSize, page.total),
        exhaustive: !hasMore,
        displayTruncated: hasMore,
        facts: { hasMore },
        cardinality: createDomainAgentRecordSetCardinality({ returnedCount, totalCount: page.total }),
      });
    },
    {
      capabilities: ['alarm.dashboard.records.read'],
      requireStructuredOutput: true,
      notFor: [t('alarmDashboard.homeAgent.tool.records.exclusions')],
      timeScoped: 'records',
      temporalScopeArgument: 'targetType',
    },
  ),
  readDashboardTool(
    ALARM_DASHBOARD_TREND_TOOL,
    metricInputs(),
    trendOutput('alarm-dashboard-trend'),
    queryAlarmTrend,
    {
      capabilities: ['alarm.dashboard.trend.aggregate'],
      compatibility: { legacyArguments: ['format'] },
      intents: [t('alarmDashboard.homeAgent.tool.trend.description')],
      notFor: [t('alarmDashboard.homeAgent.tool.records.description')],
      timeScoped: true,
      analytical: DASHBOARD_TREND_CAPABILITY,
    },
  ),
  readDashboardTool(
    ALARM_DASHBOARD_RANK_TOOL,
    [
      ...targetInputs(),
      {
        id: 'group',
        name: 'group',
        description: t('alarmDashboard.homeAgent.tool.rank.group'),
        required: false,
        valueType: 'string',
      },
      { id: 'order', name: 'order', description: t('alarmDashboard.homeAgent.tool.rank.order'), required: false, valueType: 'string' },
      {
        id: 'limit',
        name: 'limit',
        description: t('alarmDashboard.homeAgent.tool.limit'),
        required: false,
        valueType: domainAgentIntegerValueType(1, 100),
        defaultValue: 10,
      },
    ],
    clientToolOutput.aggregateSeries({
      name: 'alarm-dashboard-rank',
      shape: 'tabular.summary',
      select: (result: any) => result.items,
      recordPath: '$',
      ...dashboardColumns(DASHBOARD_RANK_FIELDS),
    }),
    async (args, locale, _userMessage, timeZone) => {
      const result = await queryAlarmRank(args, locale, timeZone);
      const evidence = createBoundedQueryEvidence(result.items.length, result.params.limit);
      return clientToolResult.partial(result, {
        displayTruncated: evidence.truncated,
        exhaustive: evidence.exhaustive,
        supportsAbsenceClaim: evidence.supportsAbsenceClaim,
        cardinality: evidence.cardinality,
        facts: evidence.facts,
      });
    },
    {
      capabilities: ['alarm.dashboard.rank.aggregate'],
      compatibility: { legacyArguments: ['group'] },
      intents: [t('alarmDashboard.homeAgent.tool.rank.description')],
      notFor: [t('alarmDashboard.homeAgent.tool.records.description')],
      timeScoped: true,
      analytical: DASHBOARD_RANK_CAPABILITY,
    },
  ),
]);
