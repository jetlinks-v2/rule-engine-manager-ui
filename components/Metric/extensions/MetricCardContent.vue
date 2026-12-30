<template>
  <div v-if="!hideEmptyTrend || showInputTrend || showRecordedChart" class="metric-card-content" :class="{ 'is-boolean': typeof value?.value === 'boolean', 'has-intervals':intervals, 'is-device-detail': deviceDetail, 'is-overview': overview }">
  <template v-if="!trendOnly">
  <div v-if="!overview && (history?.retrying || deviceDetail || reading.hint || reading.detailHint)" class="metric-card-content__reading-context">
    <MetricOutputLabel :label="readingName" :hint="reading.hint" />
    <span v-if="history?.retrying" role="status">{{ t('reconnecting') }}</span>
    <a-tooltip v-else-if="deviceDetail && configuration.state !== 'disabled' && observedTime && observedTime > 0" :title="timeHint"><time>{{ t(timeLabel) }} {{ shortTime }}</time></a-tooltip>
  </div>
  <MetricOutputLabel v-if="overview && !hideOverviewLabel" class="metric-card-content__overview-label" :label="readingName" :hint="reading.hint" focusable />
  <div v-if="workspace && showReadingSkeleton" class="metric-card-content__pending-value" aria-busy="true"><SkeletonText width="28%" :height="26" /></div>
  <a-skeleton v-else-if="showReadingSkeleton" class="metric-card-content__skeleton" active :title="false" :paragraph="{ rows: 2, width: ['45%', '70%'] }" />
  <div v-else-if="deviceDetail && (configuration.state === 'disabled' || !stateFirst && !value && (!runtime || runtime.state === 'loaded'))" class="metric-card-content__reading-state">
    <span>{{ t(configuration.state === 'disabled' ? 'disabled' : 'waiting') }}</span>
    <slot name="result-action" />
  </div>
  <MetricStateDuration v-else-if="intervals" :labels="labels" :value="value" :disabled="configuration.state === 'disabled'" :live="!overview && configuration.state === 'enabled'" :state-first="stateFirst" compact :overview="overview" :wrap-reading="wrapReading">
    <template #result-action><slot name="result-action" /></template>
  </MetricStateDuration>
  <MetricValueView v-else-if="value || configuration.state === 'disabled' || runtime?.state === 'loaded'" compact summary hide-quality :hide-feedback="overview" :overview="overview" :wrap-reading="wrapReading" :value="current" :result-facts="resultFacts" :card-primary-state="provider?.card ? undefined : reading.primaryState" :card-observation="provider?.card ? undefined : reading.observation" :card-detail="countdownEnabled ? countdown : reading.detail" :card-detail-color="reading.detailColor" :card-detail-hint="reading.detailHint" :template="template" :output="output" :unit="output.unit" :current-source="{ context, configuration }" :disabled="configuration.state === 'disabled'" :settings="settings" :labels="labels">
    <template v-if="provider?.card" #default="{ text }">
      <MetricExtension :content="provider.card" :content-props="{ context, configuration, template, output, value: current, settings }" @failed="failed = true">
        <template #fallback><strong :title="wrapReading ? undefined : text">{{ text }}</strong></template>
      </MetricExtension>
    </template>
    <template #result-action><slot name="result-action" /></template>
  </MetricValueView>
  <div v-else class="metric-card-empty"><strong>—</strong><slot name="result-action" /></div>
  </template>
  <MetricStatisticSummary v-if="!overview && !trendOnly && !provider?.card && !inputTrend" :output="trendOutput" />
  <div v-if="inputTrend && showInputTrend" class="metric-card-content__trend">
    <MetricOutputLabel class="metric-card-content__trend-label" :label="metricOutputName(inputTrend, template) || t('unnamedOutput')" />
    <span v-if="inputHistory.error" class="metric-card-content__error">{{ t('historyFailed') }}</span>
    <template v-else-if="inputHistory.loading && !inputHistory.values.length">
      <SkeletonText v-if="workspace" width="100%" :height="72" aria-busy="true" />
      <a-skeleton v-else class="metric-card-content__skeleton" active :title="false" :paragraph="{ rows: 2 }" />
    </template>
    <MetricTrend v-else-if="hasInputHistory" :values="inputHistory.values" :output="inputTrend" :bounds="history?.bounds" :unit="inputTrend.unit" :limited="inputHistory.limited" compact />
    <span v-else class="metric-card-content__empty-trend">{{ t('noHistory') }}</span>
  </div>
  <div v-else-if="!inputTrend && showRecordedChart" class="metric-card-content__trend">
    <MetricOutputLabel v-if="trendOutput !== output" class="metric-card-content__trend-label" :label="metricOutputName(trendOutput, template) || t('unnamedOutput')" />
    <span v-if="history?.error && !history.retrying" class="metric-card-content__error">{{ t('historyFailed') }}</span>
    <template v-else-if="!history || history.loading && !history.values.length">
      <SkeletonText v-if="workspace" width="100%" :height="72" aria-busy="true" />
      <a-skeleton v-else class="metric-card-content__skeleton" active :title="false" :paragraph="{ rows: 2 }" />
    </template>
    <MetricStateHistory v-else-if="trendIntervals" :labels="trendLabels" :values="historyValues" :current="trendValue" :bounds="history.bounds" compact :preview="trendOnly" />
    <MetricTrend v-else :template="template" :values="historyValues" :current="trendValue" :output="trendOutput" :sample-interval="metricSampleInterval(template,trendOutput.metricId)" :state-output="trendPresentation.history === 'state' || trendIntervals" :bounds="history.bounds" :unit="trendOutput.unit" :limited="history.values.length >= 200" :labels="trendLabels" compact />
  </div>
  <footer v-if="!overview && !trendOnly && (!deviceDetail || configuration.state !== 'disabled' && metricInputDiagnostics(value).total)" class="metric-card-content__footer">
    <SkeletonText v-if="workspace && showReadingSkeleton" :width="108" :height="12" />
    <a-tooltip v-else-if="!deviceDetail && observedTime && observedTime > 0" :title="timeHint" :trigger="['hover', 'click']"><time @click.stop>{{ t(timeLabel) }} {{ shortTime }}</time></a-tooltip><span v-else-if="!deviceDetail && configuration.state !== 'disabled' && (!runtime || runtime.state === 'loaded')">{{ t('waiting') }}</span>
    <span v-if="configuration.state !== 'disabled' && metricInputDiagnostics(value).total" class="metric-card-content__inspect">{{ t('issueDetails') }}<AIcon type="RightOutlined" /></span>
  </footer>
  <MetricRuntimeFeedback v-if="!overview && runtime && runtime.state !== 'loaded'" :runtime="runtime" :has-value="!!value" :disabled="configuration.state === 'disabled'" compact />
  <a-alert v-if="missing || failed" type="warning" show-icon :message="t(missing ? 'presentationMissing' : 'presentationFailed')" />
  </div>
