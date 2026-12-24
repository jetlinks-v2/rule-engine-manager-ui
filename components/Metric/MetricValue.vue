<template>
  <div class="metric-value" :class="{ 'metric-value--compact': compact, 'metric-value--overview': overview, 'metric-value--inline': inline, 'metric-value--summary': summary, 'metric-value--annotated-text': annotation?.text }">
    <div class="metric-value__main">
      <strong v-if="previewMessage" class="metric-value__empty" :class="{ 'is-error': state.tone === 'error' }"
        :title="issueCaption || undefined">{{ previewMessage }}</strong>
      <template v-else-if="showPrimaryState && cardPrimaryState">
        <a-tooltip :title="cardDetailHint" :trigger="['hover', 'focus']">
          <strong class="metric-value__primary-state" :title="overview && !wrapReading && !cardDetailHint ? cardPrimaryState.text : undefined" :tabindex="cardDetailHint ? 0 : undefined"><MetricStateText :text="cardPrimaryState.text" :color="cardPrimaryState.color" primary /></strong>
        </a-tooltip>
        <span v-if="cardPrimaryState.showValue" class="metric-value__card-detail">{{ detailQuantity(displayText, displayUnit) }}</span>
      </template>
      <template v-else>
        <small v-if="!overview && renderable && state.key === 'inputExpired'" class="metric-value__last-known">{{ t('lastKnownResult') }}</small>
        <IconValueView v-if="renderable && appearance.icon && !appearance.explicitColor" :value="appearance.icon" :size="inline ? 14 : 20" indicator :fallback-text="text" />
        <slot v-if="renderable" :text="displayText"><strong :title="wrapReading ? undefined : displayText" :class="{ 'has-state-color': readingColor }"><MetricStateText v-if="readingColor" :text="displayText" :color="readingColor" :primary="summary && !inline" /><template v-else>{{ displayText }}</template></strong></slot>
        <strong v-else :title="wrapReading || cardDetail ? undefined : text">{{ cardDetail ? '—' : text }}</strong><span v-if="renderable && duration === undefined && displayUnit">{{ displayUnit }}</span>
      </template>
      <span v-if="!previewMessage && !disabled && renderable && cardObservation" class="metric-value__card-detail">{{ cardObservation.label }} {{ detailQuantity(cardObservation.value, observationUnit) }}</span>
      <a-tooltip v-if="!previewMessage && !disabled && cardDetail && !showPrimaryState" :trigger="['hover', 'focus']">
        <template v-if="cardDetailHint" #title><span class="metric-value__detail-hint">{{ cardDetailHint }}</span></template>
        <span class="metric-value__card-detail" :title="overview && !wrapReading && !cardDetailHint ? cardDetail : undefined" :tabindex="cardDetailHint ? 0 : undefined" :class="{ 'has-state-color': detailColor }"><MetricStateText v-if="detailColor" :text="cardDetail" :color="detailColor" /><template v-else>{{ cardDetail }}</template></span>
      </a-tooltip>
      <small v-if="overview && !previewMessage && state.tone === 'warning'" class="metric-value__warning">
        {{ state.key === 'inputExpired' ? t('previewExpired') : feedback }}
      </small>
      <a-tooltip v-if="!hideFeedback && iconFeedback" :title="feedbackHint">
        <span class="metric-value__inline-issue" :class="{ 'is-error':state.tone==='error' }" role="img" :aria-label="feedbackHint" :title="feedbackHint">
          <AIcon :type="state.tone==='error' ? 'ExclamationCircleOutlined' : 'InfoCircleOutlined'" aria-hidden="true" />
        </span>
      </a-tooltip>
      <span v-if="overview && !previewMessage && annotation?.detail" class="metric-value__card-detail" :title="wrapReading ? undefined : annotation.fullDetail || annotation.detail">{{ wrapReading ? annotation.fullDetail || annotation.detail : annotation.detail }}</span>
      <slot name="result-action" />
    </div>
    <template v-if="!hideFeedback && !iconFeedback">
      <p v-if="!disabled && (summary && issueCaption || explainErrors && state.tone==='error')" class="metric-value__issue" :title="issueCaption"><AIcon type="ExclamationCircleOutlined" />{{ explainErrors ? feedbackHint : issueCaption }}</p>
      <a-tag v-else-if="!inline && (!hideQuality || !['valid', 'unknownQuality'].includes(state.key))" :color="state.tone === 'default' ? undefined : state.tone" :title="!issueCaption && partialCoverage !== undefined ? t('coveragePartialHint') : undefined">{{ !disabled && issueCaption || feedback }}</a-tag>
    </template>
    <p v-if="!overview && annotation?.detail" class="metric-value__annotation" :title="wrapReading ? undefined : annotation.fullDetail || annotation.detail">{{ wrapReading ? annotation.fullDetail || annotation.detail : annotation.detail }}</p>
    <MetricValueFields v-if="!overview && schema && renderable && value?.value && typeof value.value === 'object' && !Array.isArray(value.value)" :value="value.value" :schema="schema" />
    <div v-if="!summary && !inline && compact && value && !disabled" class="metric-value__facts">
      <span v-if="hasTime(value.inputTimeStart) && hasTime(value.inputTimeEnd)">{{ t('inputRange') }} {{ time(value.inputTimeStart) }} — {{ time(value.inputTimeEnd) }}</span>
      <span v-else-if="hasTime(value.eventTime)">{{ t('sourceTime') }} {{ time(value.eventTime) }}</span>
      <span v-else>{{ t('inputTimeUnknown') }}</span>
    </div>
    <div v-if="!summary && !inline && !compact && value && !disabled" class="metric-value__facts">
      <span v-if="hasTime(value.eventTime)">{{ t('sourceTime') }} {{ time(value.eventTime) }}</span>
      <span v-if="hasTime(evaluated)">{{ t('updatedAt') }} {{ time(evaluated) }}</span>
      <span v-if="hasTime(value.inputTimeStart) && hasTime(value.inputTimeEnd)">
        {{ t('inputRange') }} {{ time(value.inputTimeStart) }} — {{ time(value.inputTimeEnd) }}
      </span>
      <span v-if="value.quality?.coverage != null">{{ t('coverage') }} {{ percentage(value.quality.coverage) }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useValueUnit } from '@jetlinks-web-core/hooks/useValueUnit'
