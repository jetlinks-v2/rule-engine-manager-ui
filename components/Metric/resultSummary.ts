import { i18nText } from '@jetlinks-web-core/components/I18n/text'
import { metricDurationText } from './presentation'
import { metricDateText } from './time'
import { canColorMetricState, stateAppearance, stateLabel } from './stateIntervals'
import { metricRuleStateLabels } from './valueSemantics'
import type { MetricTemplate, MetricTemplateOutput, MetricValue } from './types'

const record = (value: unknown): Record<string, unknown> | undefined => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const usable = (value?: MetricValue) => value && value.status !== 'invalid' && value.status !== 'fallback'
  && value.quality?.valid !== false && !value.quality?.stale && !value.quality?.estimated

// Opt in only for current estimates, not arbitrary fallback values or stale readings.
export function canShowEstimatedCardReading(value: MetricValue | undefined, output: MetricTemplateOutput | undefined): boolean {
  return record(output?.options?.cardReading)?.showEstimated === true && value?.value != null && value.status !== 'invalid' && value.reason === 'estimatedInput'
    && value.quality?.estimated === true && value.quality.valid !== false && !value.quality.stale
}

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

function sameEvaluation(value?: MetricValue, other?: MetricValue): boolean {
  return Boolean(value && other && finite(value.evaluationTime) && value.evaluationTime > 0
    && value.evaluationTime === other.evaluationTime
    && (!value.dataVersion || !other.dataVersion || value.dataVersion === other.dataVersion)
    && (!value.thingId || !other.thingId || value.thingId === other.thingId)
    && (!value.thingType || !other.thingType || value.thingType === other.thingType))
}

function sameResult(value?: MetricValue, other?: MetricValue): boolean {
  return Boolean(usable(value) && usable(other) && sameEvaluation(value, other))
}

