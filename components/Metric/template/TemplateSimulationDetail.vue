<template>
  <section v-if="selected" class="simulation-detail" :aria-label="t('resultDetails')">
    <header><AIcon type="AimOutlined" /><strong>{{ nodeLabel(template, selected) }}</strong></header>
    <small v-if="time !== undefined">{{ t('semanticValueAt', { time:sampleDate(time).replace('T',' ') }) }}</small>
    <small v-if="snapshot?.previous">{{ t('trialPrevious') }} · {{ sampleDate(entry?.time) }}</small>
    <div v-if="snapshot && snapshot.alternatives.length > 1" class="simulation-detail__alternatives">
      <a-button v-for="(item, index) in snapshot.alternatives" :key="item.key" type="text" size="small" :aria-pressed="item.key === entry?.key" @click="emit('select-entry', item.key)">{{ reference(item.value?.metricId || '') || t('evaluationSequence', { index:index + 1 }) }} · {{ item.value ? valueText(item.value.value) : t('inspectProcess') }}</a-button>
    </div>
    <MetricValueView v-if="value" :value="value" :unit="unit" :meaning="meaning" />
    <p v-if="value?.state" class="simulation-detail__state"><small>{{ t('intervalCurrent') }}</small>{{ currentDuration }}</p>
    <div v-if="!value && entry?.sample" class="simulation-detail__input"><small>{{ t('trialInput') }}</small><b>{{ valueText(entry.sample.value) }} {{ templateUnitText(entry.sample.unit, t) }}</b><small>{{ t('semanticSampleAt', { time:sampleDate(entry.sample.eventTime).replace('T',' ') }) }}</small></div>
    <small v-if="!value && !entry?.sample">{{ t(snapshot?.state || 'awaitSimulation') }}</small>
    <small v-if="participatingCount !== undefined">{{ t('participatingSampleCount', { count:participatingCount }) }}</small>
    <small v-if="value && Number(value.windowEnd) > Number(value.windowStart)">{{ t('windowRange') }}：{{ sampleDate(Number(value.windowStart)) }} — {{ sampleDate(Number(value.windowEnd)) }}</small>
    <a-alert v-if="record?.hasError" type="error" :message="record.errorDetail || t('calculationFailed')" show-icon />
    <small v-else-if="record?.attributes.execution">{{ t('executionSelectNode') }}</small>
    <small v-else-if="value">{{ t('processUnavailable') }}</small>
    <MetricTrend v-if="hasTrend" :values="series" :unit="unit" />
  </section>
</template>
<script setup lang="ts">
import { templateUnitText } from './durationPresentation'
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import MetricValueView from '../MetricValue.vue'
import MetricTrend from '../MetricTrend.vue'
import { metricDurationText } from '../presentation'
import { metricMessages } from '../messages'
import { nodeLabel, type TemplateNode } from './designer'
import { sampleDate } from './simulation'
import { evaluationTime } from './simulationFlow'
import { simulationMeaning, type SimulationNodePreview } from './simulationPreview'
import { semanticValueText } from '../valueSemantics'
import { stateIntervalSummary } from '../stateIntervals'
import { metricCalculatorsKey } from '../calculatorContext'
import type { MetricTemplate, MetricValue } from '../types'
const props = defineProps<{ template:MetricTemplate; selected?:TemplateNode; snapshot?:SimulationNodePreview; results:MetricValue[]; time?:number }>()
const emit = defineEmits<{ (event:'select-entry', key:string):void }>()
const { t, locale } = useI18n({ useScope:'local', messages:metricMessages })
const calculators = inject(metricCalculatorsKey,undefined)
const entry = computed(() => props.snapshot?.entry)
const value = computed(() => entry.value?.value)
const record = computed(() => entry.value?.record)
const meaning = computed(() => props.selected ? simulationMeaning(props.template,props.selected,entry.value,calculators?.value) : undefined)
const unit = computed(() => templateUnitText(meaning.value?.unit, t))
const valueText = (value:unknown) => semanticValueText(value,{ ...meaning.value, locale:String(locale.value) },t)
const currentDuration = computed(() => {
  const summary = stateIntervalSummary(value.value)
  return summary.duration === undefined ? t('intervalUnknownHint') : metricDurationText(summary.duration / 1000,'s',t)
})
const participatingCount = computed(() => { const count = value.value?.quality?.attributes?.actualCount; return typeof count === 'number' ? count : undefined })
const reference = (id:string) => props.template.inputDefinitions.find(input => input.id === id)?.name || props.template.definitions.find(item => item.id === id)?.name || id
// 趋势与图上游标使用同一截止点，不展示之后的结果。
const series = computed(() => props.results.filter(item => item.metricId === value.value?.metricId && props.time !== undefined && Number(evaluationTime(item)) <= props.time))
const hasTrend = computed(() => new Set(series.value.filter(item => typeof item.value === 'number').map(evaluationTime)).size > 1)
</script>
<style scoped lang="less">
.simulation-detail {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
  margin-top: var(--space-4);
  padding-top: 0.875rem;
  border-top: 1px solid var(--line);
  min-width: 0;
  font-size: var(--fs-12);
  overflow-wrap: anywhere;
}
.simulation-detail header {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  font-size: var(--fs-13);
}
.simulation-detail strong,
.simulation-detail b {
  font-weight: 500;
}
.simulation-detail small {
  display: block;
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
}
.simulation-detail__process {
  display: grid;
  gap: var(--space-2);
}
.simulation-detail__process summary {
  color: var(--text-color-secondary);
  cursor: pointer;
  font-size: var(--fs-12);
}
.simulation-detail__state {
  display: flex;
  gap: var(--space-2);
  margin: 0;
}
.simulation-detail__input {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.simulation-detail__input > small {
  flex-basis: 100%;
}
.simulation-detail code {
  white-space: pre-wrap;
  font-size: var(--fs-12);
}
.simulation-detail__alternatives {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.simulation-detail__alternatives :deep(.ant-btn) {
  height: auto;
  white-space: normal;
  font-size: var(--fs-12);
}
</style>