import { metricInputDisplayUnit, metricStatisticUnit, metricStatisticSigned, statisticMessages } from './statisticPresentation'
import { useCurrentMetricValue } from './useMetricClock'
import { useMetricSourceTemplate } from './useMetricSourceTemplate'
import { metricDurationText, metricState, resultTime } from './presentation'
import { formatMetricValue } from './extensions/presentationSettings'
import type { MetricConfig, MetricContext, MetricStateLabel, MetricTemplate, MetricTemplateOutput, MetricValue } from './types'
import { metricIssueCaption } from './sourceDiagnostics'
import { semanticValueText, metricValueLabels, metricValueSchema, schemaValueLabels, type ValueSchema } from './valueSemantics'
import { metricDateText as time } from './time'
import MetricValueFields from './MetricValueFields.vue'
import MetricStateText from './MetricStateText.vue'
import IconValueView from '@jetlinks-web-core/components/IconValue/IconValueView.vue'
import { canColorMetricState, stateAppearance, stateLabel } from './stateIntervals'
import { canShowEstimatedCardReading, metricResultSummary } from './resultSummary'
const props = defineProps<{ value?: MetricValue; cardDetail?: string; cardDetailColor?: string; cardDetailHint?: string; cardPrimaryState?: { text:string; color?:string; showValue:boolean }; cardObservation?: { label:string; value:number; unit?:string }; resultFacts?: MetricValue; template?:MetricTemplate; output?:MetricTemplateOutput; unit?: string; currentSource?: { context:MetricContext; configuration:MetricConfig }; disabled?: boolean; compact?: boolean; inline?: boolean; summary?: boolean; overview?: boolean; wrapReading?: boolean; hideQuality?: boolean; hideFeedback?:boolean; explainErrors?:boolean; settings?: Record<string, unknown>; labels?:MetricStateLabel[]; meaning?:{ schema?:ValueSchema; labels?:MetricStateLabel[] } }>()
const { t, locale } = useI18n({ useScope: 'local', messages: statisticMessages })
const current = useCurrentMetricValue(() => props.value, () => !!props.currentSource && !props.disabled)
const state = computed(() => props.disabled ? { key: 'disabled', tone: 'default' } : metricState(current.value))
// 概览用业务状态解释空值。已声明的组合读数可以独立于原始值展示。
const previewMessage = computed(() => {
  if (!props.overview || props.disabled) return
  if (state.value.tone === 'error') return t('previewUnknown')
  if (props.cardDetail || props.cardObservation || showPrimaryState.value) return
  if (state.value.key === 'waiting') return t('previewPending')
  if (state.value.key === 'noValue' || state.value.key === 'notApplicable') return t(state.value.key)
  if (state.value.key === 'inputExpired' && props.value?.value == null) return t('previewExpired')
})
const issueCaption = computed(()=>metricIssueCaption(props.value,props.template,t))
const iconFeedback = computed(() => !props.disabled && !(props.explainErrors && state.value.tone==='error') && (props.inline
  ? !['valid', 'unknownQuality', 'waiting', 'noValue'].includes(state.value.key)
  : (props.compact || props.summary) && state.value.tone === 'warning'))
