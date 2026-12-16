<template>
  <div class="metric-card-content" :class="{ 'is-boolean': typeof value?.value === 'boolean', 'has-intervals':intervals, 'is-device-detail': deviceDetail }">
  <div v-if="deviceDetail || reading.hint || reading.detailHint" class="metric-card-content__reading-context">
    <MetricOutputLabel :label="readingName" :hint="reading.hint" />
    <a-tooltip v-if="deviceDetail && configuration.state !== 'disabled' && observedTime && observedTime > 0" :title="timeHint"><time>{{ t(timeLabel) }} {{ shortTime }}</time></a-tooltip>
  </div>
  <a-skeleton v-if="showReadingSkeleton" class="metric-card-content__skeleton" active :title="false" :paragraph="{ rows: 2, width: ['45%', '70%'] }" />
  <div v-else-if="deviceDetail && (configuration.state === 'disabled' || !stateFirst && !value && (!runtime || runtime.state === 'loaded'))" class="metric-card-content__reading-state">
    <span>{{ t(configuration.state === 'disabled' ? 'disabled' : 'waiting') }}</span>
    <slot name="result-action" />
  </div>
  <MetricStateDuration v-else-if="intervals" :labels="labels" :value="value" :disabled="configuration.state === 'disabled'" :live="configuration.state === 'enabled'" :state-first="stateFirst" compact>
    <template #result-action><slot name="result-action" /></template>
  </MetricStateDuration>
  <MetricValueView v-else-if="value || configuration.state === 'disabled' || runtime?.state === 'loaded'" compact summary hide-quality :value="value" :result-facts="resultFacts" :card-primary-state="provider?.card ? undefined : reading.primaryState" :card-observation="provider?.card ? undefined : reading.observation" :card-detail="countdownEnabled ? countdown : reading.detail" :card-detail-color="reading.detailColor" :card-detail-hint="reading.detailHint" :template="template" :output="output" :unit="output.unit" :current-source="{ context, configuration }" :disabled="configuration.state === 'disabled'" :settings="settings" :labels="labels">
    <template v-if="provider?.card" #default="{ text }">
      <MetricExtension :content="provider.card" :content-props="{ context, configuration, template, output, value, settings }" @failed="failed = true">
        <template #fallback><strong :title="text">{{ text }}</strong></template>
      </MetricExtension>
    </template>
    <template #result-action><slot name="result-action" /></template>
  </MetricValueView>
  <div v-else class="metric-card-empty"><strong>—</strong><slot name="result-action" /></div>
  <MetricStatisticSummary v-if="!provider?.card && !inputTrend" :output="trendOutput" />
  <div v-if="inputTrend && showInputTrend" class="metric-card-content__trend">
    <MetricOutputLabel class="metric-card-content__trend-label" :label="metricOutputName(inputTrend, template) || t('unnamedOutput')" />
    <span v-if="inputHistory.error" class="metric-card-content__error">{{ t('historyFailed') }}</span>
    <a-skeleton v-else-if="inputHistory.loading && !inputHistory.values.length" class="metric-card-content__skeleton" active :title="false" :paragraph="{ rows: 2 }" />
    <MetricTrend v-else :values="inputHistory.values" :output="inputTrend" :bounds="history?.bounds" :unit="inputTrend.unit" :limited="inputHistory.limited" compact />
  </div>
  <div v-else-if="!inputTrend && showTrend" class="metric-card-content__trend">
    <MetricOutputLabel v-if="trendOutput !== output" class="metric-card-content__trend-label" :label="metricOutputName(trendOutput, template) || t('unnamedOutput')" />
    <span v-if="history?.error" class="metric-card-content__error">{{ t('historyFailed') }}</span>
    <a-skeleton v-else-if="!history || history.loading && !history.values.length" class="metric-card-content__skeleton" active :title="false" :paragraph="{ rows: 2 }" />
    <MetricStateHistory v-else-if="trendIntervals" :labels="trendLabels" :values="historyValues" :current="trendValue" :bounds="history.bounds" compact />
    <MetricTrend v-else :template="template" :values="historyValues" :current="trendValue" :output="trendOutput" :sample-interval="metricSampleInterval(template,trendOutput.metricId)" :state-output="trendPresentation.history === 'state' || trendIntervals" :bounds="history.bounds" :unit="trendOutput.unit" :limited="history.values.length >= 200" :labels="trendLabels" compact />
  </div>
  <footer v-if="!deviceDetail || configuration.state !== 'disabled' && metricInputDiagnostics(value).total" class="metric-card-content__footer">
    <a-tooltip v-if="!deviceDetail && observedTime && observedTime > 0" :title="timeHint" :trigger="['hover', 'click']"><time @click.stop>{{ t(timeLabel) }} {{ shortTime }}</time></a-tooltip><span v-else-if="!deviceDetail && configuration.state !== 'disabled' && (!runtime || runtime.state === 'loaded')">{{ t('waiting') }}</span>
    <span v-if="configuration.state !== 'disabled' && metricInputDiagnostics(value).total" class="metric-card-content__inspect">{{ t('issueDetails') }}<AIcon type="RightOutlined" /></span>
  </footer>
  <MetricRuntimeFeedback v-if="runtime && runtime.state !== 'loaded'" :runtime="runtime" :has-value="!!value" :disabled="configuration.state === 'disabled'" compact />
  <a-alert v-if="missing || failed" type="warning" show-icon :message="t(missing ? 'presentationMissing' : 'presentationFailed')" />
  </div>
