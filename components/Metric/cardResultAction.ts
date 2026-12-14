import type { MetricCardResult, MetricConfig, MetricContext, MetricReference, MetricTemplate, MetricTemplateOutput, MetricValue } from './types'
import { metricOutputName, metricValueText, resultTime } from './presentation'
import { stateLabel, stateLabels } from './stateIntervals'
import { metricValueSchema, schemaValueLabels } from './valueSemantics'
import { summaryMetricOutputs } from './extensions/presentationSettings'
import { metricVisibleOutputs } from './resultSummary'
import { outputId } from './service'

function cardResult(
  reference: MetricReference, output: MetricTemplateOutput,
  template: MetricTemplate | undefined, sample: MetricValue | undefined, name: string | undefined, locale: string,
): MetricCardResult {
  const declared = stateLabels(template, output.metricId)
  const labels = declared.length || !template ? declared : schemaValueLabels(metricValueSchema(template, output.metricId))
  const reading = sample?.value
  const label = labels.some(item => item.value === reading) ? stateLabel(reading, labels, locale) : undefined
  // Never convert a missing value to zero or treat data quality as an alarm condition.
  const value = label || (reading != null ? [metricValueText(reading), sample?.unit || output.unit].filter(Boolean).join(' ') : undefined)
  return { reference, name, outputName: metricOutputName(output, template), sample, value, time: sample && resultTime(sample) }
}

export function resolveMetricCardResultAction(
  resolve: NonNullable<MetricContext['cardResultAction']>, reference: MetricReference, output: MetricTemplateOutput,
  template: MetricTemplate | undefined, sample: MetricValue | undefined, name: string | undefined, locale: string,
  related?: { config: MetricConfig; samples?: Record<string, MetricValue> },
) {
  const result = cardResult(reference, output, template, sample, name, locale)
  if (!template || !related) return resolve(result)

  // Use the card's display order and the same result target for every candidate.
  const candidates = new Map([...summaryMetricOutputs(template, related.config), ...metricVisibleOutputs(template)]
    .map(output => [outputId(output), output] as const))
  candidates.delete(reference.outputId)
  result.relatedOutputs = [...candidates].map(([id, output]) =>
    cardResult({ ...reference, outputId: id }, output, template, related.samples?.[id], name, locale))
  return resolve(result)
}
