import { compareMetricPresentation } from '../featured'
import { cardTrendInput, cardTrendOutput } from '../extensions/cardTrend'
import { metricOutputPresentation } from '../outputPresentation'
import { metricStorageMode } from '../outputStorage'
import { metricDataTarget } from '../resultService'
import type { MetricConfig, MetricContext, MetricDataTarget, MetricTemplate, MetricTemplateOutput } from '../types'

export const deviceMetricPreviewSize = 5
export const personalDeviceMetricPreviewSize = 2

export function selectDeviceMetricPreview(configurations: readonly MetricConfig[], context: MetricContext, expanded: boolean, limit = deviceMetricPreviewSize) {
  // A device shows its calculated results, not definitions of calculations on its children.
  const ordered = configurations.filter(config => config.id && !(config.scope === 'children'
    && config.ownerType === context.ownerType && config.ownerId === context.ownerId)).sort(compareMetricPresentation)
  return { visible: expanded ? ordered : ordered.slice(0, limit), total: ordered.length }
}

export type DeviceMetricPreviewChart = { scope: MetricDataTarget; output: string } &
  ({ input: true } | { input: false; intervals: boolean })

export function deviceMetricPreviewChart(configuration: MetricConfig, context: MetricContext, template: MetricTemplate, output: MetricTemplateOutput): DeviceMetricPreviewChart | undefined {
  const scope = metricDataTarget(configuration, context)
  if (configuration.state !== 'enabled' || !scope || scope.targetId !== context.ownerId || scope.targetType !== context.ownerType) return
  const input = cardTrendInput(template, output)
  if (input) {
    // The result projection may hide mappings; the card resolves the authorized binding on demand.
    if (context.readCardInputHistory) return { input: true, scope, output: input.metricId }
    return
  }
  const trend = cardTrendOutput(template, output)
  const kind = metricOutputPresentation(trend, { template }).history
  if (metricStorageMode(trend) !== 'latest' && kind !== 'records') return { input: false, scope, output: trend.metricId, intervals: kind === 'interval' }
}