</template>
<script setup lang="ts">
import { computed, inject, ref, toRef, watch } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import MetricValueView from '../MetricValue.vue'
import MetricOutputLabel from '../MetricOutputLabel.vue'
import { metricCardCountdown, metricCardReading } from '../resultSummary'
import { useCardInputHistory } from './useCardInputHistory'
import MetricStatisticSummary from '../MetricStatisticSummary.vue'
import MetricRuntimeFeedback from '../MetricRuntimeFeedback.vue'
import MetricTrend from '../MetricTrend.vue'
import MetricStateDuration from '../MetricStateDuration.vue'
import MetricStateHistory from '../MetricStateHistory.vue'
import { isStateOutput, stateIntervalSummary } from '../stateIntervals'
import { metricRuleStateLabels } from '../valueSemantics'
import { metricOutputPresentation } from '../outputPresentation'
import MetricExtension from './MetricExtension.vue'
import { useMetricPresentation } from './useMetricPresentation'
import { metricMessages } from '../messages'
import { metricOutputName, metricState, metricSampleInterval, resultTime } from '../presentation'
import { metricInputDiagnostics } from '../sourceDiagnostics'
import { metricHistoryKey, type MetricHistoryState } from '../useMetricTrends'
import type { MetricConfig, MetricContext, MetricRuntime, MetricTemplate, MetricTemplateOutput, MetricValue } from '../types'
// 与现有 SFC 一样内联宏结构，兼容 setup-name-support 的匿名预编译；领域类型仍复用共享契约。
const props = defineProps<{ context: MetricContext; configuration: MetricConfig; template: MetricTemplate; output: MetricTemplateOutput; value?: MetricValue; relatedResults?: Record<string, MetricValue>; resultFacts?: MetricValue; runtime?: MetricRuntime; deviceDetail?: boolean; hideTrend?:boolean; history?:MetricHistoryState }>()
const { t, locale } = useI18n({ useScope: 'local', messages: metricMessages })
const { provider, missing, settings } = useMetricPresentation(toRef(props, 'template'), toRef(props, 'configuration'))
const failed = ref(false)
const labels = computed(() => metricRuleStateLabels(props.template, props.output.metricId))
const presentation = computed(() => metricOutputPresentation(props.output,{template:props.template}))
const intervals = computed(() => presentation.value.history === 'interval' && !provider.value?.card)
watch(provider, () => { failed.value = false })
const shared = inject(metricHistoryKey, undefined)
const history = computed(() => props.history || (props.configuration.id ? shared?.entries.value[props.configuration.id] : undefined))
const showReadingSkeleton = computed(() => props.configuration.state !== 'disabled' && !props.value
  && (props.deviceDetail ? (history.value?.latestLoading ?? props.runtime?.state !== 'loaded') : (!history.value || history.value.latestLoading)))
