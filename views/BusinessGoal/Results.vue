<template>
  <section class="results">
    <a-alert v-if="lastKnown" show-icon type="warning" :message="t('lastKnown')" />
    <a-alert v-if="progress.problem && !lastKnown" show-icon type="warning" :message="t(progress.problem)" />
    <a-alert v-else-if="progress.phase === 'pending'" show-icon type="info"
             :message="progress.outlook?.nextDeadline ? t('scheduled', { when: date(progress.outlook.nextDeadline) }) : t('waitingStart')" />
    <template v-else>
      <div class="period">
        <span v-if="progress.periodStart != null">{{ date(progress.periodStart, true) }} – {{ date(progress.periodEnd! - 1, true) }}</span>
        <span>{{ t('checked') }} · {{ date(progress.checkedAt) }}</span>
      </div>
      <div class="summary">
        <strong>{{ t(progress.reading ? 'reported' : share != null ? 'share' : overall ? 'asGroup' : 'bySubject') }}</strong>
        <span v-if="boundary">{{ limitText(boundary) }}</span>
        <span v-if="share != null">{{ t('shareLabel', { n: share }) }}</span>
        <span v-if="minimum != null">{{ t('targetMinimum', { n: minimum }) }}</span>
        <a-tag v-if="progress.verdict" :color="color(progress.verdict)">{{ t(progress.verdict) }}</a-tag>
      </div>
      <div class="period" v-if="progress.outlook">
        <span v-if="progress.outlook.subjectsNeeded">{{ t('subjectsNeeded', { n: progress.outlook.subjectsNeeded }) }}</span>
        <span v-if="progress.outlook.nextDeadline">{{ t('nextDue') }} · {{ date(progress.outlook.nextDeadline) }}</span>
        <span v-if="progress.outlook.notDue">{{ t('notDueCount', { n: progress.outlook.notDue }) }}</span>
        <template v-if="!trial && pendingItems && progress.outlook.notDue && progress.resultVersion && !lastKnown">
          <template v-if="progress.outlook.pendingReady && progress.outlook.nextDeadline != null">
            <a-button type="link" :disabled="state.busy" @click="drilldown.showPending(limit!)">{{ t('seePending') }}</a-button>
            <a-date-picker show-time value-format="x" :allow-clear="false" :aria-label="t('dueBefore')"
                           :value="String(limit)" :disabled="state.busy" @change="chooseLimit" />
          </template>
          <small v-else>{{ t('pendingUnavailable') }}</small>
        </template>
        <span v-if="progress.outlook.expected != null">{{ t('dayEstimate', { n: progress.outlook.expected }) }}</span>
        <span v-if="progress.outlook.allowance != null && !reach">{{ t('allowance', { n: progress.outlook.allowance }) }}</span>
        <span v-if="progress.outlook.firstFullPeriod">{{ t('firstFull', { when: date(progress.outlook.firstFullPeriod) }) }}</span>
        <span v-if="progress.gap != null && progress.gap > 0">{{ t('shortfall') }} {{ display(progress.gap) }}
          {{ (progress.percentageGap ?? ((progress.reading?.unit ?? '%') === '%')) ? t('points') : progress.reading?.unit }}</span>
      </div>
      <div v-if="reach && !lastKnown" class="period">
        <strong>{{ t('reach_' + reach.state) }}</strong>
        <span v-if="reach.reason">{{ t('basis_' + reach.reason) }}</span>
        <span v-else-if="reach.required != null">{{ t('projectionCounts', { k: reach.required, r: reach.remaining, d: reach.needed }) }}</span>
      </div>
      <a-alert v-if="state.rechecked === null" show-icon type="info" :message="t('unmatchedOccurrence')" />
      <div v-else-if="state.rechecked && state.active" class="period">
        <strong>{{ t('currentObligation') }} · {{ nameOf(state.active) }}</strong>
        <span>{{ date(state.rechecked.startedAt) }} → {{ t('deadline') }} {{ date(state.rechecked.deadline) }}</span>
        <span v-if="state.rechecked.fulfilledAt != null">{{ t('fulfilled') }} {{ date(state.rechecked.fulfilledAt) }}</span>
        <a-tag :color="color(state.rechecked.status)">{{ t(state.rechecked.status) }}</a-tag>
        <span v-if="['late', 'awaitingReview', 'notDue'].includes(state.rechecked.reason)">{{ t(state.rechecked.reason) }}</span>
        <a-button type="link" size="small" @click="drilldown.recheck(true)">{{ t('verifyAgain') }}</a-button>
      </div>
      <div v-if="declared && progress.resultVersion && progress.periodStart != null" class="period">
        <a-button v-if="state.priorResult === undefined" type="link" :loading="state.busy"
                  @click="drilldown.inspect('previous')">{{ t('seePrevious') }}</a-button>
        <template v-else-if="state.priorResult">
          <span>{{ date(state.priorResult.periodStart!, true) }} – {{ date(state.priorResult.periodEnd! - 1, true) }}</span>
          <span>{{ t('checked') }} · {{ date(state.priorResult.checkedAt) }}</span>
          <strong v-if="state.priorResult.reading?.amount != null">
            {{ display(state.priorResult.reading.amount) }} {{ state.priorResult.reading.unit }}
          </strong>
          <strong v-else-if="state.priorResult.output">{{ rate(state.priorResult.output) }}</strong>
          <span v-if="state.priorResult.distribution">{{ t('priorPassed', { n: state.priorResult.distribution.satisfied,
            missed: state.priorResult.distribution.violated, unknown: state.priorResult.distribution.pending + state.priorResult.distribution.unknown }) }}</span>
          <a-tag v-if="state.priorResult.verdict" :color="color(state.priorResult.verdict)">{{ t(state.priorResult.verdict) }}</a-tag>
        </template>
        <span v-else>{{ t('noPrevious') }}</span>
      </div>
      <div v-if="progress.reading" class="measure">
        <strong v-if="progress.reading.amount != null">{{ display(progress.reading.amount) }} {{ progress.reading.unit }}</strong>
        <span v-else>{{ t(progress.reading.empty ? 'notApplicable' : progress.reason === 'notDue' ? 'waitingOutput'
          : progress.reason === 'partialCoverage' ? 'partialWindow' : 'missingOutput') }}</span>
        <span v-if="progress.reading.numerator != null && progress.reading.denominator != null">
          {{ t('countsUsed') }} · {{ display(progress.reading.numerator) }} / {{ display(progress.reading.denominator) }}
        </span>
        <span v-if="progress.reading.asOf">{{ t('dataAsOf') }} · {{ date(progress.reading.asOf) }}</span>
        <div v-if="singleOutput && progress.resultVersion && progress.reading.amount != null && progress.reading.denominator == null">
          <a-button v-if="state.explanation === undefined" type="link" :loading="state.busy" @click="drilldown.inspect('explanation')">{{ t('seeBasis') }}</a-button>
          <span v-else>{{ state.explanation || t('noBasis') }}</span>
        </div>
      </div>
      <a-empty v-else-if="!progress.subjects && !progress.output" :description="t('noResults')" />
      <template v-else>
        <div v-if="progress.output" class="measure">
          <strong v-if="overall || share != null">{{ rate(progress.output) }}</strong>
          <span>{{ t(share != null ? 'share' : timing === 'perPeriod' ? 'dueSlots' : timing === 'perOccurrence' ? 'dueRecords' : 'dueItems') }} · {{ counts(progress.output, share != null) }}</span>
          <a-alert v-if="!lastKnown && (!progress.complete || !progress.output.total)" show-icon type="info"
                   :message="t(!progress.complete ? trial && timing === 'perPeriod' && progress.outlook?.firstFullPeriod ? 'trialScope' : 'scopeGap' : share != null ? 'noApplicable' : 'nothingDue')" />
        </div>
        <div v-for="{ subject, evidence } in trial ? progress.outlook?.examples : []" :key="evidence.status" class="period">
          <a-tag :color="color(evidence.status)">{{ t(evidence.status === 'satisfied' ? 'metExample' : 'gapExample') }}</a-tag>
          <span v-if="state.names.has(keyOf(subject))">{{ nameOf(subject) }}</span>
          <span>{{ t('exampleRange', { from: date(evidence.start), to: date(evidence.deadline), n: evidence.count }) }}</span>
          <span v-if="evidence.fulfilledAt != null && evidence.count === 1">{{ t('actualTime') }} · {{ date(evidence.fulfilledAt) }}</span>
        </div>
        <div v-if="progress.resultVersion && overall && progress.output && temporal" class="period">
          <a-button v-if="state.previous === undefined" type="link" :loading="state.busy"
                    @click="drilldown.inspect('previous')">{{ t('seePrevious') }}</a-button>
          <template v-else-if="state.previous">
            <span>{{ date(state.previous.start, true) }} – {{ date(state.previous.end - 1, true) }}</span>
            <strong>{{ rate(state.previous.output) }}</strong>
            <span>{{ counts(state.previous.output) }}</span>
            <a-tag v-if="state.previous.verdict" :color="color(state.previous.verdict)">{{ t(state.previous.verdict) }}</a-tag>
          </template>
          <span v-else>{{ t('noPrevious') }}</span>
        </div>
        <p v-if="progress.subjects == null && progress.output">{{ t('summaryOnly') }}</p>
        <div v-if="!lastKnown && progress.subjects != null" class="choices">
          <span>{{ t('subjectCount', { n: progress.subjects }) }}</span>
          <a-button v-for="option in choices" :key="option.label" :disabled="!option.count || !progress.resultVersion"
                    :type="state.page && state.dueBefore == null && state.filter === option.value ? 'primary' : 'default'"
                    @click="emit('subjects', option.value)">
            {{ t(option.label) }} {{ option.count }}
          </a-button>
          <a-button v-if="progress.resultVersion" type="link" @click="emit('subjects')">
            {{ t('viewSubjects') }} <AIcon type="RightOutlined" />
          </a-button>
        </div>
        <a-alert v-if="state.namesError" type="warning" show-icon :message="t('namesError')" />
        <a-spin :spinning="state.busy">
          <template v-if="state.page">
            <a-empty v-if="!state.page.items.length" :description="t('noMatches')" />
            <article v-for="item in state.page.items" :key="keyOf(item.subject)">
              <div class="subject">
                <a-button v-if="drilldown.canOpen(item.subject)" type="link" size="small" @click="drilldown.open(item.subject)">
                  {{ nameOf(item.subject) }} <AIcon type="ExportOutlined" />
                </a-button>
                <strong v-else>{{ nameOf(item.subject) }}</strong>
                <a-tag :color="color(item.window?.verdict || item.status)">{{ t(item.window?.verdict || item.status) }}</a-tag>
                <template v-if="item.deadline != null">
                  <span>{{ date(item.startedAt!) }} → {{ t('deadline') }} {{ date(item.deadline) }}</span>
                  <a-tag v-if="progress.periodEnd != null && item.deadline >= progress.periodEnd">{{ t('laterPeriod') }}</a-tag>
                </template>
                <template v-if="item.reading">
                  <span>{{ item.reading.amount == null ? t(item.reading.empty ? 'notApplicable' : 'missingOutput')
                    : display(item.reading.amount) + ' ' + item.reading.unit }}</span>
                  <span v-if="item.gap != null && item.gap > 0">
                    {{ t('shortfall') }} {{ display(item.gap) }} {{ item.percentageGap ? t('points') : item.reading.unit }}
                  </span>
                  <small v-if="item.reading.asOf">{{ t('dataAsOf') }} · {{ date(item.reading.asOf) }}</small>
                </template>
                <span v-else-if="item.window">{{ rate(item.window.output) }} · {{ counts(item.window.output) }}</span>
                <span v-else-if="item.reason && reason(item) !== t(item.status)">{{ reason(item) }}</span>
                <a-button v-if="!item.reading" type="link" size="small" :aria-expanded="same(item.subject)" @click="emit('evidence', item.subject)">
                  {{ t(item.deadline == null ? 'showEvidence' : item.reason === 'awaitingReview' ? 'followReview' : 'seeHandling') }} <AIcon :type="same(item.subject) ? 'UpOutlined' : 'DownOutlined'" />
                </a-button>
              </div>
              <div v-if="same(item.subject) && state.evidence" class="records">
                <div v-if="state.evidence.whatIf && item.deadline != null" class="period">
                  <small>{{ t('projectionAssumption', { at: date(progress.checkedAt) }) }}</small>
                  <span v-for="s in outcomes" :key="s">{{ t('if_' + s) }} · {{ state.evidence.whatIf[s].satisfied }}/{{ state.evidence.whatIf[s].total }}
                    <a-tag :color="color(state.evidence.whatIf[s].verdict)">{{ t(state.evidence.whatIf[s].verdict) }}</a-tag>
                  </span>
                </div>
                <a-button v-if="state.evidence.obligation" type="link" size="small" :disabled="state.busy"
                          @click="drilldown.recheck(true)">{{ t('verifyAgain') }}</a-button>
                <div>{{ date(item.checkedAt) }}
                  <a-button v-if="state.evidence.witness && drilldown.canOpen(state.evidence.witness)" type="link" size="small"
                            @click="drilldown.open(state.evidence.witness)">{{ nameOf(state.evidence.witness) }} <AIcon type="ExportOutlined" /></a-button>
                  <span v-else-if="state.evidence.witness"> · {{ nameOf(state.evidence.witness) }}</span>
                </div>
                <small v-if="state.evidence.handlingUnavailable">{{ t('handlingUnavailable') }}</small>
                <div v-for="candidate in state.evidence.handling?.filter(c => c.type !== state.evidence?.witness?.type || c.id !== state.evidence?.witness?.id)" :key="candidate.type + ':' + candidate.id">
                  {{ t('candidateRecord') }} ·
                  <a-button v-if="drilldown.canOpen(candidate)" type="link" size="small"
                            @click="drilldown.open(candidate)">{{ nameOf(candidate) }} <AIcon type="ExportOutlined" /></a-button>
                  <span v-else>{{ nameOf(candidate) }}</span>
                </div>
                <div v-for="(line, index) in state.evidence.items" :key="index">
                  {{ date(line.start) }} · {{ t('deadline') }} {{ date(line.deadline) }} · {{ t(line.status) }}
                  <span v-if="line.count > 1"> · {{ t('intervals', { n: line.count }) }}</span>
                  <span v-else-if="line.fulfilledAt != null"> · {{ t('fulfilled') }} {{ date(line.fulfilledAt) }}</span>
                  <a-button v-if="line.witness && drilldown.canOpen(line.witness)" type="link" size="small"
                            @click="drilldown.open(line.witness)">{{ nameOf(line.witness) }} <AIcon type="ExportOutlined" /></a-button>
                  <span v-else-if="line.witness"> · {{ nameOf(line.witness) }}</span>
                </div>
                <a-space v-if="state.records.length > 1 || state.evidence.next">
                  <a-button size="small" :disabled="state.records.length < 2" @click="emit('evidence', item.subject, 'previous')">{{ t('priorPage') }}</a-button>
                  <a-button size="small" :disabled="!state.evidence.next" @click="emit('evidence', item.subject, 'next')">{{ t('nextPage') }}</a-button>
                </a-space>
              </div>
            </article>
            <a-space v-if="state.prior.length > 1 || state.page.next">
              <a-button :disabled="state.prior.length < 2" @click="emit('subjects', state.filter, 'previous')">{{ t('priorPage') }}</a-button>
              <a-button :disabled="!state.page.next" @click="emit('subjects', state.filter, 'next')">{{ t('nextPage') }}</a-button>
            </a-space>
          </template>
        </a-spin>
      </template>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { limitText, type Boundary, colors, explain, type Operation, type ObjectId, type Progress, type Rate, type Subject, type Verdict } from './model'
