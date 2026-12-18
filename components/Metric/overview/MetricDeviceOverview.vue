<template>
  <section v-if="!hideWhenEmpty || previews.some(item => !item.inaccessible)" class="metric-device-overview is-standalone" data-device-metric-preview :aria-label="t('previewMetrics')">
    <header v-if="!hideHeading || $slots.actions || showRefresh" class="metric-device-overview__header">
      <div v-if="!hideHeading" class="metric-device-overview__heading">
        <h3><AIcon type="DashboardOutlined" aria-hidden="true" />{{ t('previewMetrics') }}</h3>
        <span v-if="!loading && !error" class="metric-device-overview__count" :title="totalLabel" :aria-label="totalLabel">{{ selection.total }}</span>
      </div>
      <div v-if="showRefresh || $slots.actions" class="metric-device-overview__actions">
        <MetricTimeRange v-if="previews.length" v-model:range="range" compact hide-label presets-only />
        <a-button v-if="showRefresh" type="text" size="small" :aria-label="t('refresh')" :title="t('refresh')"
          :loading="refreshing" :disabled="loading || changing" @click="refreshNow"><AIcon type="ReloadOutlined" /></a-button>
        <slot name="actions" />
      </div>
    </header>
    <p v-if="error" class="metric-device-overview__message" role="alert">{{ t('readFailed') }}</p>
    <a-spin v-else-if="loading" class="metric-device-overview__state" size="small" />
    <p v-else-if="!previews.length" class="metric-device-overview__message">{{ t('noMetrics') }}</p>
    <template v-else>
      <ul :id="listId" class="metric-device-overview__list">
        <li v-for="item in previews" :key="item.id" class="metric-device-overview__item">
          <div class="metric-device-overview__item-identity">
            <div class="metric-device-overview__item-identity-content">
              <div class="metric-device-overview__item-heading">
                <h4 class="metric-device-overview__item-name">
                  <span class="metric-device-overview__item-title">{{ item.title }}</span>
                  <span v-if="!item.inaccessible && metricFeatured(item.configuration)" class="metric-device-overview__star" role="img" :aria-label="t('featuredMetric')" :title="t('featuredMetric')">★</span>
                </h4>
              </div>
              <a-tooltip v-if="item.time" :title="item.time.hint" :trigger="['hover', 'focus']">
                <time class="metric-device-overview__time" :datetime="item.time.iso" :aria-label="item.time.hint" tabindex="0">{{ item.time.short }}</time>
              </a-tooltip>
            </div>
          </div>
          <div class="metric-device-overview__reading-row" :class="{ 'has-result': item.value }">
            <MetricOutputLabel v-if="item.outputLabel" class="metric-device-overview__output-label"
              :label="item.outputLabel" :hint="item.outputHint" focusable :show-label-title="false" />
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
                <p v-else class="metric-device-overview__message">{{ t('waiting') }}</p>
              </div>
              <MetricCardResultButton v-if="item.diagnosis && (item.blocked || item.inaccessible || !item.template || !item.output)" :action="item.diagnosis" :output-name="item.title" button-type="link" />
            </div>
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
import { metricOutputName, resultTime } from '../presentation'
import { metricCardReading, metricResultFacts } from '../resultSummary'
import { metricDataTarget } from '../resultService'
import { resolveMetricCardResultAction } from '../cardResultAction'
import MetricCardContent from '../extensions/MetricCardContent.vue'
import MetricCardResultButton from '../MetricCardResultButton.vue'
import MetricOutputLabel from '../MetricOutputLabel.vue'
import MetricTimeRange from '../MetricTimeRange.vue'
import { useMetricOverviewRefresh } from './useMetricOverviewRefresh'
import MetricDeviceOverviewDetail from './MetricDeviceOverviewDetail.vue'
import type { MetricContext, MetricValue } from '../types'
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
    const title = inaccessible ? t('unnamedConfiguration') : configuration.name || template?.name || t('unnamedConfiguration')
    const blocked = !!(itemErrors.value[id] || latestErrors.value[id])
    const chart = !blocked && !inaccessible && template && output ? deviceMetricPreviewChart(configuration, context.value, template, output) : undefined
    const hasDetail = !blocked && !inaccessible && !!(chart || secondaryOutputs.length)
    const samples = configuration.state === 'disabled' || inaccessible || blocked ? undefined : outputs.value[id]
    const value = output && samples?.[output.metricId]
    const facts = metricResultFacts(template, samples)
    const outputLabel = !blocked && !inaccessible && output ? metricOutputName(output, template) || t('unnamedOutput') : undefined
    const outputHint = outputLabel && output && metricCardReading(output, value, facts, template, samples, String(locale.value), t).hint
    const target = metricDataTarget(configuration, context.value)
    const resolve = props.cardResultAction
    const diagnosis = !inaccessible && resolve && target
      ? output ? resolveMetricCardResultAction(resolve, { configId: id, outputId: output.metricId, ...target }, output,
        template, value, title, String(locale.value), { config: configuration, samples })
        : resolve({ reference: { configId: id, outputId: '', ...target }, name: title })
      : undefined
    return { id, configuration, template, output, title, value, samples, inaccessible, blocked, facts, outputLabel, outputHint, time: displayTime(value), diagnosis, chart, hasDetail, secondaryOutputs, settings: group?.settings }
  })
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