// A card may describe one result and plot a different recorded output from the same configuration.
const trendOutput = computed(() => props.template.outputs.find(item => item.metricId === props.output.options?.cardTrendOutput) || props.output)
const trendPresentation = computed(() => metricOutputPresentation(trendOutput.value,{template:props.template}))
const trendIntervals = computed(() => trendPresentation.value.history === 'interval' && !provider.value?.card)
const trendLabels = computed(() => metricRuleStateLabels(props.template, trendOutput.value.metricId))
const trendValue = computed(() => trendOutput.value === props.output ? props.value : props.relatedResults?.[trendOutput.value.metricId])
const historyValues = computed(() => history.value?.values.filter(value => value.metricId === trendOutput.value.metricId) || [])
const reading = computed(() => metricCardReading(props.output, props.value, props.resultFacts, props.template, props.relatedResults, String(locale.value), t))
const inputTrend = computed<MetricTemplateOutput | undefined>(() => {
  const input = props.template.inputDefinitions?.find(item => item.id === props.output.options?.cardTrendInput)
  if (input && typeof input.valueType?.type === 'string') return { metricId: input.id, label: input.name, valueType: input.valueType.type,
    unit: input.unit || (typeof input.valueType.unit === 'string' ? input.valueType.unit : undefined) }
})
const showInputTrend = computed(() => !!props.context.readCardInputHistory && !props.hideTrend && props.configuration.state !== 'disabled' && !!inputTrend.value)
const inputHistory = useCardInputHistory(computed(() => showInputTrend.value ? props.context.readCardInputHistory : undefined),
  computed(() => inputTrend.value && props.configuration.inputMappings?.[inputTrend.value.metricId]),
  computed(() => props.configuration.targetId || props.context.ownerId), computed(() => history.value?.bounds),
  computed(() => !!shared?.customRange?.value || !!props.history))
const countdownEnabled = computed(() => !!(props.output.options?.cardReading as { countdown?: unknown } | undefined)?.countdown)
const clockTime = ref(Date.now())
const clock = useIntervalFn(() => { clockTime.value = Date.now() }, 1000, { immediate: false })
watch(() => props.value?.evaluationTime, () => { clockTime.value = Date.now() })
const countdown = computed(() => countdownEnabled.value && props.configuration.state !== 'disabled'
  ? metricCardCountdown(props.output, props.value, props.relatedResults, props.configuration.parameters, clockTime.value, String(locale.value), t) : undefined)
watch(() => !!countdown.value, active => { if (active) clock.resume(); else clock.pause() }, { immediate: true })
// 区间输出有明确的状态语义时，以状态为主读数、时长为补充；旧声明也可从规则的枚举识别。
const stateFirst = computed(() => intervals.value && isStateOutput(props.output, labels.value))
const readingName = computed(() => metricOutputName(props.output, props.template) || t('unnamedOutput'))
const showTrend = computed(() => !props.hideTrend && trendOutput.value.persist !== false && !trendOutput.value.latestOnly
  && (props.configuration.state !== 'disabled' || !!historyValues.value.length)
  && (!props.deviceDetail || trendIntervals.value || !!historyValues.value.length || !!history.value?.error))
const state = computed(() => intervals.value && stateIntervalSummary(props.value).state === 'unknown' ? { key:'inputExpired', tone:'warning' } : metricState(props.value))
const evaluated = computed(() => props.value && resultTime(props.value))
const observedTime = computed(() => props.value?.state?.readView?.time || evaluated.value || props.value?.eventTime)
const fullTime = computed(() => observedTime.value ? new Date(observedTime.value).toLocaleString(String(locale.value)) : '')
const shortTime = computed(() => observedTime.value ? new Date(observedTime.value).toLocaleString(String(locale.value), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')
const timeLabel = computed(() => props.value?.state?.readView ? 'readAt' : evaluated.value ? 'updatedAt' : 'sourceTime')
const timeHint = computed(() => `${fullTime.value} · ${t(`${timeLabel.value}Hint`)} · ${t(state.value.key)}`)
</script>
<style scoped>
.metric-card-empty,.metric-card-content__reading-state { display:flex; align-items:center; flex-wrap:wrap; gap:var(--space-2,8px); min-height:46px }
.metric-card-empty strong { font-size:var(--fs-32,32px) }
.metric-card-content { display:flex; flex:1; flex-direction:column; min-height:0; min-width:0; gap:var(--space-1,4px) }
.metric-card-content :deep(.metric-value--summary .metric-value__main) { min-height:46px }
.metric-card-content__trend { min-height:64px; flex:none }
.metric-card-content__trend-label { color:var(--ink-3); font-size:var(--fs-12,12px) }
.metric-card-content__skeleton { min-height:46px; padding:4px 0 }
.metric-card-content__skeleton :deep(.ant-skeleton-paragraph) { margin:0 }
.metric-card-content__pending,.metric-card-content__error { display:flex; align-items:center; justify-content:center; height:100%; font-size:var(--fs-12,12px); color:var(--ink-2) }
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