import type { GoalDrilldown } from './useGoalResults'
import { rateText } from './reviews'
import { messages } from './messages'

const props = defineProps<{ pendingItems?: boolean; dueBefore?: number; trial?: boolean; timing?: 'perPeriod' | 'perOccurrence'; progress: Progress; drilldown: GoalDrilldown; operation?: Operation; details: Record<string, string>; minimum?: number; share?: number; zone?: string; declared?: boolean; singleOutput?: boolean; temporal?: boolean; boundary?: Boundary }>()
const emit = defineEmits<{
  subjects: [filter?: Verdict, step?: 'next' | 'previous']
  evidence: [subject: ObjectId, step?: 'next' | 'previous']
}>()
const { t, locale } = useI18n({ useScope: 'local', messages })
const state = computed(() => props.drilldown.state)
const outcomes = ['onTime', 'late'] as const
const reach = computed(() => props.progress.outlook?.reachability)
const limit = computed(() => state.value.dueBefore ?? (props.dueBefore && props.dueBefore > props.progress.checkedAt
  ? props.dueBefore : props.progress.outlook?.nextDeadline))
function chooseLimit(value: unknown) {
  if (value) void props.drilldown.showPending(Number(value))
}
const lastKnown = computed(() => props.progress.problem === 'sourceUnavailable' &&
  !!(props.progress.output || props.progress.reading || props.progress.distribution))
