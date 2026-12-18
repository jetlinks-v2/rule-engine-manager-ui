import type { MetricTemplate, MetricTemplateOutput } from '../types'

/** A template can chart a different output or the original mapped property. */
export function cardTrendOutput(template: MetricTemplate, primary: MetricTemplateOutput) {
  return template.outputs.find(output => output.metricId === primary.options?.cardTrendOutput) || primary
}

export function cardTrendInput(template: MetricTemplate, primary: MetricTemplateOutput): MetricTemplateOutput | undefined {
  const input = template.inputDefinitions?.find(item => item.id === primary.options?.cardTrendInput)
  if (input && typeof input.valueType?.type === 'string') return {
    metricId: input.id, label: input.name, valueType: input.valueType.type,
    unit: input.unit || (typeof input.valueType.unit === 'string' ? input.valueType.unit : undefined),
  }
}