</template>
<script setup lang="ts">
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import { computed, inject, ref, toRef, watch } from 'vue'
import { useCurrentMetricValue, useMetricClock } from '../useMetricClock'
import { useI18n } from 'vue-i18n'
import MetricValueView from '../MetricValue.vue'
import MetricOutputLabel from '../MetricOutputLabel.vue'
import { metricCardCountdown, metricCardReading } from '../resultSummary'
import { cardTrendInput, cardTrendOutput } from './cardTrend'
import { useCardInputHistory } from './useCardInputHistory'
import MetricStatisticSummary from '../MetricStatisticSummary.vue'
import MetricRuntimeFeedback from '../MetricRuntimeFeedback.vue'
import MetricTrend from '../MetricTrend.vue'
import MetricStateDuration from '../MetricStateDuration.vue'
import MetricStateHistory from '../MetricStateHistory.vue'
import { isStateOutput, stateIntervalHistory, stateIntervalSummary } from '../stateIntervals'
import { metricRuleStateLabels } from '../valueSemantics'
import { metricOutputPresentation } from '../outputPresentation'
import MetricExtension from './MetricExtension.vue'
import { useMetricPresentation } from './useMetricPresentation'
import { metricMessages } from '../messages'
import { metricChartPoints, metricOutputName, metricState, metricSampleInterval, resultTime } from '../presentation'
import { metricInputDiagnostics } from '../sourceDiagnostics'
import { metricDataTarget } from '../resultService'
import { metricHistoryKey, type MetricHistoryState } from '../useMetricTrends'
import type { MetricConfig, MetricContext, MetricRuntime, MetricTemplate, MetricTemplateOutput, MetricValue } from '../types'
// 与现有 SFC 一样内联宏结构，兼容 setup-name-support 的匿名预编译；领域类型仍复用共享契约。
const props = defineProps<{ context: MetricContext; configuration: MetricConfig; template: MetricTemplate; output: MetricTemplateOutput; value?: MetricValue; relatedResults?: Record<string, MetricValue>; resultFacts?: MetricValue; runtime?: MetricRuntime; workspace?: boolean; deviceDetail?: boolean; overview?: boolean; hideOverviewLabel?: boolean; wrapReading?: boolean; trendOnly?: boolean; hideTrend?:boolean; hideEmptyTrend?:boolean; history?:MetricHistoryState }>()
const { t, locale } = useI18n({ useScope: 'local', messages: metricMessages })
const { provider, missing, settings } = useMetricPresentation(toRef(props, 'template'), toRef(props, 'configuration'))
const failed = ref(false)
const labels = computed(() => metricRuleStateLabels(props.template, props.output.metricId))
const presentation = computed(() => metricOutputPresentation(props.output,{template:props.template}))
const intervals = computed(() => presentation.value.history === 'interval' && !provider.value?.card)
watch(provider, () => { failed.value = false })
const shared = inject(metricHistoryKey, undefined)
const history = computed(() => props.history || (props.configuration.id ? shared?.entries.value[props.configuration.id] : undefined))
const showReadingSkeleton = computed(() => !props.overview && props.configuration.state !== 'disabled' && !props.value
  && (props.deviceDetail ? (history.value?.latestLoading ?? props.runtime?.state !== 'loaded') : (!history.value || history.value.latestLoading)))