const overall = computed(() => props.progress.level === 'root')
const choices = computed(() => {
  const c = props.progress.distribution
  if (overall.value || !c) return []
  const timed = props.minimum != null || !!props.boundary
  return [
    { label: timed ? 'missed' : 'violated', value: 'missed', count: c.violated },
    { label: 'awaiting', value: 'undecided', count: c.pending + c.unknown },
    { label: timed ? 'achieved' : 'satisfied', value: 'achieved', count: c.satisfied },
    { label: timed ? 'notApplicable' : 'excluded', value: 'notApplicable', count: c.excluded },
  ] satisfies { label: string; value: Verdict; count: number }[]
})
const keyOf = (object: ObjectId) => object.type + ':' + object.id
const nameOf = (object: ObjectId) => state.value.names.get(keyOf(object)) || t('noName')
const same = (object: ObjectId) => !!state.value.active && keyOf(state.value.active) === keyOf(object)
const color = (key: string) => key === 'achieved' ? 'success' : key === 'missed' ? 'error' : colors[key]
function reason(item: Subject) {
  const record = same(item.subject) ? state.value.evidence : undefined
  if (record && !item.window && item.deadline == null && props.operation) {
    const key = explain({ ...item, candidates: record.candidates, witness: record.witness }, props.operation)
    return props.details[key] || t(key)
  }
  return t(['notDue', 'late', 'unresolvedTime', 'awaitingReview', 'incomplete'].includes(item.reason) ? item.reason : item.status)
}
const display = (value: number) => value.toLocaleString(locale.value.replace('_', '-'), { maximumSignificantDigits: 15 })
function date(value: number, short = false) {
  return new Date(value).toLocaleString(locale.value.replace('_', '-'), {
    dateStyle: 'medium', timeStyle: short ? undefined : 'short', timeZone: props.zone,
  })
}
const rate = (o: Rate['output']) => rateText(o, locale.value, t)
function counts(o: Rate['output'], subjects = false) {
  return t(subjects ? 'subjectCounts' : 'counts', { s: o.satisfied, n: o.total, v: o.violated, p: o.pending, u: o.unknown, x: o.excluded })
}
</script>

<style scoped>
.results { display: grid; gap: 16px; min-width: 0; margin-top: 16px; }
.period, .summary, .choices, .subject { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.period { color: rgba(0, 0, 0, .55); font-size: 13px; }
.measure, .records { display: grid; gap: 8px; padding: 12px 16px; background: var(--ant-primary-1, #f5f8fc); border-radius: 6px; }
.measure strong { font-size: 24px; }
article { padding: 12px 0; border-top: 1px solid #f0f0f0; overflow-wrap: anywhere; }
.subject strong { min-width: 120px; }
.subject button { margin-left: auto; }
.records { margin-top: 10px; }
</style>
