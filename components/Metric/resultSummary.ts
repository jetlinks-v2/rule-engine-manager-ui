import { i18nText } from '@jetlinks-web-core/components/I18n/text'
import { metricDurationText } from './presentation'
import { durationText } from './template/durationPresentation'
import { metricInputDisplayUnit } from './statisticPresentation'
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
  const renderWithValues = (pattern: unknown, outputFields: unknown, parameterFields: unknown, durationFields?: unknown,
    { result = value, declaration, ruleDurations, factFields, withUnits = false }: { result?: MetricValue; declaration?: MetricTemplateOutput; ruleDurations?: unknown; factFields?: unknown; withUnits?: boolean } = {}): string | undefined => {
    const format = language(pattern, locale)
    const fields = record(outputFields)
    const parameters = record(parameterFields)
    const durations = record(durationFields)
    const rules = record(ruleDurations)
    const factSources = record(factFields)
    const currentFacts = sameResult(result, facts) ? record(facts?.value) : undefined
    if (!format) return undefined
    const declaredOutput = (id: unknown) => template?.outputs.find(item => item.metricId === id)
    const matchingOutput = (id: unknown) => {
      const sibling = typeof id === 'string' ? outputs?.[id] : undefined
      return sibling && finite(sibling.value) && sameResult(result, sibling) ? { value: sibling.value, unit: sibling.unit } : undefined
    }
    const rendered = format.replace(/\{(\w+)\}/g, (placeholder, key) => {
      const parameterId = parameters?.[key]
      if (typeof parameterId === 'string') {
        const reading = record(result?.tags?.parameters)?.[parameterId]
        return usable(result) && finite(reading) ? new Intl.NumberFormat(locale).format(reading) : placeholder
      }
      const range = record(durations?.[key])
      if (range) {
        // Ordinary result reads omit execution parameters. A duration derived from two public,
        // same-evaluation timestamps remains aligned with the displayed result without exposing them.
        if (!t || declaredOutput(range.start)?.valueType !== 'date' || declaredOutput(range.end)?.valueType !== 'date') return placeholder
        const start = matchingOutput(range.start)?.value, end = matchingOutput(range.end)?.value
        return start !== undefined && end !== undefined && end >= start
          ? durationText(`PT${(end - start) / 1000}S`, t) : placeholder
      }
      const rule = record(rules?.[key])
      if (rule && t && (rule.field === 'dwell' || rule.field === 'recovery')) {
        // Temporal confirmation settings belong to the result's template rule, not the elapsed time.
        const duration = record(template?.definitions.find(item => item.id === rule.rule)?.temporalCondition)?.[rule.field]
        return typeof duration === 'string' && duration ? durationText(duration, t) : placeholder
      }
      const source = record(factSources?.[key])
      if (typeof source?.key === 'string') {
        const amount = currentFacts?.[source.key]
        const labels = record(source.labels)
        if (labels) return (typeof amount === 'string' || finite(amount) ? language(labels[amount], locale) : '') || placeholder
        if (!finite(amount)) return placeholder
        if (source.format === 'duration') return (t && metricDurationText(amount, 's', t)) || placeholder
        if (source.format === 'percent') return percent(amount, locale)
        const unit = typeof source.unitKey === 'string' ? currentFacts?.[source.unitKey] : undefined
        const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(amount)
        return typeof unit === 'string' && unit.trim() ? `${formatted} ${unit.trim()}` : formatted
      }
      if (key === 'summary' && declaration && currentFacts && t) {
        return metricResultSummary(declaration, result, facts, locale, t, false, false, template, true)?.detail || placeholder
      }
      const id = fields?.[key]
      const sibling = matchingOutput(id)
      if (!sibling) return placeholder
      const siblingDeclaration = declaredOutput(id)
      if (siblingDeclaration?.valueType === 'date') return new Date(sibling.value).toLocaleString(locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(sibling.value)
      const unit = withUnits && (sibling.unit || siblingDeclaration?.unit || (t && metricInputDisplayUnit(siblingDeclaration, template, t)))
      return (unit && t ? metricDurationText(sibling.value, unit, t) : undefined) ?? (unit ? `${formatted} ${unit}` : formatted)
    })
    return /\{\w+\}/.test(rendered) ? undefined : rendered
  }
  // Explanations follow the result's state and only interpolate evidence from that evaluation.
  const readingHint = (declaration: MetricTemplateOutput | undefined, result: MetricValue | undefined) => {
    const config = record(declaration?.options?.cardReading)
    const state = result?.value
    const note = usable(result) && (typeof state === 'number' || typeof state === 'string')
      ? record(config?.stateNotes)?.[state] : undefined
    const options = { result, declaration, ruleDurations: config?.noteRuleDurations, factFields: config?.noteFacts, withUnits: config?.noteUnits === true }
    const zeroSource = typeof config?.zeroOutput === 'string' ? outputs?.[config.zeroOutput] : undefined
    const summarizeDeductions = () => {
      const list = record(config?.noteDeductions)
      const evidence = sameResult(result, facts) ? record(facts?.value) : undefined
      if (!list || !evidence || !finite(result?.value) || !Array.isArray(list.items) || !list.items.length) return undefined
      const entries = list.items.map(record).map(item => ({ name: language(item?.name, locale), points: typeof item?.key === 'string' ? evidence[item.key] : undefined }))
      // Avoid implying a partial list is the entire score breakdown.
      if (entries.some(item => !item.name || !finite(item.points) || item.points < 0)) return undefined
      const line = language(list.line, locale)
      if (!line) return undefined
      const format = new Intl.NumberFormat(locale, { maximumSignificantDigits: 4 })
      const deductions = entries.flatMap(({ name, points }) => {
        if (!finite(points) || points <= 0) return []
        return [line.replace('{name}', name).replace('{points}', format.format(points))]
      })
      return deductions.length ? deductions.join(' · ') : language(list.none, locale) || undefined
    }
    const summary = config?.noteFromSummary === true && t
      ? metricResultSummary(declaration, result, facts, locale, t, false, false, template, true)?.fullDetail : undefined
    const stateNote = (Array.isArray(note) ? note : [note]).map(pattern =>
      renderWithValues(pattern, config?.noteOutputs, config?.noteParameters, undefined, options)).find(Boolean)
    return summarizeDeductions() ?? summary ?? stateNote
      ?? renderWithValues(config?.noteWithValues, config?.noteOutputs, config?.noteParameters, undefined, options)
      ?? ((zeroSource?.value === 0 && usable(zeroSource) && sameEvaluation(result, zeroSource) && language(config?.noteWhenZero, locale))
        || language(config?.note, locale) || language(declaration?.displayHint, locale) || undefined)
  }
  let hint = readingHint(output, value) || ''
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
  detail = renderWithValues(spec.detailWithValues, spec.detailOutputs, undefined, spec.detailDurations) ?? detail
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
        detailHint = (spec.levelHintFromOutput === true && readingHint(template?.outputs.find(item => item.metricId === spec.levelOutput), level))
          || language(spec.levelHint, locale) || undefined
        if (spec.levelIndicator !== false && (canColorMetricState(value) || unknownThisEvaluation) && canColorMetricState(level)) {
          detailColor = stateAppearance(level.value, labels).explicitColor
        }
        if (spec.levelFirst === true && canColorMetricState(level) && (unknownThisEvaluation || canColorMetricState(value))) {
          primaryState = { text: detail, color: detailColor, showValue: level.value !== 'unknown' && canColorMetricState(value) && finite(value?.value) }
        }
      }
    }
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
  parameters: Record<string, unknown> | undefined, now: number, locale: string, t: Translate, facts?: MetricValue) {
  const spec = record(record(output.options?.cardReading)?.countdown)
  if (!spec || typeof spec.output !== 'string') return
  const target = outputs?.[spec.output]
  const observed = value?.inputTimeEnd
  if (!sameEvaluation(value, target) || !canShowEstimatedCardReading(value, output) || !canShowEstimatedCardReading(target, output)
    || !finite(observed) || observed <= 0 || target?.inputTimeEnd !== observed || !finite(target.value)) return
  let validUntil: number
  if (spec.validUntilFromFacts === true) {
    // A newly opted-in card must not fall back to current configuration or a guessed deadline.
    if (!facts || !usable(facts) || !sameEvaluation(value, facts) || facts.inputTimeEnd !== observed || !finite(facts.value)) return
    validUntil = facts.value
  } else {
    if (typeof spec.validityParameter !== 'string') return
    const validity = record(value?.tags?.parameters)?.[spec.validityParameter] ?? parameters?.[spec.validityParameter] ?? spec.defaultValidity
    if (!finite(validity) || validity <= 0) return
    validUntil = observed + validity
  }
  if (!finite(validUntil) || validUntil <= observed || now >= validUntil || !finite(value?.evaluationTime) || target.value <= value.evaluationTime) return
  const seconds = Math.ceil((target.value - now) / 1000)
  const duration = seconds > 0 ? metricDurationText(seconds, 's', t) : undefined
  return duration ? language(spec.label, locale).replace('{duration}', duration) : language(spec.elapsedLabel, locale)
}

