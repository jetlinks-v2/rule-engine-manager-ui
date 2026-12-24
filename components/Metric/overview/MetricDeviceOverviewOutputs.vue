<template>
  <div v-if="secondaryReadings.length" class="metric-overview-outputs" :class="{ 'is-flat': flat, 'in-readings': inReadings }">
    <div v-for="({ output: secondary, reading, time }) in secondaryReadings" :key="secondary.metricId" class="metric-overview-outputs__item">
      <MetricOutputLabel :label="metricOutputName(secondary, template) || t('unnamedOutput')" :hint="reading.hint" :focusable="focusable" :show-label-title="!inReadings" />
      <MetricValueView :value="samples?.[secondary.metricId]" :card-detail="reading.detail" :card-detail-color="reading.detailColor"
        :card-detail-hint="reading.detailHint" :result-facts="facts" :template="template" :output="secondary" :unit="secondary.unit"
        :current-source="{ context, configuration }" :settings="settings" :disabled="configuration.state === 'disabled'" hide-quality hide-feedback inline :overview="inReadings" :wrap-reading="inReadings" />
      <a-tooltip v-if="time" :title="time.full" :trigger="['hover', 'focus']">
        <time :datetime="time.iso" tabindex="0">{{ t(time.label) }} {{ time.short }}</time>
      </a-tooltip>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import MetricOutputLabel from '../MetricOutputLabel.vue'
import MetricValueView from '../MetricValue.vue'
import { metricMessages } from '../messages'
import { metricOutputName, metricReadingTime } from '../presentation'
import { metricCardReading, metricResultFacts } from '../resultSummary'
import type { MetricConfig, MetricContext, MetricTemplate, MetricTemplateOutput, MetricValue } from '../types'

const props = defineProps<{ context: MetricContext; configuration: MetricConfig; template: MetricTemplate;
  secondaryOutputs: MetricTemplateOutput[]; samples?: Record<string, MetricValue>; settings?: Record<string, unknown>; focusable?: boolean; flat?: boolean; inReadings?: boolean }>()
const { t, locale } = useI18n({ useScope: 'local', messages: metricMessages })
const facts = computed(() => metricResultFacts(props.template, props.samples))
const secondaryReadings = computed(() => props.secondaryOutputs.map(output => ({ output,
  time: metricReadingTime(props.samples?.[output.metricId], String(locale.value)),
  reading: metricCardReading(output, props.samples?.[output.metricId], facts.value, props.template, props.samples, String(locale.value), t) })))
</script>

<style scoped>
.metric-overview-outputs { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr)); gap:var(--space-2,8px); }
.metric-overview-outputs__item { display:grid; gap:var(--space-1,4px); min-width:0; padding:var(--space-2,8px); border:1px solid var(--jet-theme-border-secondary); border-radius:var(--border-radius,6px); background:var(--jet-theme-bg-container); }
.metric-overview-outputs__item > .metric-output-label { color:var(--jet-theme-text-secondary); font-size:var(--fs-12,12px); }
.metric-overview-outputs.is-flat { column-gap:var(--space-4,16px); }
.is-flat .metric-overview-outputs__item { display:flex; flex-wrap:wrap; align-items:baseline; gap:var(--space-1,4px) var(--space-2,8px); padding:0; border:0; border-radius:0; background:transparent; }
.is-flat :deep(.metric-value--inline),.is-flat :deep(.metric-value__main) { justify-content:flex-start; min-width:0; max-width:100%; overflow-wrap:anywhere; }
.is-flat :deep(.metric-value__main strong) { max-width:100%; }
.in-readings .metric-overview-outputs__item {
  min-width: 0;
  align-content: start;
  gap: var(--space-1);
  padding: 0;
  border: 0;
  background: transparent;
}
.in-readings time {
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
}
.in-readings :deep(.metric-value--inline) {
  min-height: var(--space-7);
  justify-content: flex-start;
}
.in-readings :deep(.metric-value__main) {
  justify-content: flex-start;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.in-readings :deep(.metric-value__main > strong) {
  font-size: var(--fs-14);
  font-weight: 600;
}
.in-readings :deep(:is(.metric-output-label__text, .metric-value__main > strong, .metric-value__main > span)) {
  max-inline-size: 100%;
  overflow: visible;
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