function displayTime(value?: MetricValue) {
  if (!value) return
  const read = value.state?.readView?.time
  const evaluated = resultTime(value)
  const timestamp = read || evaluated || value.eventTime
  if (timestamp == null || !Number.isFinite(timestamp) || timestamp <= 0) return
  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime())) return
  const language = String(locale.value)
  const label = t(read ? 'readAt' : evaluated ? 'updatedAt' : 'sourceTime')
  return { iso: date.toISOString(), short: date.toLocaleString(language, { month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit' }),
    hint: `${label} · ${date.toLocaleString(language)}` }
}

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
.metric-device-overview { display:grid; gap:var(--space-2,8px); min-width:0; }
.metric-device-overview__header,.metric-device-overview__heading,.metric-device-overview__heading h3 { display:flex; align-items:center; gap:var(--space-2,8px); }
.metric-device-overview__header { justify-content:space-between; flex-wrap:wrap; }
.metric-device-overview__heading h3 { margin:0; font-size:var(--fs-14,14px); font-weight:600; line-height:1.5; }
.metric-device-overview__count { padding-inline:var(--space-2,8px); border-radius:1rem; background:var(--bg-2); color:var(--jet-theme-text-secondary); font-size:var(--fs-12,12px); font-variant-numeric:tabular-nums; }
.metric-device-overview__actions { display:flex; flex-wrap:wrap; align-items:center; justify-content:flex-end; gap:var(--space-1,4px); margin-inline-start:auto; }
.metric-device-overview__list { list-style:none; margin:0; padding:0; min-width:0; }
.metric-device-overview__item { --metric-overview-title-inset:calc(var(--fs-12,12px) + var(--space-1,4px)); display:grid; grid-template-columns:minmax(0,1fr) auto; grid-template-areas:'name time' 'reading action'; align-items:center; gap:var(--space-1,4px) var(--space-3,12px); min-width:0; padding-block:var(--space-3,12px); }
.metric-device-overview__item + .metric-device-overview__item { border-top:1px solid var(--jet-theme-border-secondary); }
.metric-device-overview__item-heading { grid-area:name; display:flex; align-items:baseline; gap:var(--space-2,8px); min-width:0; }
.metric-device-overview__item-name { display:flex; align-items:center; gap:var(--space-1,4px); min-width:0; margin:0; font-size:var(--fs-16,16px); font-weight:500; }
.metric-device-overview__output-label { flex:none; max-width:42%; color:var(--jet-theme-text-secondary); font-size:var(--fs-12,12px); }
.metric-device-overview__output-label :deep(.metric-output-label__text),.metric-device-overview__item-title { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.metric-device-overview__star { flex:none; color:var(--jet-theme-warning); }
.metric-device-overview__item-identity,.metric-device-overview__item-identity-content,.metric-device-overview__reading-row,.metric-device-overview__primary-reading { display:contents; }
.metric-device-overview__reading { grid-area:reading; min-width:0; min-height:1.5rem; display:grid; align-items:center; }
.metric-device-overview__reading :deep(.metric-value__main strong),
.metric-device-overview__reading :deep(.metric-value__main > .metric-value__card-detail.has-state-color),
.metric-device-overview__reading :deep(.metric-card-empty strong),
.metric-device-overview__reading :deep(.metric-state-text.is-primary),
.metric-device-overview__reading :deep(.state-duration strong),
.metric-device-overview__reading :deep(.metric-card-content__reading-state) { color:var(--jet-theme-text-secondary); font-weight:400; }
.metric-device-overview__reading :deep(.is-overview .metric-value__card-detail) { max-width:none; }
.metric-device-overview__time { grid-area:time; justify-self:end; color:var(--jet-theme-text-secondary); font-size:var(--fs-12,12px); font-variant-numeric:tabular-nums; white-space:nowrap; }
.metric-device-overview__detail { grid-column:1/-1; max-inline-size:32rem; margin-block-start:var(--space-1,4px); margin-inline:var(--metric-overview-title-inset) var(--space-4,16px); }
/* Current result on the left; history and auxiliary readings on the right. */
.metric-device-overview.is-standalone { container:metric-overview / inline-size; }
.is-standalone .metric-device-overview__item { grid-template-columns:minmax(0,1fr); grid-template-areas:none; align-items:start; gap:var(--space-2,8px) var(--space-5,20px); padding-block:var(--space-4,16px); }
.is-standalone .metric-device-overview__item:has(> .metric-device-overview__detail:not(:empty)) { grid-template-columns:minmax(0,0.9fr) minmax(0,1.1fr); }
.is-standalone .metric-device-overview__item-identity { display:block; grid-column:1/-1; grid-row:1; min-width:0; }
.is-standalone .metric-device-overview__item-name { color:var(--jet-theme-text); font-size:var(--fs-14,14px); font-weight:500; }
.is-standalone .metric-device-overview__item-title { overflow:visible; white-space:normal; overflow-wrap:anywhere; }
.is-standalone .metric-device-overview__item-identity-content { display:flex; align-items:baseline; flex-wrap:wrap; gap:var(--space-2,8px); min-width:0; }
.is-standalone .metric-device-overview__item-heading { grid-area:auto; display:flex; align-items:baseline; flex-wrap:wrap; min-width:0; gap:var(--space-1,4px) var(--space-2,8px); }
.is-standalone .metric-device-overview__time { grid-area:auto; flex:none; margin-inline-start:auto; }
.is-standalone .metric-device-overview__reading-row { grid-column:1; grid-row:2; display:grid; gap:var(--space-1,4px); min-width:0; }
.is-standalone .metric-device-overview__primary-reading { display:flex; align-items:center; gap:var(--space-2,8px); min-width:0; min-height:var(--space-6,24px); overflow-x:auto; }
.is-standalone .metric-device-overview__output-label { max-inline-size:100%; }
.is-standalone .metric-device-overview__output-label :deep(.metric-output-label__text) { overflow:visible; white-space:normal; }
.is-standalone .metric-device-overview__reading { display:block; grid-area:auto; flex:none; min-height:0; padding-inline-start:0; }
.is-standalone .metric-device-overview__detail { grid-column:2; grid-row:2; max-inline-size:none; margin:0; padding:0; border:0; }
.is-standalone .metric-device-overview__detail :deep(.metric-card-content__trend:has(.interval-history)) { min-height:0; }
.is-standalone .metric-device-overview__detail:empty { display:none; }
.is-standalone .metric-device-overview__detail:not(:has(.metric-card-content__trend)) { align-self:end; }
.is-standalone .metric-device-overview__detail :deep(:is(.state-samples__label,.state-matrix__label,.metric-trend-mini__records .metric-value)) { overflow:visible; white-space:normal; overflow-wrap:anywhere; }
.is-standalone .metric-device-overview__reading :deep(.metric-card-content.is-overview) { display:block; }
.is-standalone .metric-device-overview__reading :deep(.metric-value--overview) { max-inline-size:100%; }
.is-standalone .metric-device-overview__reading :deep(:is(.metric-value__main,.state-duration__reading,.state-duration__value)) { flex-wrap:nowrap; align-items:baseline; gap:var(--space-2,8px); white-space:nowrap; }
.is-standalone .metric-device-overview__reading :deep(.state-duration__reading-support) { display:contents; }
.is-standalone .metric-device-overview__reading :deep(:is(.metric-value__card-detail,.state-duration__reading-time)) { color:var(--jet-theme-text-secondary); font-size:var(--fs-12,12px); max-inline-size:none; overflow:visible; white-space:nowrap; }
.is-standalone .metric-device-overview__reading :deep(:is(.metric-value__main > strong,.state-duration strong,.metric-card-empty strong,.metric-card-content__reading-state > span,.metric-value__last-known)) { max-inline-size:none; flex-shrink:0; overflow:visible; white-space:nowrap; }
.is-standalone .has-result .metric-device-overview__reading :deep(:is(.metric-value__main > strong,.state-duration strong)) { color:var(--jet-theme-text); font-size:var(--fs-22,22px); font-weight:500; line-height:1.4; }
.is-standalone .has-result .metric-device-overview__reading :deep(.metric-state-text.is-primary) { color:inherit; font-size:inherit; font-weight:inherit; }
.is-standalone .metric-device-overview__reading :deep(.metric-value__main > span:not(.metric-value__card-detail)) { font-size:var(--fs-12,12px); color:var(--jet-theme-text-secondary); }
@container metric-overview (max-width: 42rem) {
  .is-standalone .metric-device-overview__item:has(> .metric-device-overview__detail:not(:empty)) { grid-template-columns:minmax(0,1fr); }
  .is-standalone .metric-device-overview__detail { grid-column:1; grid-row:3; }
}
.metric-device-overview__footer { display:flex; justify-content:center; }
.metric-device-overview__toggle { display:inline-flex; align-items:center; gap:var(--space-2,8px); }
.metric-device-overview__message { margin:0; color:var(--jet-theme-text-secondary); font-size:var(--fs-12,12px); }
.metric-device-overview__state { justify-self:center; }
</style>