/** Match the evaluation boundary, not arrival order or today's device properties. */
export function metricResultSummary(
  output: MetricTemplateOutput | undefined, value: MetricValue | undefined, facts: MetricValue | undefined,
  locale: string, t: Translate, compact = false, omitInlineReading = false, template?: MetricTemplate, includeEvidence = false,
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
      const hasTime = (time: unknown): time is number => finite(time) && time > 0 && time <= value.evaluationTime!
      const message = state === 2 ? t('summaryFirstReportLate', { name: title }) : hasTime(seen)
        ? t('summaryReportingStoppedAt', { name: title, time: metricDateText(seen) }) : t('summaryReportingStopped', { name: title })
      if (!includeEvidence) return [message]
      const start = state === 2 && typeof spec.enabledAt === 'string' ? data[spec.enabledAt] : seen
      const offline = typeof spec.offlineAge === 'string' ? data[spec.offlineAge] : undefined
      const age = hasTime(start) ? (value.evaluationTime! - start) / 1000 : state === 3 && finite(offline) && offline > 0 ? offline : undefined
      const elapsed = metricDurationText(age, 's', t)
      return [elapsed ? `${message} (${elapsed})` : message]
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
    return [item.showThreshold || includeEvidence ? t('summaryReadingWithThreshold', { reading: formatted, threshold: quantity(threshold, unit) }) : formatted]
  })
  if (below) readings.push(t('summaryBelowThresholdStillActive'))
  return { detail: join(readings) }
}
