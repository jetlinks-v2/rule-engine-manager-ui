<template>
  <section v-if="!hideWhenEmpty || previews.some(item => !item.inaccessible)" class="metric-device-overview is-standalone" data-device-metric-preview :aria-label="t('previewMetrics')">
    <header v-if="!hideHeading || $slots.actions || showRefresh" class="metric-device-overview__header">
      <div v-if="!hideHeading" class="metric-device-overview__heading">
        <h3><AIcon type="DashboardOutlined" aria-hidden="true" />{{ t('previewMetrics') }}</h3>
        <span v-if="!loading && !error && selection.total > 1" class="metric-device-overview__count">{{ totalLabel }}</span>
      </div>
      <div v-if="showRefresh || $slots.actions" class="metric-device-overview__actions">
        <MetricTimeRange v-if="previews.length" v-model:range="range" compact hide-label presets-only />
        <a-button v-if="showRefresh" type="text" size="small" :aria-label="t('refresh')" :title="t('refresh')"
          :loading="refreshing" :disabled="loading || changing" @click="refreshNow"><AIcon type="ReloadOutlined" /></a-button>
        <slot name="actions" />
      </div>
    </header>
    <p v-if="error" class="metric-device-overview__message" role="alert">{{ t('previewFailed') }}</p>
    <a-spin v-else-if="loading" class="metric-device-overview__state" size="small" />
    <p v-else-if="!previews.length" class="metric-device-overview__message">{{ t('previewEmpty') }}</p>
    <template v-else>
      <ul :id="listId" class="metric-device-overview__list">
        <li v-for="item in previews" :key="item.id" class="metric-device-overview__item">
          <div v-if="item.outputLabel && item.title !== item.outputLabel && duplicateLabels.has(item.outputLabel)"
            class="metric-device-overview__source">{{ item.title }}</div>
          <div class="metric-device-overview__reading-row" :class="{ 'has-result': item.value }">
            <h4 class="metric-device-overview__item-name">
              <span v-if="!item.inaccessible && metricFeatured(item.configuration)" class="metric-device-overview__star" role="img" :aria-label="t('featuredMetric')" :title="t('featuredMetric')">★</span>
              <MetricOutputLabel :label="item.outputLabel || item.title" :hint="item.outputHint" focusable :show-label-title="false" />
            </h4>
            <div class="metric-device-overview__primary-reading">
              <div class="metric-device-overview__reading">
                <p v-if="item.inaccessible" class="metric-device-overview__message">{{ t('noAccess') }}</p>
                <p v-else-if="item.blocked" class="metric-device-overview__message">{{ t('readFailed') }}</p>
                <MetricCardContent v-else-if="item.template && item.output" :context="context" :configuration="item.configuration"
                  :template="item.template" :output="item.output" :value="item.value" :related-results="item.samples"
                  :result-facts="item.facts" :runtime="runtimes[item.id]" device-detail overview hide-overview-label wrap-reading>
                  <template v-if="item.diagnosis" #result-action>
                    <MetricCardResultButton :action="item.diagnosis" :output-name="item.title" button-type="link" />
                  </template>
                </MetricCardContent>
                <p v-else class="metric-device-overview__message">{{ t('previewWaiting') }}</p>
              </div>
              <MetricCardResultButton v-if="item.diagnosis && (item.blocked || !item.template || !item.output)" :action="item.diagnosis" :output-name="item.title" button-type="link" />
            </div>
            <a-tooltip v-if="item.time" :title="item.time.full" :trigger="['hover', 'focus']">
              <time class="metric-device-overview__time" :datetime="item.time.iso" tabindex="0">{{ t(item.time.label) }} {{ item.time.short }}</time>
            </a-tooltip>
          </div>
          <MetricDeviceOverviewDetail v-if="item.template && item.output && item.hasDetail"
            class="metric-device-overview__detail" :context="context" :configuration="item.configuration"
            :template="item.template" :output="item.output" :secondary-outputs="item.secondaryOutputs" :samples="item.samples" :settings="item.settings"
            :chart="item.chart" :bounds="historyBounds" />
        </li>
      </ul>
      <footer v-if="canExpand" class="metric-device-overview__footer">
        <a-button type="text" size="small" :aria-controls="listId" :aria-expanded="expanded" :loading="changing" @click="toggleExpanded">
          <span class="metric-device-overview__toggle">
            {{ disclosureLabel }}
            <AIcon :type="expanded ? 'UpOutlined' : 'DownOutlined'" aria-hidden="true" />
          </span>
        </a-button>
      </footer>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { metricFeatured } from '../featured'
