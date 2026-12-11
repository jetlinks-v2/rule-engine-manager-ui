import { i18nText } from '@jetlinks-web-core/components/I18n/text'
import { metricDurationText } from './presentation'
import { metricDateText } from './time'
import type { MetricTemplate, MetricTemplateOutput, MetricValue } from './types'

const record = (value: unknown): Record<string, unknown> | undefined => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const usable = (value?: MetricValue) => value && value.status !== 'invalid' && value.status !== 'fallback'
  && value.quality?.valid !== false && !value.quality?.stale

type Translate = (key: string, values?: Record<string, number | string>) => string

export function metricFactsOutputId(template?: MetricTemplate): string | undefined {
  const id = template?.options?.presentation?.settings?.resultFactsOutput
  return typeof id === 'string' && id ? id : undefined
}

/** The companion is a latest-only display payload, not a selectable business output. */
export function metricVisibleOutputs(template?: MetricTemplate): MetricTemplateOutput[] {
  const id = metricFactsOutputId(template)
  return id ? template!.outputs.filter(output => output.metricId !== id) : template?.outputs || []
}

export function metricResultFacts(template: MetricTemplate | undefined, outputs?: Record<string, MetricValue>): MetricValue | undefined {
  const id = metricFactsOutputId(template)
  return id ? outputs?.[id] : undefined
}

/** Match the evaluation boundary, not arrival order or today's device properties. */
export function metricResultSummary(
  output: MetricTemplateOutput | undefined, value: MetricValue | undefined, facts: MetricValue | undefined,
  locale: string, t: Translate, compact = false,
): { text?: string; detail?: string; fullDetail?: string } | undefined {
  const spec = record(output?.options?.resultSummary)
  // 卡片缺少可配对的连接状态时不退回含糊的裸时长；历史详情仍可读取原数值。
  const fallback = spec?.kind === 'connectionDuration' && compact ? { text: '—' } : undefined
  if (!spec || !value || !facts || !usable(value) || !usable(facts) || !finite(value.evaluationTime) || value.evaluationTime <= 0
    || value.evaluationTime !== facts.evaluationTime
    || (value.thingId && facts.thingId && value.thingId !== facts.thingId)) return fallback
  if (spec.kind !== 'coverage' && (value.quality?.estimated || facts.quality?.estimated)) return fallback
  const data = record(facts.value)
  if (!data) return fallback
  if (spec.kind === 'coverage' && typeof spec.unknown === 'string') {
    const amount = data[spec.unknown]
    if (!finite(amount) || amount <= 0) return
    const duration = metricDurationText(amount, 's', t)
    return duration === undefined ? undefined : { detail: t('summaryCoverageGap', { duration }) }
  }
  if (spec.kind === 'connectionDuration' && typeof spec.state === 'string') {
    const state = data[spec.state]
    const duration = metricDurationText(value.value, 's', t)
    return (state === 1 || state === 0) && duration !== undefined
      ? { text: t(state === 1 ? 'summaryConnectedFor' : 'summaryDisconnectedFor', { duration }) }
      : fallback
  }
  const name = (value: unknown) => {
    const names = record(value)
    if (!names || typeof names.zh !== 'string') return ''
    const translations = Object.fromEntries(Object.entries(names).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
    return i18nText(names.zh, translations, locale)
  }
  const join = (parts: string[]) => parts.length ? parts.join(' · ') : undefined
  if (spec.kind === 'reporting' && Array.isArray(spec.sources) && (value.value === 2 || value.value === 3)) {
    const parts = spec.sources.flatMap(source => {
      if (!source || typeof source.state !== 'string' || typeof source.last !== 'string') return []
      const state = data[source.state], title = name(source.name), seen = data[source.last]
      if (!title || (state !== 2 && state !== 3)) return []
      return [state === 2 ? t('summaryFirstReportLate', { name: title }) : finite(seen) && seen > 0 && seen <= value.evaluationTime!
        ? t('summaryReportingStoppedAt', { name: title, time: metricDateText(seen) }) : t('summaryReportingStopped', { name: title })]
    })
    const shown = compact && parts.length > 2 ? [...parts.slice(0, 2), t('summaryMoreSources', { count: parts.length - 2 })] : parts
    return { detail: join(shown), fullDetail: join(parts) }
  }
  if (spec.kind !== 'readings' || !Array.isArray(spec.readings)) return
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const quantity = (amount: number, unit: string) => `${format.format(amount)}${unit === '%' ? '%' : unit ? ` ${unit}` : ''}`
  let below = false
  const readings = spec.readings.flatMap(item => {
    if (!item || !Array.isArray(item.states) || !item.states.includes(value.value) || typeof item.key !== 'string') return []
    const amount = data[item.key], title = name(item.name), unit = typeof item.unit === 'string' ? item.unit : ''
    if (!finite(amount) || !title) return []
    const threshold = typeof item.threshold === 'string' ? data[item.threshold] : undefined
    const formatted = `${title} ${quantity(amount, unit)}`
    if (!finite(threshold)) return [formatted]
    below ||= amount < threshold
    return [item.showThreshold ? t('summaryReadingWithThreshold', { reading: formatted, threshold: quantity(threshold, unit) }) : formatted]
  })
  if (below) readings.push(t('summaryBelowThresholdStillActive'))
  return { detail: join(readings) }
}