// A card may describe one result and plot a different recorded output from the same configuration.
const trendOutput = computed(() => cardTrendOutput(props.template, props.output))
const trendPresentation = computed(() => metricOutputPresentation(trendOutput.value,{template:props.template}))
const trendIntervals = computed(() => trendPresentation.value.history === 'interval' && !provider.value?.card)
const trendLabels = computed(() => metricRuleStateLabels(props.template, trendOutput.value.metricId))
const trendValue = computed(() => trendOutput.value === props.output ? props.value : props.relatedResults?.[trendOutput.value.metricId])
const historyValues = computed(() => history.value?.values.filter(value => value.metricId === trendOutput.value.metricId) || [])
const current = useCurrentMetricValue(() => props.value)
const reading = computed(() => metricCardReading(props.output, current.value, props.resultFacts, props.template, props.relatedResults, String(locale.value), t))
const inputTrend = computed(() => cardTrendInput(props.template, props.output))
const inputTarget = computed(() => metricDataTarget(props.configuration, props.context))
// An explicitly selected property trend should explain an empty window instead of disappearing.
const showInputTrend = computed(() => !props.overview && !!props.context.readCardInputHistory && !props.hideTrend
  && props.configuration.state !== 'disabled' && !!inputTrend.value && !!inputTarget.value && !!history.value?.bounds)
const inputHistory = useCardInputHistory(computed(() => showInputTrend.value ? props.context.readCardInputHistory : undefined),
  toRef(props, 'configuration'), computed(() => inputTrend.value?.metricId), inputTarget, computed(() => history.value?.bounds),
  computed(() => !!shared?.customRange?.value || !!props.history))
const countdownEnabled = computed(() => !!(props.output.options?.cardReading as { countdown?: unknown } | undefined)?.countdown)
const clockTime = useMetricClock()
const countdown = computed(() => countdownEnabled.value && props.configuration.state !== 'disabled'
  ? metricCardCountdown(props.output, current.value, props.relatedResults, props.configuration.parameters, clockTime.value, String(locale.value), t, props.resultFacts) : undefined)
// 区间输出有明确的状态语义时，以状态为主读数、时长为补充；旧声明也可从规则的枚举识别。
const stateFirst = computed(() => intervals.value && isStateOutput(props.output, labels.value))
const readingName = computed(() => metricOutputName(props.output, props.template) || t('unnamedOutput'))
const showTrend = computed(() => !props.overview && !props.hideTrend && trendOutput.value.persist !== false && !trendOutput.value.latestOnly
  && (props.configuration.state !== 'disabled' || !!historyValues.value.length)
  && (!props.deviceDetail || props.trendOnly || trendIntervals.value || !!historyValues.value.length || !!history.value?.error))