import { metricMessages } from '../messages'
import { useMetricPanel } from '../useMetricPanel'
import { localizedTemplate } from '../template/text'
import { metricTemplateWithStorage } from '../outputStorage'
import { metricOutputName, metricReadingTime } from '../presentation'
import { metricCardReading, metricResultFacts } from '../resultSummary'
import { metricDataTarget } from '../resultService'
import { resolveMetricCardResultAction } from '../cardResultAction'
import MetricCardContent from '../extensions/MetricCardContent.vue'
import MetricCardResultButton from '../MetricCardResultButton.vue'
import MetricOutputLabel from '../MetricOutputLabel.vue'
import MetricTimeRange from '../MetricTimeRange.vue'
import { useMetricOverviewRefresh } from './useMetricOverviewRefresh'
import MetricDeviceOverviewDetail from './MetricDeviceOverviewDetail.vue'
import type { MetricContext } from '../types'
import { deviceMetricPreviewChart, personalDeviceMetricPreviewSize, selectDeviceMetricPreview } from './deviceMetricPreview'

const props = defineProps<{ deviceId: string; hideHeading?: boolean; previewLimit?: number; hideWhenEmpty?: boolean; cardResultAction?: MetricContext['cardResultAction']; readCardInputHistory?: MetricContext['readCardInputHistory'] }>()
const { t, locale } = useI18n({ useScope: 'local', messages: metricMessages })
const listId = useId()
const context = computed<MetricContext>(() => ({ ownerType: 'device', ownerId: props.deviceId, editable: false,
  cardPresentation: 'device-detail', cardResultAction: props.cardResultAction, readCardInputHistory: props.readCardInputHistory }))
const expanded = ref(false)
const changing = ref(false)
const previewLimit = computed(() => props.previewLimit ?? personalDeviceMetricPreviewSize)
// Refresh snapshots at the overview cadence; do not open the live subscriptions used on the metrics page.
const { configurations, availableConfigurations, templates, cardGroups, outputs, runtimes, loading, error, itemErrors,
  inaccessibleIds, latestErrors, refreshQueued } = useMetricPanel(context, undefined, undefined, undefined,
  configs => selectDeviceMetricPreview(configs, context.value, expanded.value, previewLimit.value).visible, 'manual')
const selection = computed(() => selectDeviceMetricPreview(availableConfigurations.value, context.value, expanded.value, previewLimit.value))
const totalLabel = computed(() => t('previewTotal', { count: selection.value.total }))
const canExpand = computed(() => !loading.value && !error.value && selection.value.total > previewLimit.value)
const disclosureLabel = computed(() => expanded.value ? t('previewCollapse') : t('previewExpandAll'))
const previews = computed(() => {
  const groups = new Map(cardGroups.value.map(card => [card.reference.configId, card]))
  // Keep the displayed configuration and its results from the same loaded snapshot.
  const visible = expanded.value ? configurations.value : configurations.value.slice(0, previewLimit.value)
  return visible.map(configuration => {
    const id = configuration.id!
    const group = groups.get(id)
    const template = templates.value[id] && metricTemplateWithStorage(localizedTemplate(templates.value[id], String(locale.value)), configuration.outputStorage ?? undefined)
    const output = template?.outputs.find(output => output.metricId === group?.output.metricId)
    const secondaryOutputs = group?.secondary.flatMap(card => template?.outputs.filter(output => output.metricId === card.output.metricId) || []) ?? []
    const inaccessible = inaccessibleIds.value.includes(id)
    const title = inaccessible ? t('previewMetrics') : configuration.name || template?.name || t('unnamedConfiguration')
    const blocked = !!(itemErrors.value[id] || latestErrors.value[id])
    const chart = !blocked && !inaccessible && template && output ? deviceMetricPreviewChart(configuration, context.value, template, output) : undefined
    const hasDetail = !blocked && !inaccessible && !!(chart || secondaryOutputs.length)
    const samples = configuration.state === 'disabled' || inaccessible || blocked ? undefined : outputs.value[id]
    const value = output && samples?.[output.metricId]
    const facts = metricResultFacts(template, samples)
    const outputLabel = !blocked && !inaccessible && output ? metricOutputName(output, template) : undefined
    const outputHint = outputLabel && output ? metricCardReading(output, value, facts, template, samples, String(locale.value), t).hint : undefined
    const target = metricDataTarget(configuration, context.value)
    const resolve = props.cardResultAction
    const diagnosis = !inaccessible && resolve && target
      ? output ? resolveMetricCardResultAction(resolve, { configId: id, outputId: output.metricId, ...target }, output,
        template, value, title, String(locale.value), { config: configuration, samples })
        : resolve({ reference: { configId: id, outputId: '', ...target }, name: title })
      : undefined
    return { id, configuration, template, output, title, value, samples, inaccessible, blocked, facts, outputLabel, outputHint, time: metricReadingTime(value, String(locale.value)), diagnosis, chart, hasDetail, secondaryOutputs, settings: group?.settings }
  })
})

