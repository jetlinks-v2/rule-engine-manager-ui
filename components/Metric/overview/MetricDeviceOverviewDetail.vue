<template>
  <div class="metric-overview-detail">
    <MetricDeviceOverviewOutputs v-if="secondaryOutputs.length" :context="context" :configuration="configuration" :template="template"
      :secondary-outputs="secondaryOutputs" :samples="samples" :settings="settings" focusable in-readings />
    <MetricCardContent v-if="history && chart" :context="context" :configuration="configuration" :template="template"
      :output="output" :value="samples?.[output.metricId]" :related-results="samples" :history="history" device-detail trend-only hide-empty-trend />
  </div>
</template>

<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { metricApi } from '../api'
import MetricCardContent from '../extensions/MetricCardContent.vue'
import MetricDeviceOverviewOutputs from './MetricDeviceOverviewOutputs.vue'
import type { DeviceMetricPreviewChart } from './deviceMetricPreview'
import { metricResultKey } from '../resultService'
import { metricHistoryRequest, type MetricHistoryState } from '../useMetricTrends'
import type { MetricConfig, MetricContext, MetricTemplate, MetricTemplateOutput, MetricValue } from '../types'

const props = defineProps<{ context: MetricContext; configuration: MetricConfig; template: MetricTemplate; output: MetricTemplateOutput;
  secondaryOutputs: MetricTemplateOutput[]; samples?: Record<string, MetricValue>; settings?: Record<string, unknown>; chart?: DeviceMetricPreviewChart; bounds: [number, number] }>()
const history = shallowRef<MetricHistoryState>()
const chartKey = computed(() => props.chart && metricResultKey(props.configuration, props.chart.output) + JSON.stringify(props.chart))

// Only the current chart/window may publish a response; leave the chart in place during a rolling refresh.
watch([chartKey, () => props.bounds], async ([key, bounds], previous, onCleanup) => {
  const current = props.chart
  if (!current) { history.value = undefined; return }
  const configId = props.configuration.id!
  const oldBounds = previous?.[1]
  const rolling = !!oldBounds && key === previous?.[0] && bounds[1] - bounds[0] === oldBounds[1] - oldBounds[0]
  const state: MetricHistoryState = { values: [], bounds, loading: !current.input, error: '', paging: true }
  if (current.input || !rolling || !history.value?.values.length) history.value = state
  if (current.input) return
  let valid = true
  onCleanup(() => { valid = false })
  try {
    const values = await metricApi.history(configId, { ...metricHistoryRequest([current.output], bounds, current.intervals), ...current.scope })
    if (valid) history.value = { ...state, values, loading: false }
  } catch {
    if (valid) history.value = { ...state, loading: false, error: 'historyFailed' }
  }
}, { immediate: true })
</script>

<style scoped>
.metric-overview-detail {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  gap: var(--space-2);
}
/* 只有历史图可见时才占位。 */
.metric-overview-detail :deep(.metric-card-content__trend) {
  min-height: 0;
}
@container metric-overview (min-width: 36rem) {
  /* 主副读数同排，曲线在下方保留完整时间轴。单输出仍让趋势与读数并排。 */
  .metric-overview-detail:has(> .metric-overview-outputs) {
    display: contents;
  }
  .metric-overview-detail :deep(.metric-card-content) {
    grid-column: 1 / -1;
  }
}
</style>
