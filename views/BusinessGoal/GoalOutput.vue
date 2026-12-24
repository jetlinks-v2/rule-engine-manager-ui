<template>
  <GoalWord :value="value.metric && outputKey(value.metric)" :options="outputOptions" searchable
            icon="LineChartOutlined" :placeholder="t('pickOutput')" :loading="editor.outputBusy"
            :disabled="disabled || !!value.metric?.series" @change="setOutput" />
  <a-button v-if="editor.outputCursor" type="link" :loading="editor.outputBusy" @click="editor.moreOutputs">{{ t('more') }}</a-button>
  <small v-if="!editor.outputBusy && !editor.outputs.length && !editor.outputCursor">{{ t(value.members ? 'noScopeOutput' : 'noOutputs') }}</small>
  <small v-else-if="!editor.output && editor.outputs.some(o => !o.series && !covered(o))">{{ t('partialOutput') }}</small>
  <div v-if="editor.output && value.metric && value.boundary" class="line">
    <small v-if="value.metric.series">{{ t('retainedResult') }} · {{ t(value.metric.cycle) }}</small>
    <GoalWord v-else-if="!value.metric.source" :value="value.metric.cycle"
              :options="options(editor.output.historical ? ['current','day','month','quarter'] : ['current'])"
              :placeholder="t('periodChoice')" :disabled="disabled" @change="cycle" />
    <strong v-if="value.members && value.boundary.groupBy === 'subject'">{{ t('eachStandard') }}</strong>
    <GoalWord :value="value.limits" :options="options(['floor', 'ceiling', 'between'])"
              :placeholder="t('require')" :disabled="disabled" @change="limits" />
    <a-input-number v-if="value.limits !== 'ceiling'" :aria-label="t('floor')" :disabled="disabled"
                    :value="value.boundary.lower" @change="amount('lower', $event)" />
    <span v-if="value.limits === 'between'">–</span>
    <a-input-number v-if="value.limits !== 'floor'" :aria-label="t('ceiling')" :disabled="disabled"
                    :value="value.boundary.upper" @change="amount('upper', $event)" />
    <span>{{ value.boundary.unit }}</span>
    <template v-if="value.metric.cycle !== 'current'">
      <GoalWord :value="value.metric.zone" :options="zones" searchable :placeholder="t('localTime')" :disabled="disabled || !!value.metric.series"
                @change="patch({ metric: { ...value.metric, zone: $event } })" />
      <small v-if="value.metric.source || value.metric.series">{{ t('onlyClosed') }}</small>
      <GoalWord v-else :value="value.metric.previous ? 'lastPeriod' : 'thisPeriod'" :options="options(['thisPeriod', 'lastPeriod'])"
                :placeholder="t('periodChoice')" :disabled="disabled"
                @change="patch({ metric: { ...value.metric, previous: $event === 'lastPeriod', combine: false } })" />
      <a-checkbox v-if="!value.metric.source && editor.output.combinable && value.metric.previous" :checked="value.metric.combine" :disabled="disabled"
                  @change="patch({ metric: { ...value.metric, combine: $event.target.checked } })">{{ t('combineCounts') }}</a-checkbox>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { messages } from './messages'
import { covered, outputKey, type Draft, type Metric, type Output } from './model'
import type { Option } from './catalog'
import type { Editor } from './useGoalEditor'
import GoalWord from './GoalWord.vue'

const props = defineProps<{ value: Draft; editor: Editor; disabled: boolean; zones: Option[]; localZone: string }>()
const emit = defineEmits<{ change: [change: Partial<Draft>] }>()
const patch = (change: Partial<Draft>) => emit('change', change)
const { t } = useI18n({ useScope: 'local', messages })
const options = (values: string[]) => values.map(value => ({ value, label: t(value) }))
const forms = {
  members: ['assessEach', 'OrderedListOutlined'],
  distribution: ['assessShare', 'PieChartOutlined'],
  overall: ['scopeWhole', 'ApartmentOutlined'],
} as const
function mode(o: Output) {
  if (o.wholeRatio) return ['wholeRatio', 'ApartmentOutlined'] as const
  return o.source && props.value.members ? forms[o.source.form] : undefined
}
const outputOptions = computed(() => props.editor.outputs.map(o => ({
  value: outputKey(o), disabled: !!o.series || !covered(o), icon: mode(o)?.[1] || 'LineChartOutlined',
  label: [o.name, o.label, o.unit, o.period && t(o.period), mode(o) && t(mode(o)![0]),
    o.source && o.total == null && t('pendingCoverage'),
    o.source && o.total != null && t('coverageCount', { count: o.covered, total: o.total })].filter(Boolean).join(' · '),
})))

function setOutput(key: string) {
  const value = props.editor.outputs.find(item => key === outputKey(item))
  if (!value || !covered(value) || value.series) return
  const { configId, output, dataVersion, target, unit, source, template } = value
  const cycle = value.period || 'current'
  const previous = cycle !== 'current'
  const prior = props.value.metric
  const retain = prior?.source && prior.output === output && prior.source.providerId === source?.providerId &&
    prior.source.memberId === source?.memberId && prior.source.revision === source?.revision && props.value.boundary?.unit === unit
  const boundary = retain ? props.value.boundary : undefined
  const each = source && source.form !== 'overall' && !value.wholeRatio
  patch({ outputLabel: undefined, metric: { configId, output, target, dataVersion, template, source, cycle, combine: !!value.wholeRatio,
    previous, zone: previous ? prior?.zone || props.localZone : undefined },
    limits: retain ? props.value.limits : 'floor', boundary: { ...boundary, groupBy: each ? 'subject' : 'root', unit,
      subjectMinimum: source?.form === 'distribution' ? boundary?.subjectMinimum : undefined } })
}
function cycle(key: string) {
  const { metric, members, boundary } = props.value
  if (!metric || !boundary) return
  patch({ metric: { ...metric, combine: false, previous: !!members && key !== 'current', cycle: key as Metric['cycle'],
    zone: key === 'current' ? undefined : metric.zone || props.localZone },
    boundary: members && key === 'current' ? { ...boundary, groupBy: 'subject' } : boundary })
}
function limits(key: string) {
  const boundary = props.value.boundary
  if (boundary) patch({ limits: key as Draft['limits'], boundary: { ...boundary,
    upper: key === 'floor' ? undefined : boundary.upper, lower: key === 'ceiling' ? undefined : boundary.lower } })
}
function amount(side: 'lower' | 'upper', n: unknown) {
  if (props.value.boundary) patch({ boundary: { ...props.value.boundary, [side]: n == null ? undefined : Number(n) } })
}
</script>

<style scoped>
.line { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; width: 100%; line-height: 1.7; }
small { color: var(--muted); }
</style>