// 只有同名的可见读数需要用配置名区分。
const duplicateLabels = computed(() => {
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const item of previews.value) {
    const outputLabel = item.outputLabel || item.title
    if (seen.has(outputLabel)) repeated.add(outputLabel)
    seen.add(outputLabel)
  }
  return repeated
})

const showRefresh = computed(() => !!error.value || previews.value.some(item => !item.inaccessible))
const range = ref(3_600_000)
const initialEnd = Date.now()
const historyBounds = shallowRef<[number, number]>([initialEnd - range.value, initialEnd])
function moveHistoryWindow() {
  const end = Date.now()
  historyBounds.value = [end - range.value, end]
}
watch(range, moveHistoryWindow)
const { refreshing, refreshNow } = useMetricOverviewRefresh(async () => {
  await refreshQueued()
  moveHistoryWindow()
}, () => !loading.value && !changing.value)

watch(() => props.deviceId, () => { expanded.value = false; moveHistoryWindow() })

async function toggleExpanded() {
  if (changing.value || !canExpand.value) return
  if (expanded.value) { expanded.value = false; return }
  changing.value = true
  expanded.value = true
  try { await refreshQueued() } finally { changing.value = false }
}
</script>

<style scoped>
.metric-device-overview {
  display: grid;
  container: metric-overview / inline-size;
  min-width: 0;
  gap: var(--space-2);
}
.metric-device-overview__header,
.metric-device-overview__heading,
.metric-device-overview__heading h3,
.metric-device-overview__actions,
.metric-device-overview__primary-reading,
.metric-device-overview__toggle {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.metric-device-overview__header {
  justify-content: space-between;
}
.metric-device-overview__heading h3 {
  margin: 0;
  font-size: var(--fs-14);
  font-weight: 600;
}
.metric-device-overview__actions {
  gap: var(--space-1);
  margin-inline-start: auto;
}
.metric-device-overview__count,
.metric-device-overview__source,
.metric-device-overview__time,
.metric-device-overview__message {
  margin: 0;
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
}
.metric-device-overview__count {
  padding-inline: var(--space-2);
  border-radius: var(--r-pill);
  background: var(--bg-hover);
}
.metric-device-overview__list {
  list-style: none;
  margin: 0;
  padding: 0;
  min-width: 0;
}
.metric-device-overview__item {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--space-3) var(--space-4);
  padding-block: var(--space-3);
  overflow-wrap: anywhere;
}
.metric-device-overview__item:last-child {
  padding-block-end: var(--space-1);
}
.metric-device-overview__item + .metric-device-overview__item {
  border-top: 1px solid var(--line);
}
.metric-device-overview__source {
  grid-column: 1 / -1;
  font-weight: 500;
}
.metric-device-overview__item-name {
  display: flex;
  align-items: baseline;
  gap: var(--space-1);
  margin: 0;
  color: var(--text-color);
  font-size: var(--fs-14);
  font-weight: 500;
}
.metric-device-overview__star {
  color: var(--warning);
}
.metric-device-overview__reading-row {
  display: grid;
  min-width: 0;
  gap: var(--space-1);
}
.metric-device-overview__reading :deep(.metric-card-content__reading-state) {
  min-height: 0;
}
.metric-device-overview__reading {
  min-width: 0;
}
.metric-device-overview__reading :deep(.metric-value__main),
.metric-device-overview__reading :deep(.state-duration__reading) {
  flex-wrap: wrap;
  align-items: baseline;
}
.metric-device-overview__reading :deep(.metric-value__main > strong),
.metric-device-overview__reading :deep(.state-duration strong) {
  max-inline-size: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
.has-result .metric-device-overview__reading :deep(:is(.metric-value__main > strong:not(.metric-value__empty), .state-duration strong)) {
  font-size: var(--fs-20);
  font-weight: 600;
  line-height: 1.35;
}
.metric-device-overview__reading :deep(.metric-state-text.is-primary) {
  font-size: inherit;
}
.metric-device-overview__detail:empty {
  display: none;
}
.metric-device-overview__footer {
  display: flex;
  justify-content: center;
}
.metric-device-overview__state {
  justify-self: center;
}
@container metric-overview (min-width: 36rem) {
  .metric-device-overview__item:has(> .metric-device-overview__detail:not(:empty)) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  }
}
</style>