const schema = computed(()=>props.meaning?.schema || (props.template && props.output ? metricValueSchema(props.template,props.output.metricId) : undefined) || (props.output?.valueType ? {type:props.output.valueType} : undefined))
const labels = computed(()=>{
  const declared=props.meaning?.labels || (props.labels?.length ? props.labels : props.template && props.output ? metricValueLabels(props.template,props.output.metricId) : [])
  return declared.length ? declared : schemaValueLabels(schema.value)
})
const appearance = computed(() => stateAppearance(props.value?.value,labels.value))
const renderable = computed(() => !props.disabled && props.value?.status !== 'invalid' && props.value?.quality?.valid !== false)
const needsSourceUnit = computed(() => !!props.currentSource && !props.disabled && renderable.value && typeof props.value?.value === 'number'
  && (!props.value.dataVersion || props.value.dataVersion === props.currentSource.configuration.dataVersion)
  && !props.value.unit && !props.unit && !props.output?.unit && !!props.output?.options?.displayUnitFromInput)
const sourceTemplate = useMetricSourceTemplate(toRef(props,'template'),computed(() => props.currentSource?.configuration),computed(() => props.currentSource?.context),needsSourceUnit)
const displayUnit = useValueUnit(() => metricStatisticUnit(props.output,t,props.value,props.unit
  || (needsSourceUnit.value ? metricInputDisplayUnit(props.output,sourceTemplate.value,t) : undefined)))
const showPrimaryState = computed(() => !props.disabled && props.summary && !props.inline && !!props.cardPrimaryState)
const observationUnit = useValueUnit(() => props.cardObservation?.unit)
const detailQuantity = (value: string | number, unit?: string) => `${value}${unit ? (unit === '%' ? unit : ` ${unit}`) : ''}`
const duration = computed(() => renderable.value ? metricDurationText(props.value?.value, displayUnit.value, t) : undefined)
const text = computed(() => !renderable.value ? (props.summary || props.explainErrors) && !props.disabled && state.value.tone === 'error' ? t('issueNoResult') : '—' : props.meaning || ['date','enum','object','array'].includes(String(schema.value?.type)) ? semanticValueText(props.value?.value,{ schema:schema.value,labels:labels.value,locale:String(locale.value), unit:displayUnit.value },t)
  : labels.value.some(item=>item.value===props.value?.value) ? stateLabel(props.value?.value,labels.value,String(locale.value))
    : duration.value ?? (typeof props.value?.value === 'boolean' ? t(props.value.value ? 'conditionTrue' : 'conditionFalse') : metricStatisticSigned(formatMetricValue(props.value?.value, props.settings, props.output),props.value?.value,props.output)))
const annotation = computed(() => renderable.value ? metricResultSummary(props.output, current.value, props.resultFacts, String(locale.value), t, props.inline || props.compact, !!props.cardDetail, props.template) : undefined)
// Business color is separate from quality. A retained or estimated state must not look current.
const canShowStateColor = computed(() => !props.disabled && (canColorMetricState(current.value)
  || props.summary && !props.inline && canShowEstimatedCardReading(current.value, props.output)))
