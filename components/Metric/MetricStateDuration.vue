<template>
  <div class="state-duration" :class="{ 'is-compact': compact, 'is-detail': detail, 'is-overview': overview }">
    <template v-if="stateFirst && compact && !detail">
      <div class="state-duration__reading">
        <IconValueView v-if="!disabled && summary.interval && appearance.icon && !appearance.explicitColor" :value="appearance.icon" :size="20" indicator :fallback-text="readingLabel" />
        <strong class="state-duration__reading-label" :title="overview && !wrapReading ? readingLabel : undefined"><MetricStateText :text="readingLabel" :color="readingColor" primary /></strong>
        <div class="state-duration__reading-support">
          <span v-if="durationCaption" class="state-duration__reading-time" :title="overview && !wrapReading && summary.interval?.startKnown ? durationCaption : undefined">
            <a-tooltip v-if="summary.interval && !summary.interval.startKnown" placement="bottomLeft" :title="t('intervalCardObservedHint', {time:time(summary.interval.startTime)})">
              <span>{{ durationCaption }}</span>
            </a-tooltip>
            <template v-else>{{ durationCaption }}</template>
          </span>
          <slot name="result-action" />
        </div>
      </div>
    </template>
    <template v-else>
    <div class="state-duration__head"><slot v-if="detail" name="label" /><span v-else-if="!compact">{{ t('intervalCurrent') }}</span><span class="state-duration__status"><IconValueView v-if="!disabled && summary.interval && appearance.icon && !appearance.explicitColor" :value="appearance.icon" :size="16" indicator :fallback-text="statusLabel" /><strong><MetricStateText :text="statusLabel" :color="statusDot" /></strong></span></div>
    <div class="state-duration__value"><small v-if="detail">{{ t('intervalElapsed') }}</small><small v-if="!disabled && summary.duration !== undefined && summary.interval && !summary.interval.startKnown">{{ t('intervalAtLeast') }}</small><strong>{{ disabled || summary.duration === undefined ? '—' : duration(summary.duration) }}</strong><slot name="result-action" /></div>
    <div v-if="!overview" class="state-duration__facts">
    <p v-if="summary.interval && !disabled"><template v-if="summary.interval.startKnown">{{ time(summary.interval.startTime) }} {{ t('intervalStarted') }}</template><a-tooltip v-else :title="t('intervalObservedHint')"><span>{{ t('intervalObserved', {time:time(summary.interval.startTime)}) }}</span></a-tooltip><template v-if="summary.interval.endTime != null"> · {{ time(summary.interval.endTime) }} {{ t(summary.interval.endKnown ? 'intervalEnded' : 'intervalInterrupted') }}</template><template v-if="detail && summary.cutoff"> · {{ t('readAt') }} {{ time(summary.cutoff) }}</template></p>
    <p v-else-if="summary.state === 'unknown'">{{ t('intervalUnknownHint') }}<template v-if="value?.inputTimeEnd"> · {{ time(value.inputTimeEnd) }}</template></p>
    <p v-else>{{ t('intervalWaitingHint') }}</p>
    <small v-if="summary.last && !detail" class="state-duration__last"><span>{{ t('intervalPreviousState',{state:stateLabel(summary.last.value, labels || [], String(locale))}) }}</span><strong>{{ !summary.last.startKnown || !summary.last.endKnown ? t('intervalAtLeast') : '' }}{{ duration(intervalDuration(summary.last, summary.cutoff)) }}</strong><span v-if="!summary.last.endKnown"> · {{ t('intervalInterrupted') }}</span></small>
    </div>
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { metricMessages } from './messages'
import MetricStateText from './MetricStateText.vue'
import { canColorMetricState, formatIntervalDuration, intervalDuration, stateAppearance, stateIntervalSummary, stateLabel } from './stateIntervals'
import IconValueView from '@jetlinks-web-core/components/IconValue/IconValueView.vue'
import type { MetricStateLabel, MetricValue } from './types'
const props = defineProps<{ value?: MetricValue; labels?: MetricStateLabel[]; disabled?: boolean; compact?: boolean; detail?: boolean; live?: boolean; stateFirst?: boolean; overview?: boolean; wrapReading?: boolean }>()
const { t, locale } = useI18n({ useScope: 'local', messages: metricMessages })
const elapsed = ref(0)
let received = performance.now()
const clock = useIntervalFn(() => { elapsed.value = performance.now() - received }, 1000, { immediate:false })
const summary = computed(() => stateIntervalSummary(props.value, props.live ? elapsed.value : 0))
watch([() => props.value, () => props.live, () => props.disabled], () => {
  received = performance.now()
  elapsed.value = 0
  if (props.live && !props.disabled && summary.value.state === 'known' && summary.value.interval?.endTime == null) clock.resume()
  else clock.pause()
}, { immediate:true })
watch(() => summary.value.state, state => { if (state !== 'known') clock.pause() })
const appearance = computed(() => stateAppearance(summary.value.interval?.value,props.labels))
const indicatorColor = computed(() => canColorMetricState(props.value) ? appearance.value.color : 'var(--ink-3)')
const statusLabel = computed(() => !props.disabled && summary.value.interval
  ? stateLabel(summary.value.interval.value, props.labels || [], String(locale.value))
  : t(props.disabled ? 'disabled' : `intervalState_${summary.value.state}`))
