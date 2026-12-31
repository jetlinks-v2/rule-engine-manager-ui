import type { AiClientToolCall } from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import { parseDateTime } from '@jetlinks-web-core/utils/time'
import {
  createDomainAgentAggregateCardinality,
  createDomainAgentRecordSetCardinality,
  createDomainAgentToolResult,
  resolveDomainAgentEnum,
  resolveDomainAgentInteger,
  resolveDomainAgentTimeRange,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { aggregationRecord } from '@rule-engine-manager-ui/api/board'
import { extractCount } from './alarmData.mapper'
import { resolveAlarmRecordTargetType } from './alarmData.service'
import { queryAlarmLevelOptions } from './alarmLevel'
import type { AlarmLevelOption } from './alarmData.types'
import {
  ALARM_RANK_GROUPS,
} from './constants'
import {
  buildAlarmRecordTerms,
  dictValue,
  createBoundedQueryEvidence,
  formatLocalDateTime,
  inputError,
  loadAlarmSources,
  resolveAlarmLevel,
  resolveAlarmSource,
  resolveAlarmState,
  resolveTrendInterval,
  runAlarmTool,
  sourceValue,
  toBackendState,
  toNumber,
  unwrapAggregationRows,
  type AggregationRow,
  type AlarmRecordSource,
  type AlarmState,
} from './alarmAnalysis.shared'

type AlarmRankGroup = typeof ALARM_RANK_GROUPS[number]

interface SourceOverview {
  source: ReturnType<typeof sourceValue>
  total: number
  warning: number
  normal: number
  unknownState: number
  byLevel: Array<{ level: ReturnType<typeof levelValue>; count: number }>
}

const levelValue = (level: number, levels: AlarmLevelOption[]) => ({
  value: level,
  text: levels.find(item => item.level === level)?.label || String(level),
})

const querySourceOverview = async (
  source: AlarmRecordSource,
  range: ReturnType<typeof resolveDomainAgentTimeRange>,
  state: AlarmState | undefined,
  level: AlarmLevelOption | undefined,
  levels: AlarmLevelOption[],
  locale?: string,
): Promise<SourceOverview> => {
  const rows = unwrapAggregationRows(await aggregationRecord(resolveAlarmRecordTargetType(source), {
    columns: [{ column: 'id', alias: 'count', aggregation: 'COUNT' }],
    groupBy: [
      { column: 'state', alias: 'state' },
      { column: 'level', alias: 'level' },
    ],
    filter: { terms: buildAlarmRecordTerms(range, state, level) },
  }))
  const byLevelMap = new Map<number, number>()
  let warning = 0
  let normal = 0
  let unknownState = 0
  rows.forEach((row) => {
    const count = extractCount(row.count)
    const levelNumber = toNumber(row.level)
    if (levelNumber) byLevelMap.set(levelNumber, (byLevelMap.get(levelNumber) || 0) + count)
    const activity = dictValue(row.state)
    if (activity === toBackendState('open')) warning += count
    else if (activity === toBackendState('handled')) normal += count
    else unknownState += count
  })
  return {
    source: sourceValue(source, locale),
    total: warning + normal + unknownState,
    warning,
    normal,
    unknownState,
    byLevel: Array.from(byLevelMap.entries())
      .map(([value, count]) => ({ level: levelValue(value, levels), count }))
      .sort((left, right) => left.level.value - right.level.value),
  }
}

const mergeOverview = (items: SourceOverview[], levels: AlarmLevelOption[]) => {
  const byLevel = new Map<number, number>()
  items.forEach(item => item.byLevel.forEach(({ level, count }) => {
    byLevel.set(level.value, (byLevel.get(level.value) || 0) + count)
  }))
  return {
    total: items.reduce((sum, item) => sum + item.total, 0),
    warning: items.reduce((sum, item) => sum + item.warning, 0),
    normal: items.reduce((sum, item) => sum + item.normal, 0),
    unknownState: items.reduce((sum, item) => sum + item.unknownState, 0),
    byLevel: Array.from(byLevel.entries())
      .map(([value, count]) => ({ level: levelValue(value, levels), count }))
      .sort((left, right) => left.level.value - right.level.value),
    bySource: items,
  }
}

const querySourceTrend = async (
  source: AlarmRecordSource,
  range: ReturnType<typeof resolveDomainAgentTimeRange>,
  interval: string,
  state: AlarmState | undefined,
  level: AlarmLevelOption | undefined,
  timeZone?: string,
) => {
  const clock = interval === '1m' || interval === '1h' ? ' HH:mm' : ''
  const rows = unwrapAggregationRows(await aggregationRecord(resolveAlarmRecordTargetType(source), {
    columns: [{ column: 'id', alias: 'count', aggregation: 'COUNT' }],
    groupByTime: {
      column: 'alarmTime',
      alias: 'time',
      interval,
      format: `yyyy-MM-dd${clock}`,
      from: formatLocalDateTime(range.start, timeZone),
      to: formatLocalDateTime(range.end, timeZone),
    },
    filter: { terms: buildAlarmRecordTerms(range, state, level) },
  }))
  return rows
    .map(row => {
      const time = String(row.time || '')
      // The API uses the same local calendar for group keys and query bounds.
      const timestamp = parseDateTime(clock ? time : `${time} 00:00`, timeZone)
      return { time, timestamp, count: extractCount(row.count) }
    })
    .sort((left, right) => left.time.localeCompare(right.time))
}

type TrendPoint = { time: string; timestamp: number; count: number }

const mergeTrend = (trends: Partial<Record<AlarmRecordSource, TrendPoint[]>>) => {
  const buckets = new Map<string, TrendPoint & { bySource: Partial<Record<AlarmRecordSource, number>> }>()
  Object.entries(trends).forEach(([source, points]) => points?.forEach((point) => {
    const bucket = buckets.get(point.time) || { time: point.time, timestamp: point.timestamp, count: 0, bySource: {} }
    bucket.count += point.count
    bucket.bySource[source as AlarmRecordSource] = point.count
    buckets.set(point.time, bucket)
  }))
  return Array.from(buckets.values()).sort((left, right) => left.time.localeCompare(right.time))
}

const rankGroupColumns = (source: AlarmRecordSource, groupBy: AlarmRankGroup) => {
  if (groupBy === 'level') return [{ column: 'level', alias: 'key' }]
  if (source === 'iot' && groupBy === 'target') {
    return [{ column: 'targetId', alias: 'key' }, { column: 'targetName', alias: 'name' }]
  }
  if (source === 'vision' && groupBy === 'scene') return [{ column: 'bizType', alias: 'key' }]
  if (source === 'vision' && groupBy === 'algorithm') {
    return [{ column: 'bizId', alias: 'key' }, { column: 'bizType', alias: 'scene' }]
  }
  if (source === 'vision' && (groupBy === 'channel' || groupBy === 'target')) {
    return [{ column: 'sourceId', alias: 'key' }, { column: 'sourceName', alias: 'name' }]
  }
  throw inputError('ALARM_RANK_GROUP_UNSUPPORTED', 'rankGroupUnsupported', { source, groupBy })
}

export const alarmMetricsService = {
  overview: (args: Record<string, unknown>, _context?: unknown, call?: AiClientToolCall) => runAlarmTool<Record<string, unknown>>({}, async () => {
    const locale = call?.executionContext?.locale
    const source = resolveAlarmSource(args.source)
    const range = resolveDomainAgentTimeRange(args)
    const state = resolveAlarmState(args.state)
    const [level, levels] = await Promise.all([resolveAlarmLevel(args.level), queryAlarmLevelOptions()])
    const loaded = await loadAlarmSources(source, item => querySourceOverview(item, range, state, level, levels, locale), locale)
    const bySource = Object.values(loaded.data)
    const filters = { source, state, level: level?.level }
    if (loaded.warnings.length) {
      return createDomainAgentToolResult({
        domain: 'alarm', status: 'partial', timeRange: range, filters,
        summary: {}, data: { bySource }, warnings: loaded.warnings, supportsAbsenceClaim: false,
      })
    }
    const data = mergeOverview(bySource, levels)
    return createDomainAgentToolResult({
      domain: 'alarm',
      status: data.total ? undefined : 'empty',
      timeRange: range,
      filters,
      summary: { total: data.total, warning: data.warning, normal: data.normal, unknownState: data.unknownState },
      data,
      total: data.total,
      cardinality: createDomainAgentRecordSetCardinality({ returnedCount: data.total }),
      supportsAbsenceClaim: data.total === 0,
    })
  }),

  queryTrend: (args: Record<string, unknown>, _context?: unknown, call?: AiClientToolCall) => runAlarmTool<AggregationRow[]>([], async () => {
    const locale = call?.executionContext?.locale
    const source = resolveAlarmSource(args.source)
    const range = resolveDomainAgentTimeRange(args)
    const state = resolveAlarmState(args.state)
    const level = await resolveAlarmLevel(args.level)
    const { interval, bucketCount } = resolveTrendInterval(args, range)
    const loaded = await loadAlarmSources(source, item => querySourceTrend(item, range, interval, state, level, call?.environment?.timeZone), locale)
    const data = mergeTrend(loaded.data)
    const canSummarize = !loaded.warnings.length && data.length > 0
    const total = canSummarize ? data.reduce((sum, item) => sum + item.count, 0) : undefined
    const peak = canSummarize ? data.reduce((current, item) => item.count > current.count ? item : current) : undefined
    return createDomainAgentToolResult({
      domain: 'alarm',
      status: loaded.warnings.length ? 'partial' : data.length ? undefined : 'empty',
      timeRange: range,
      filters: { source, state, level: level?.level, interval },
      summary: { total, interval, bucketCount: data.length, requestedBucketCount: bucketCount, peak },
      data,
      cardinality: createDomainAgentAggregateCardinality({
        bucketCount: data.length,
        populatedBucketCount: data.length,
        measurementCount: data.length,
      }),
      warnings: loaded.warnings.length ? loaded.warnings : undefined,
      supportsAbsenceClaim: false,
    })
  }),

  queryRank: (args: Record<string, unknown>, _context?: unknown, call?: AiClientToolCall) => runAlarmTool<AggregationRow[]>([], async () => {
    const locale = call?.executionContext?.locale
    const source = resolveAlarmSource(args.source, { allowAll: false }) as AlarmRecordSource
    const range = resolveDomainAgentTimeRange(args)
    const groupBy = resolveDomainAgentEnum(args.groupBy, ALARM_RANK_GROUPS, { name: 'groupBy', defaultValue: 'target' })
    const limit = resolveDomainAgentInteger(args.limit, { name: 'limit', defaultValue: 10, min: 1, max: 20 })
    const levels = groupBy === 'level' ? await queryAlarmLevelOptions() : []
    const rows = unwrapAggregationRows(await aggregationRecord(resolveAlarmRecordTargetType(source), {
      columns: [{ column: 'id', alias: 'count', aggregation: 'COUNT' }],
      groupBy: rankGroupColumns(source, groupBy),
      filter: { terms: buildAlarmRecordTerms(range) },
    }))
    const data = rows.map(row => ({
      source: sourceValue(source, locale),
      id: String(row.key || ''),
      name: groupBy === 'level'
        ? levelValue(toNumber(row.key), levels).text
        : String(row.name || row.key || ''),
      level: groupBy === 'level' ? levelValue(toNumber(row.key), levels) : undefined,
      sceneId: groupBy === 'algorithm' ? String(row.scene || '') : undefined,
      count: extractCount(row.count),
    })).filter(item => item.id).sort((left, right) => right.count - left.count).slice(0, limit)
    return createDomainAgentToolResult({
      domain: 'alarm',
      status: data.length ? undefined : 'empty',
      timeRange: range,
      filters: { source, groupBy, limit },
      summary: { source: sourceValue(source, locale), groupBy, returned: data.length, requestedLimit: limit },
      data,
      ...createBoundedQueryEvidence(data.length, limit),
    })
  }),
}
