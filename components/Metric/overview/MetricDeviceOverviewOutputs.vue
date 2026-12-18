<template>
  <div v-if="secondaryReadings.length" class="metric-overview-outputs" :class="{ 'is-flat': flat, 'in-readings': inReadings }">
    <div v-for="({ output: secondary, reading }) in secondaryReadings" :key="secondary.metricId" class="metric-overview-outputs__item">
      <MetricOutputLabel :label="metricOutputName(secondary, template) || t('unnamedOutput')" :hint="reading.hint" :focusable="focusable" :show-label-title="!inReadings" />
      <MetricValueView :value="samples?.[secondary.metricId]" :card-detail="reading.detail" :card-detail-color="reading.detailColor"
        :card-detail-hint="reading.detailHint" :result-facts="facts" :template="template" :output="secondary" :unit="secondary.unit"
        :current-source="{ context, configuration }" :settings="settings" :disabled="configuration.state === 'disabled'" hide-quality hide-feedback inline :wrap-reading="inReadings" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import MetricOutputLabel from '../MetricOutputLabel.vue'
import MetricValueView from '../MetricValue.vue'
import { metricMessages } from '../messages'
import { metricOutputName } from '../presentation'
import { metricCardReading, metricResultFacts } from '../resultSummary'
import type { MetricConfig, MetricContext, MetricTemplate, MetricTemplateOutput, MetricValue } from '../types'

const props = defineProps<{ context: MetricContext; configuration: MetricConfig; template: MetricTemplate;
  secondaryOutputs: MetricTemplateOutput[]; samples?: Record<string, MetricValue>; settings?: Record<string, unknown>; focusable?: boolean; flat?: boolean; inReadings?: boolean }>()
const { t, locale } = useI18n({ useScope: 'local', messages: metricMessages })
const facts = computed(() => metricResultFacts(props.template, props.samples))
const secondaryReadings = computed(() => props.secondaryOutputs.map(output => ({ output,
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
.metric-overview-outputs.in-readings { grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr)); }
.in-readings .metric-overview-outputs__item { display:flex; flex-wrap:wrap; align-items:baseline; align-content:center; justify-content:center; gap:var(--space-1,4px); padding:0; border:0; border-radius:0; text-align:center; background:transparent; }
.in-readings :deep(.metric-value--inline) { display:grid; justify-items:center; min-width:0; }
.in-readings :deep(.metric-value__main) { flex-wrap:wrap; align-items:baseline; justify-content:center; min-width:0; gap:var(--space-1,4px); }
.in-readings :deep(.metric-value__main > strong) { color:var(--jet-theme-text); font-size:var(--fs-14,14px); font-weight:500; line-height:1.4; font-variant-numeric:tabular-nums; }
.in-readings :deep(.metric-value__main > span) { min-width:0; color:var(--jet-theme-text-secondary); font-size:var(--fs-12,12px); }
.in-readings :deep(:is(.metric-output-label__text,.metric-value__main > strong,.metric-value__main > span,.metric-value__annotation)) { overflow:visible; overflow-wrap:anywhere; white-space:normal; }
</style>