const statusDot = computed(() => !props.disabled && summary.value.interval
  && (!appearance.value.icon || appearance.value.explicitColor) ? indicatorColor.value : undefined)
const duration = (millis: number) => formatIntervalDuration(millis, t)
const readingColor = computed(() => !props.disabled && canColorMetricState(props.value) ? appearance.value.explicitColor : undefined)
const readingLabel = computed(() => props.disabled ? t('disabled') : summary.value.interval
  ? stateLabel(summary.value.interval.value, props.labels || [], String(locale.value))
  : t(summary.value.state === 'unknown' ? 'intervalCardUnconfirmed' : 'intervalCardWaiting'))
const durationCaption = computed(() => {
  const { interval, duration: millis } = summary.value
  return !props.disabled && interval && millis !== undefined
    ? t('intervalCardElapsed', { duration: duration(millis) }) : undefined
})
const time = (millis: number) => new Date(millis).toLocaleString(String(locale.value), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
</script>
<style scoped>
.state-duration { min-width:0; width:100% }
.state-duration__reading { grid-column:1/-1; display:flex; flex-wrap:wrap; align-items:center; gap:4px 8px; min-height:46px; min-width:0 }
.state-duration__reading-label { min-width:0; overflow-wrap:anywhere; color:var(--ink-1); line-height:1.4 }
.state-duration__reading-support { display:flex; align-items:center; gap:8px; min-width:0; max-width:100% }
.state-duration__reading-support:empty { display:none }
.state-duration__reading-time { min-width:0; overflow-wrap:anywhere; color:var(--ink-3); font-size:11px; font-variant-numeric:tabular-nums }
.state-duration__head { display:flex; align-items:center; justify-content:space-between; gap:8px; color:var(--ink-2); font-size:var(--fs-12,12px) }
.state-duration__head :deep(.ant-tag) { margin:0 }
.state-duration__status { display:inline-flex; align-items:center; gap:6px }
.state-duration__status strong { font-weight:500; color:var(--ink-1) }
.state-duration__value { display:flex; align-items:baseline; flex-wrap:wrap; gap:6px; min-height:44px; padding-top:4px }
.state-duration__value strong { color:var(--ink-1); font-size:var(--fs-28,28px); font-weight:600; line-height:1.4; font-variant-numeric:tabular-nums }
.state-duration__value small,.state-duration p,.state-duration__last { color:var(--ink-2); font-size:var(--fs-12,12px) }
.state-duration p { margin:4px 0; line-height:1.7; overflow-wrap:anywhere }
.state-duration__last { display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 8px; margin-top:4px }
.state-duration__last strong { font-size:inherit; font-weight:500 }
.is-compact:not(.is-detail) { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:4px 8px }
.is-compact:not(.is-detail) .state-duration__head { display:contents }
.is-compact:not(.is-detail) .state-duration__status { grid-column:2; grid-row:1 }
.is-compact:not(.is-detail) .state-duration__value { grid-column:1; grid-row:1; min-height:46px; padding:0 }
.is-compact:not(.is-detail) .state-duration__value strong { font-size:var(--fs-32,32px); overflow-wrap:anywhere }
.is-compact:not(.is-detail) .state-duration__facts { grid-column:1/-1; display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 12px }
.is-compact:not(.is-detail) p,.is-compact:not(.is-detail) .state-duration__last { margin:0; color:var(--ink-3); font-size:11px }
.is-detail { display:grid; grid-template-columns:auto auto; justify-content:start; gap:4px 24px; align-items:center }
.is-detail .state-duration__status { font-size:var(--fs-24,24px) }
.is-detail .state-duration__head { justify-content:flex-start; flex-wrap:wrap; gap:8px 20px }
.is-detail .state-duration__value { min-height:0; padding:0 }
.is-detail .state-duration__value strong { font-size:var(--fs-24,24px) }
.is-detail .state-duration__facts { grid-column:1 / -1 }
.is-detail p { color:var(--ink-3); margin:0 }
@media(max-width:480px) { .is-detail { grid-template-columns:1fr } .is-detail p { grid-column:auto } }
.state-duration.is-overview { display:flex; align-items:baseline; gap:var(--space-1,4px); width:auto; min-height:0; }
.state-duration.is-overview :is(.state-duration__reading,.state-duration__value) { min-height:0; min-width:0; flex-wrap:nowrap; gap:var(--space-1,4px); white-space:nowrap; }
.state-duration.is-overview .state-duration__reading-support { flex-shrink:2; }
.state-duration.is-overview :is(.state-duration__reading-label,.state-duration__reading-time,.state-duration__status,.state-duration__status strong,.state-duration__value strong) { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.state-duration.is-overview :is(.state-duration__reading-label,.state-duration__value strong) { font-size:var(--fs-14,14px); }
</style>