const language = (value: unknown, locale: string) => {
  const messages = record(value)
  if (!messages || typeof messages.zh !== 'string') return ''
  const translations = Object.fromEntries(Object.entries(messages).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
  return i18nText(messages.zh, translations, locale)
}
const percent = (amount: number, locale: string) => `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(amount)}%`

interface MetricCardReading {
  hint?: string
  detail?: string
  detailColor?: string
  detailHint?: string
  primaryState?: { text: string; color?: string; showValue: boolean }
  observation?: { label: string; value: number; unit?: string }
}

export function metricCardReading(
  output: MetricTemplateOutput | undefined, value: MetricValue | undefined, facts: MetricValue | undefined,
  template: MetricTemplate | undefined, outputs: Record<string, MetricValue> | undefined, locale: string, t?: Translate,
): MetricCardReading {
  const spec = record(output?.options?.cardReading)
  const displayHint = language(output?.displayHint, locale)
  if (!spec) return displayHint ? { hint: displayHint } : {}
  const data = sameResult(value, facts) ? record(facts?.value) : undefined
  let hint = language(spec.note, locale) || displayHint
  let detail: string | undefined
  let detailColor: string | undefined
  let detailHint: string | undefined
  let primaryState: MetricCardReading['primaryState']
  if (typeof spec.detailOutput === 'string') {
    const sibling = outputs?.[spec.detailOutput]
    const declaration = template?.outputs.find(item => item.metricId === spec.detailOutput)
    const current = (item?: MetricValue) => usable(item) || canShowEstimatedCardReading(item, output)
    const label = language(spec.detailLabel, locale)
    // Composite outputs derived from the same calculation may have no single observation time.
    // This is explicit so observation-based cards still require both timestamps by default.
    const aligned = spec.detailMatch === 'evaluation' ||
      finite(value?.inputTimeEnd) && value.inputTimeEnd > 0 && value.inputTimeEnd === sibling?.inputTimeEnd
    if (label && declaration && current(value) && current(sibling) && sameEvaluation(value, sibling)
      && aligned && finite(sibling?.value)) {
      const unit = sibling.unit || declaration.unit
      const digits = finite(spec.detailDecimals) && Number.isInteger(spec.detailDecimals) && spec.detailDecimals >= 0 && spec.detailDecimals <= 8 ? spec.detailDecimals : undefined
      const amount = (digits === undefined && t ? metricDurationText(sibling.value, unit, t) : undefined) ??
        `${new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits ?? 2 }).format(sibling.value)}${unit ? ` ${unit}` : ''}`
      detail = `${label} ${amount}`
    }
  }
  const observationLabel = language(spec.observationLabel, locale)
  // 只拼接同一轮、同一观测时刻的事实，不能把当前属性值套到旧结论上。
  const observation = observationLabel && sameEvaluation(value, facts)
    && canColorMetricState(value) && canColorMetricState(facts) && finite(facts?.value)
    && finite(value?.inputTimeEnd) && value.inputTimeEnd > 0 && value.inputTimeEnd === facts.inputTimeEnd
    ? { label: observationLabel, value: facts.value, unit: facts.unit } : undefined
  if (typeof spec.levelOutput === 'string') {
    const level = outputs?.[spec.levelOutput]
    const unknownThisEvaluation = level?.value === 'unknown' && sameEvaluation(value, level) && usable(level)
    if (level && (sameResult(value, level) || unknownThisEvaluation)) {
      const labels = metricRuleStateLabels(template, spec.levelOutput)
      if (labels.some(item => item.value === level.value)) {
        detail = stateLabel(level.value, labels, locale)
        detailHint = language(spec.levelHint, locale) || undefined
        if ((canColorMetricState(value) || unknownThisEvaluation) && canColorMetricState(level)) {
          detailColor = stateAppearance(level.value, labels).explicitColor
        }
        if (spec.levelFirst === true && canColorMetricState(level) && (unknownThisEvaluation || canColorMetricState(value))) {
          primaryState = { text: detail, color: detailColor, showValue: level.value !== 'unknown' && canColorMetricState(value) && finite(value?.value) }
        }
      }
    }
  }
  const noteWithValues = language(spec.noteWithValues, locale)
  const zeroSource = typeof spec.zeroOutput === 'string' ? outputs?.[spec.zeroOutput] : undefined
  if (zeroSource?.value === 0 && usable(zeroSource) && sameEvaluation(value, zeroSource)) {
    hint = language(spec.noteWhenZero, locale) || hint
  }
  const fields = record(spec.noteOutputs)
  const parameters = record(spec.noteParameters)
  if (noteWithValues && fields) {
    const rendered = noteWithValues.replace(/\{(\w+)\}/g, (placeholder, key) => {
      const parameter = parameters?.[key]
      if (typeof parameter === 'string') {
        const reading = record(value?.tags?.parameters)?.[parameter]
        return usable(value) && finite(reading) ? new Intl.NumberFormat(locale).format(reading) : placeholder
      }
      const id = fields[key]
      const sibling = typeof id === 'string' ? outputs?.[id] : undefined
      if (!sameResult(value, sibling) || !finite(sibling?.value)) return placeholder
      const outputType = template?.outputs.find(item => item.metricId === id)?.valueType
      return outputType === 'date' ? new Date(sibling.value).toLocaleString(locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
        : new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(sibling.value)
    })
    if (!/\{\w+\}/.test(rendered)) hint = rendered
  }
  if (typeof spec.percent === 'string' && Array.isArray(spec.states) && spec.states.includes(value?.value)) {
    const reading = data?.[spec.percent]
    if (finite(reading) && reading >= 0 && reading <= 100) {
      detail = percent(reading, locale)
      detailColor = undefined
    }
  }
  if (typeof spec.threshold === 'string') {
    const threshold = data?.[spec.threshold]
    const noteWithThreshold = language(spec.noteWithThreshold, locale)
    if (finite(threshold) && threshold >= 0 && threshold <= 100 && noteWithThreshold) hint = noteWithThreshold.replace('{threshold}', percent(threshold, locale))
  }
  return { hint, detail, ...(primaryState ? { primaryState } : {}), ...(observation ? { observation } : {}), ...(detailColor ? { detailColor } : {}), ...(detailHint ? { detailHint } : {}) }
}

/** Display time only. An elapsed or expired prediction never changes the server's risk state. */
export function metricCardCountdown(output: MetricTemplateOutput, value: MetricValue | undefined, outputs: Record<string, MetricValue> | undefined,
  parameters: Record<string, unknown> | undefined, now: number, locale: string, t: Translate) {
  const spec = record(record(output.options?.cardReading)?.countdown)
  if (!spec || typeof spec.output !== 'string' || typeof spec.validityParameter !== 'string') return
  const target = outputs?.[spec.output]
  const observed = value?.inputTimeEnd
  if (!sameEvaluation(value, target) || !canShowEstimatedCardReading(value, output) || !canShowEstimatedCardReading(target, output)
    || !finite(observed) || observed <= 0 || target?.inputTimeEnd !== observed || !finite(target.value)) return
  const validity = record(value?.tags?.parameters)?.[spec.validityParameter] ?? parameters?.[spec.validityParameter] ?? spec.defaultValidity
  if (!finite(validity) || validity <= 0 || now >= observed + validity || !finite(value?.evaluationTime) || target.value <= value.evaluationTime) return
  const seconds = Math.ceil((target.value - now) / 1000)
  const duration = seconds > 0 ? metricDurationText(seconds, 's', t) : undefined
  return duration ? language(spec.label, locale).replace('{duration}', duration) : language(spec.elapsedLabel, locale)
}

/** Match the evaluation boundary, not arrival order or today's device properties. */
export function metricResultSummary(
  output: MetricTemplateOutput | undefined, value: MetricValue | undefined, facts: MetricValue | undefined,
  locale: string, t: Translate, compact = false, omitInlineReading = false, template?: MetricTemplate,
): { text?: string; detail?: string; fullDetail?: string } | undefined {
  const spec = record(output?.options?.resultSummary)
  // 卡片缺少可配对的连接状态时不退回含糊的裸时长；历史详情仍可读取原数值。
  const fallback = spec?.kind === 'connectionDuration' && compact ? { text: '—' } : undefined
  if (!spec || !value || !facts || !sameResult(value, facts)) return fallback
  const data = record(facts.value)
  if (!data) return fallback
  if (spec.kind === 'connectionDuration' && typeof spec.state === 'string') {
    const state = data[spec.state]
    const duration = metricDurationText(value.value, 's', t)
    if ((state !== 1 && state !== 0) || duration === undefined) return fallback
    // Use the paired state, not a threshold on the displayed duration.
    const color = canColorMetricState(value) && canColorMetricState(facts) && typeof spec.stateOutput === 'string' ? stateAppearance(state, metricRuleStateLabels(template, spec.stateOutput)).explicitColor : undefined
    return { text: t(state === 1 ? 'summaryConnectedFor' : 'summaryDisconnectedFor', { duration }), ...(color ? { color } : {}) }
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
    if (finite(threshold)) below ||= amount < threshold
    if (omitInlineReading && record(output?.options?.cardReading)?.percent === item.key) return []
    if (!finite(threshold)) return [formatted]
    return [item.showThreshold ? t('summaryReadingWithThreshold', { reading: formatted, threshold: quantity(threshold, unit) }) : formatted]
  })
  if (below) readings.push(t('summaryBelowThresholdStillActive'))
  return { detail: join(readings) }
}