// A window of null readings is not a chart. Do not drop genuine zero/false values or valid state intervals.
function hasHistoryReading(values: MetricValue[], numeric: boolean) {
  const bounds = history.value?.bounds
  const readings = values.filter(sample => {
    const time = resultTime(sample)
    return time != null && Number.isFinite(time) && (!bounds || time >= bounds[0] && time <= bounds[1])
      && sample.value != null && (typeof sample.value !== 'string' || sample.value.trim() !== '')
  })
  return numeric ? metricChartPoints(readings).some(([, value]) => value !== null) : readings.length > 0
}
const hasInputHistory = computed(() => hasHistoryReading(inputHistory.value.values, metricOutputPresentation(inputTrend.value).history === 'number'))
const showRecordedChart = computed(() => showTrend.value && (!props.hideEmptyTrend || history.value?.loading || history.value?.error
  || (trendIntervals.value ? stateIntervalHistory(historyValues.value, trendValue.value, history.value?.bounds).length > 0
    : hasHistoryReading(historyValues.value, trendPresentation.value.history === 'number'))))
const state = computed(() => intervals.value && stateIntervalSummary(props.value).state === 'unknown' ? { key:'inputExpired', tone:'warning' } : metricState(current.value))
const evaluated = computed(() => props.value && resultTime(props.value))
const observedTime = computed(() => props.value?.state?.readView?.time || evaluated.value || props.value?.eventTime)
const fullTime = computed(() => observedTime.value ? new Date(observedTime.value).toLocaleString(String(locale.value)) : '')
const shortTime = computed(() => observedTime.value ? new Date(observedTime.value).toLocaleString(String(locale.value), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')
const timeLabel = computed(() => props.value?.state?.readView ? 'readAt' : evaluated.value ? 'updatedAt' : 'sourceTime')
const timeHint = computed(() => `${fullTime.value} · ${t(`${timeLabel.value}Hint`)} · ${t(state.value.key)}`)
</script>
<style scoped>
.metric-card-content__pending-value,.metric-card-empty,.metric-card-content__reading-state { display:flex; align-items:center; flex-wrap:wrap; gap:var(--space-2,8px); min-height:46px }
.metric-card-empty strong { font-size:var(--fs-32,32px) }
.metric-card-content { display:flex; flex:1; flex-direction:column; min-height:0; min-width:0; gap:var(--space-1,4px) }
.metric-card-content :deep(.metric-value--summary .metric-value__main) { min-height:46px }
.metric-card-content__trend { min-height:64px; flex:none }
.metric-card-content.is-overview { flex-direction:row; align-items:baseline; gap:var(--space-2,8px); }
.is-overview > .metric-card-content__overview-label { flex:none; max-width:42%; color:var(--jet-theme-text-secondary); font-size:var(--fs-12,12px); }
.metric-card-content__overview-label :deep(.metric-output-label__text),.is-overview .metric-card-content__reading-state > span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.is-overview :deep(.metric-state-text.is-primary) { font-size:inherit; letter-spacing:normal; }
.is-overview :deep(.metric-state-text__dot) { width:8px; height:8px; margin-inline-end:var(--space-1,4px); }
.metric-card-content.is-overview :deep(.metric-value--summary .metric-value__main),
.is-overview .metric-card-empty,.is-overview .metric-card-content__reading-state { min-height:0; }
.is-overview .metric-card-empty strong { font-size:var(--fs-14,14px); }
.metric-card-content__trend-label { color:var(--ink-3); font-size:var(--fs-12,12px) }
.metric-card-content__skeleton { min-height:46px; padding:4px 0 }
.metric-card-content__skeleton :deep(.ant-skeleton-paragraph) { margin:0 }
.metric-card-content__pending,.metric-card-content__error,.metric-card-content__empty-trend { display:flex; align-items:center; justify-content:center; height:100%; font-size:var(--fs-12,12px); color:var(--ink-2) }
.metric-card-content__error { color:var(--jet-theme-error-color,var(--ink-2)) }
.metric-card-content__reading-context { display:flex; align-items:baseline; justify-content:space-between; gap:4px 12px; flex-wrap:wrap; color:var(--ink-3); font-size:var(--fs-12,12px) }
.metric-card-content__reading-context > .metric-output-label { flex:1 }
.metric-card-content__reading-context time { white-space:nowrap; font-variant-numeric:tabular-nums }
.metric-card-content__reading-state { color:var(--ink-2); font-weight:500 }
.metric-card-content.is-device-detail :deep(.metric-value__main strong) { font-variant-numeric:tabular-nums }
.metric-card-content__footer { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; color:var(--ink-3); font-size:11px; padding-top:6px; margin-top:auto }
.metric-card-content__footer time { cursor:help }
.metric-card-content__inspect { display:inline-flex; align-items:center; gap:4px; color:var(--ink-2) }
</style>