const readingColor = computed(() => canShowStateColor.value ? appearance.value.explicitColor : undefined)
const detailColor = computed(() => props.disabled || current.value?.quality?.stale ? undefined : props.cardDetailColor)
const displayText = computed(() => annotation.value?.text ?? text.value)
const evaluated = computed(() => props.value && resultTime(props.value))
// 后端原始时间字段为 long；0 表示尚无来源事实，不能反显为 epoch 日期。
const hasTime = (value?: number): value is number => value !== undefined && Number.isFinite(value) && value > 0
const percentage = (value: number) => new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(value)
// 只展示服务端已有覆盖率，不把未知时段补为正常，也不覆盖具体来源诊断。
const partialCoverage = computed(()=>{ const coverage=props.value?.quality?.coverage;return state.value.key === 'optionalInputMissing' && typeof coverage === 'number' && Number.isFinite(coverage) && coverage >= 0 && coverage < 1 ? coverage : undefined })
const feedback = computed(()=>partialCoverage.value !== undefined ? `${t('coverage')} ${percentage(partialCoverage.value)}` : t(state.value.key))
const feedbackHint = computed(() => issueCaption.value || (props.explainErrors && state.value.tone==='error' ? feedback.value+' · '+t('issueHistoricalCauseMissing') : partialCoverage.value !== undefined ? `${feedback.value} · ${t('coveragePartialHint')}` : feedback.value))
</script>
<style scoped>
.metric-value__detail-hint { white-space: pre-line; }
.metric-value__main { display:flex; align-items:baseline; flex-wrap:wrap; gap:var(--space-2, 8px) }
.metric-value__main>.icon-value-view { align-self:center }
.metric-value__last-known { color:var(--ink-3); font-size:12px; font-weight:400 }
.metric-value__main strong { font-size:var(--fs-20, 20px); font-weight:600; color:var(--ink-1); max-width:26rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.metric-value__main > span { color:var(--ink-2) }
.metric-value__main > .metric-value__card-detail { font-size:var(--fs-12,12px) }
.metric-value--summary .metric-value__main > strong.has-state-color,.metric-value--summary .metric-value__primary-state { white-space:normal; overflow-wrap:anywhere }
.metric-value__main > .metric-value__card-detail.has-state-color { font-weight:600 }
.metric-value > .ant-tag { margin-top:var(--space-2,8px) }
.metric-value--compact .metric-value__main strong { font-size:var(--fs-24,24px) }
.metric-value--summary .metric-value__main { min-height:46px }
.metric-value--summary { display:flex; align-items:center; flex-wrap:wrap; gap:8px }
.metric-value--summary > .ant-tag { margin:0 }
.metric-value__issue { display:flex; align-items:baseline; gap:6px; flex-basis:100%; margin:0; color:var(--ink-2); font-size:var(--fs-12,12px); line-height:1.6; overflow-wrap:anywhere }
.metric-value__issue :deep(.anticon) { color:var(--color-warning,#faad14); flex:none }
.metric-value__main > .metric-value__inline-issue { display:inline-flex; align-self:center; flex:none; font-size:var(--fs-12,12px); color:var(--ink-3) }
.metric-value__inline-issue.is-error { color:var(--color-error,#ff4d4f) }
.metric-value--summary .metric-value__main strong { font-size:var(--fs-32,32px); letter-spacing:-.5px; max-width:100%; line-height:1.4 }
.metric-value--overview { min-width:0; flex-wrap:nowrap; }
.metric-value--summary.metric-value--overview .metric-value__main { min-width:0; min-height:0; flex-wrap:nowrap; gap:var(--space-1,4px); white-space:nowrap; }
.metric-value--summary.metric-value--overview .metric-value__main strong { min-width:0; font-size:var(--fs-14,14px); letter-spacing:normal; white-space:nowrap; }
.metric-value--overview :is(.metric-value__card-detail,.metric-value__last-known) { min-width:0; max-width:55%; overflow:hidden; text-overflow:ellipsis; }
.metric-value__facts { display:flex; flex-wrap:wrap; gap:var(--space-1,4px) var(--space-4,16px); color:var(--ink-3); font-size:var(--fs-12,12px); margin-top:var(--space-1,4px) }
.metric-value--inline { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:6px }
.metric-value--inline .metric-value__main strong { font-size:var(--fs-14,14px); color:var(--ink-2) }
.metric-value__annotation { flex-basis:100%; min-width:0; margin:0; color:var(--ink-3); font-size:var(--fs-12,12px); line-height:1.5; overflow-wrap:anywhere }
.metric-value--inline:has(.metric-value__annotation) { justify-content:flex-start }
.metric-value--annotated-text .metric-value__main strong { white-space:normal; overflow-wrap:anywhere }
.metric-value--inline > .ant-tag { margin:0; font-size:var(--fs-12,12px) }
.metric-value__main .metric-value__empty {
  color: var(--text-color-secondary);
  font-size: var(--fs-14);
  font-weight: 400;
}
.metric-value__main .metric-value__empty.is-error {
  color: var(--danger);
}
.metric-value__warning {
  color: var(--warning);
  font-size: var(--fs-12);
}
</style>
