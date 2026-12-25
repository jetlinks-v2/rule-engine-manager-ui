<template>
  <a-button v-if="!deviations && !original && !report && missingPeriod" :disabled="busy" @click="openMissing">
    {{ t('focus_missing') }} · {{ periodDate(missingPeriod.start, missingPeriod.zone) }}
  </a-button>
  <a-button v-if="!deviations && !original && !report" :disabled="busy" @click="view.show()">
    <template #icon><AIcon type="HistoryOutlined" /></template>{{ t('reviews') }}
  </a-button>
  <a-drawer :title="t('reviews')" :open="view.open" width="min(100%, 720px)" :closable="!view.saving"
            :mask-closable="!view.saving" :keyboard="!view.saving" @close="view.close">
    <div class="line">
      <strong>{{ goal.definition.name }}</strong>
      <a-popconfirm v-if="!original && view.request('check', true)" :title="t('checkNowHint')" :ok-text="t('checkNow')"
                    :cancel-text="t('cancel')" @confirm="view.save('check', true)">
        <a-button :disabled="view.busy">{{ t('checkNow') }}</a-button>
      </a-popconfirm>
    </div>
    <a-alert v-if="view.error" show-icon type="warning" :message="t(view.error)">
      <template #action><a-button size="small" :disabled="view.busy" @click="original ? view.close() : view.show()">{{ t(original ? 'returnRange' : 'refresh') }}</a-button></template>
    </a-alert>
    <a-spin :spinning="view.busy">
      <a-space v-if="!original" wrap>
        <a-button :disabled="view.busy" @click="openCalendar">{{ t('byPeriod') }}</a-button>
        <a-button v-if="goal.attention?.evidence || goal.attention?.confirmation || goal.attention?.recheck || goal.attention?.handlingPeriod != null"
                  @click="view.pendingPeriods()">{{ t('openPeriods') }}</a-button>
        <a-button v-if="!assessed && goal.progress?.resultVersion && !goal.definition.metric && (goal.definition.requirementRef
          || !goal.definition.requirement?.timing || goal.definition.requirement.timing.type === 'perOccurrence')"
                  @click="view.occurrences()">{{ t('currentEvents') }}</a-button>
        <a-button v-if="view.selected?.progress.periodStart != null && (view.selected.revision === (goal.lifecycle?.activeRevision ?? goal.revision) || view.selectedPart?.writable)"
                  @click="view.occurrences(true)">{{ t('periodEvents') }}</a-button>
      </a-space>
      <section v-if="view.calendar">
        <div v-if="!original" class="line">
          <a-range-picker :value="dates" :allow-clear="false" :disabled="view.busy" @change="changeRange" />
          <a-button v-if="view.calendar.next" :disabled="view.busy" @click="morePeriods">{{ t('nextPage') }}</a-button>
        </div>
        <a-alert v-if="!view.calendar.complete" type="warning" show-icon :message="t('unknownPeriods')" />
        <p v-else-if="!original">{{ t('pageCoverage', { total: view.calendar.expected, done: view.calendar.evaluated }) }}</p>
        <a-empty v-if="!view.calendar.items.length && view.calendar.complete" :description="t('noPeriods')" />
        <article v-for="period in view.calendar.items" :key="period.start + '/' + period.end">
          <div class="line">
            <a-tag v-if="period.settled != null" :color="period.settled ? 'success' : 'warning'">{{ t(period.settled ? 'settled' : 'unsettled') }}</a-tag>
            <strong>{{ periodDate(period.start, period.zone) }} – {{ periodDate(period.end - 1, period.zone) }}</strong>
            <a-tag :color="period.state === 'missing' || period.state === 'pending' ? 'warning' : 'default'">
              {{ t('period_' + period.state) }}
            </a-tag>
          </div>
          <a-space v-for="part in period.parts" :key="part.revision + '/' + part.sourceRevision" wrap>
            <span>{{ t('periodVersion', { target: part.revision, source: part.sourceRevision }) }}</span>
            <span v-if="part.standard?.minimum != null">≥ {{ part.standard.minimum }}%</span>
            <span v-if="part.verdict">{{ t(part.verdict === 'achieved' ? 'satisfied' : part.verdict === 'missed' ? 'violated' : part.verdict) }}</span>
            <span v-if="part.effectiveReviewId && part.effectiveReviewId === part.reviewId && !part.confirmation">{{ t('automaticReview') }}</span>
            <span v-if="part.retained">{{ t('retainReview') }} · {{ part.retained.operator }} · {{ periodDate(part.retained.recordedAt, period.zone) }} · {{ part.retained.reason }}</span>
            <span v-for="focus in part.reasons" :key="focus">{{ t('focus_' + focus) }}</span>
            <a-button v-if="part.reviewId" size="small" type="link" @click="view.openPart(part, part.reviewId)">{{ t('chosenReview') }}</a-button>
            <a-button v-if="part.confirmation && part.confirmation !== part.reviewId" size="small" type="link"
                      @click="view.openPart(part, part.confirmation)">{{ t('lockedReview') }}</a-button>
            <span v-if="!part.reviewId && !part.canCheck && period.state === 'missing'">{{ t(part.restriction ? 'restriction_' + part.restriction : 'unprovenPeriod') }}</span>
            <span v-else-if="part.reviewId && !part.writable && period.state !== 'ongoing' && period.state !== 'upcoming'">{{ t(part.restriction ? 'restriction_' + part.restriction : 'readOnlyPeriod') }}</span>
            <a-popconfirm v-if="editable && part.canCheck" :title="t('fillHint')" @confirm="view.fill(part)">
              <a-button size="small" :disabled="view.busy">{{ t('fillPeriod') }}</a-button>
            </a-popconfirm>
          </a-space>
        </article>
      </section>
      <section v-if="view.periods">
        <a-empty v-if="!view.periods.items.length" :description="t('noDeviations')" />
        <div v-for="period in view.periods.items" :key="period.reviewId">
          <a-button type="link" @click="view.openPeriod(period.reviewId)">
            {{ new Date(period.periodStart).toLocaleString(locale) }} · {{ period.reasons.map(r => t('focus_' + r)).join(' · ') }}
          </a-button>
        </div>
        <a-button v-if="view.periods.next" type="link" @click="view.pendingPeriods(view.periods.next)">{{ t('nextPage') }}</a-button>
      </section>
      <section v-if="view.events">
        <h4>{{ t('deviations') }}</h4>
        <a-empty v-if="!view.events.items.length" :description="t('noDeviations')" />
        <article v-for="item in view.events.items" :key="item.id">
          <div class="line">
            <a-tag v-if="view.originalEvent === item" color="blue">{{ t('originalEvent') }}</a-tag>
            <a-tag>{{ t('change_' + item.event.change) }}</a-tag>
            <a-button v-if="view.eventLinks.canOpen(item.event.subject)" type="link" size="small"
                      @click="view.openEvent(item)">{{ subjectName(item.event.subject) }} ↗</a-button>
            <span v-else>{{ subjectName(item.event.subject) }}</span>
            <span>{{ new Date(item.event.observedAt).toLocaleString(locale) }}</span>
            <a-button v-if="traceEnabled && (!assessed || view.eventQuery?.reviewId)" type="link" size="small"
                      :disabled="view.busy" @click="view.showTrace(item, assessed)">{{ t('showTrace') }}</a-button>
            <a-button v-if="traceEnabled && previousReviewId && report && view.eventQuery?.reviewId === report"
                      type="link" size="small" :disabled="view.busy" @click="view.showTrace(item, assessed, previousReviewId)">
              {{ t('includePrevious') }}
            </a-button>
            <a-popconfirm v-if="view.targeted(item)" :title="t('checkNowHint')" @confirm="view.recheck(item)">
              <a-button size="small" :disabled="view.busy">{{ t('checkItem') }}</a-button>
            </a-popconfirm>
          </div>
          <section v-if="view.trace?.id === item.id && view.trace.page.trace" class="trace" aria-live="polite">
            <strong>{{ t('trace_' + view.trace.page.trace.state) }}</strong>
            <span v-for="why in view.trace.page.trace.reasons" :key="why">
              <template v-if="why !== 'late' || !view.trace.page.items[0]?.followUp"> · {{ t('trace_' + why) }}</template>
            </span>
            <div v-for="(step, index) in view.trace.page.items" :key="index" class="line">
              <a-tag>{{ t('change_' + step.event.change) }}</a-tag>
              <span v-if="step.reviewId && step.reviewId === previousReviewId">{{ t('tracePrevious') }}</span>
              <span>{{ new Date(step.event.observedAt).toLocaleString(locale) }}</span>
              <template v-if="step.event.fact">
                <span>{{ factReason(step.event.fact.reason) }}</span>
                <span v-if="step.event.fact.startedAt != null">{{ t('traceStart') }} {{ new Date(step.event.fact.startedAt).toLocaleString(locale) }}</span>
                <span v-if="step.event.fact.deadline != null">{{ t('deadline') }} {{ new Date(step.event.fact.deadline).toLocaleString(locale) }}</span>
                <span v-if="step.event.fact.fulfilledAt != null">{{ t('fulfilled') }} {{ new Date(step.event.fact.fulfilledAt).toLocaleString(locale) }}</span>
                <a-tag v-if="step.handling" color="warning">{{ t('focus_handling') }}</a-tag>
                <template v-if="step.followUp">
                  <a-tag :color="step.followUp.late ? 'warning' : 'success'">{{ t(step.followUp.late ? 'trace_late' : 'traceTimely') }}</a-tag>
                  <a-button v-if="canFollow && step.reviewId === view.selected?.id" type="link" size="small" :disabled="view.busy"
                            @click="follow(step.event.subject, step.event.fact.startedAt)">{{ t('actionReview') }}</a-button>
                  <span v-if="step.followUp.window">{{ t('actionWindow_' + step.followUp.window) }}</span>
                </template>
              </template>
            </div>
          </section>
          <template v-else>
            <span v-if="item.event.fact">{{ factReason(item.event.fact.reason) }}</span>
            <span v-if="item.event.periodStart != null"> · {{ t('originalPeriod') }} {{ new Date(item.event.periodStart).toLocaleString(locale) }}</span>
            <span v-if="item.event.fact?.fulfilledAt != null"> · {{ t('fulfilled') }} {{ new Date(item.event.fact.fulfilledAt).toLocaleString(locale) }}</span>
          </template>
        </article>
        <a-button v-if="view.events.next" type="link" @click="view.occurrences(!!view.eventQuery?.reviewId, view.events.next)">{{ t('nextPage') }}</a-button>
      </section>
      <p v-if="view.selected?.difference">
        {{ t('changesSince') }} · {{ view.selected.difference.subject.id }} ·
        {{ factReason(view.selected.difference.before?.reason) }} → {{ factReason(view.selected.difference.after?.reason) }}
      </p>
      <a-empty v-if="!view.calendar && !view.events && !view.periods && !view.items.length && !view.busy && !view.error"
               :description="t('noReviews')" />
      <div v-if="view.items.length" class="line">
        <a-select class="versions" :aria-label="t('reviews')" :value="view.selected?.id" :disabled="view.busy" @change="choose">
          <a-select-option v-for="item in view.items" :key="item.id" :value="item.id">
            {{ reviewTime(item, item.recordedAt, locale) }} · {{ t('review_' + item.action) }} · {{ item.definition.name }}
          </a-select-option>
        </a-select>
        <a-button v-if="view.next" :disabled="view.busy" @click="view.show(true)">{{ t('more') }}</a-button>
      </div>
      <template v-if="view.selected">
        <div class="line">
          <a-tag :color="view.selected.confirmed ? 'success' : 'default'">{{ t(view.selected.confirmed ? 'lockedReview' : view.selectedPart?.effectiveReviewId === view.selected.id ? 'automaticReview' : 'initialReview') }}</a-tag>
          <a-button v-if="view.selected.previousId" type="link" :disabled="view.busy" @click="view.compare">
            {{ t(view.previous ? 'hideOriginal' : 'showOriginal') }}
          </a-button>
          <a-button v-if="view.selected.confirmed" type="link" :disabled="view.busy" @click="view.download(exportReport)">
            <template #icon><AIcon type="DownloadOutlined" /></template>{{ t('downloadReview') }}
          </a-button>
        </div>
        <section v-for="record in records" :key="record.id">
          <h4 v-if="view.previous">{{ t(record.id === view.previous.id ? 'originalReview' : 'chosenReview') }}</h4>
          <a-descriptions bordered size="small" :column="1">
            <a-descriptions-item v-for="[label, value] in reviewRows(record, locale, t)" :key="label" :label="label">
              {{ value }}
            </a-descriptions-item>
          </a-descriptions>
          <GoalAttribution v-if="record.attribution" :value="record.attribution" historical />
        </section>
        <template v-if="view.previous && (view.selected.basis?.requirement?.timing ||
            view.selected.definition.metric && view.selected.progress.level === 'subject' && view.selected.definition.metric.source?.form !== 'distribution') && view.selected.progress.periodStart != null">
          <a-button v-if="!view.changes" type="link" :disabled="view.busy" @click="view.compareChanges()">{{ t('showChanges') }}</a-button>
          <template v-else>
            <p v-if="!view.changes.items.length && !view.changes.next">{{ t('noItemChanges') }}</p>
            <article v-for="diff in view.changes.items" :key="diff.subject.type + ':' + diff.subject.id">
              {{ differenceText(diff, view.selected) }}
            </article>
            <a-button v-if="view.changes.next" type="link" :disabled="view.busy" @click="view.compareChanges(view.changes.next)">{{ t('nextPage') }}</a-button>
          </template>
        </template>
        <a-button v-if="!view.subjects && (!view.selected.definition.metric ||
          view.selected.progress.level === 'subject' && view.selected.definition.metric.source?.form !== 'distribution')" type="link" :disabled="view.busy" @click="view.showSubjects()">
          {{ t('reviewSubjects') }} <AIcon type="RightOutlined" />
        </a-button>
        <section v-else-if="view.subjects">
          <a-alert v-if="view.namesError" show-icon type="warning" :message="t('namesError')" />
          <a-empty v-if="!view.subjects.items.length" :description="t('noEvidence')" />
          <article v-for="(item, index) in view.subjects.items" :key="index">
            <div class="line">
              <a-tag :color="colors[item.status]">{{ t(item.status) }}</a-tag>
              <span v-if="reviewReason(item.reason)">{{ t(reviewReason(item.reason)!) }}</span>
              <span v-if="item.reading">{{ measurement(item.reading) }}</span>
              <span v-if="item.count > 1">{{ t('intervals', { n: item.count }) }}</span>
            </div>
            <small v-if="item.handlingUnavailable">{{ t('handlingUnavailable') }}</small>
            <div v-for="{ role, object } in references(item)" :key="role + object.type + object.id">
              {{ t(role) }} ·
              <a-button v-if="view.canOpen(object)" size="small" type="link" :disabled="view.busy" @click="view.openItem(object, item.subject)">
                {{ label(object) }} <AIcon type="ExportOutlined" />
              </a-button>
              <span v-else>{{ label(object) }}</span>
            </div>
            <div v-if="item.deadline != null">{{ t('deadline') }} · {{ reviewTime(view.selected, item.deadline, locale) }}</div>
            <a-button v-if="canFollow && item.witness && item.fulfilledAt != null && (!assessed ||
                         assessed.type === item.assessed?.type && assessed.id === item.assessed?.id)"
                      type="link" size="small" :disabled="view.busy" @click="follow(item.subject)">{{ t('actionReview') }}</a-button>
            <div v-if="item.fulfilledAt != null">{{ t('fulfilled') }} · {{ reviewTime(view.selected, item.fulfilledAt, locale) }}</div>
          </article>
          <div v-if="view.pages.length > 1 || view.subjects.next" class="line">
            <a-button :disabled="view.busy || view.pages.length < 2" @click="view.showSubjects('previous')">{{ t('priorPage') }}</a-button>
            <a-button :disabled="view.busy || !view.subjects.next" @click="view.showSubjects('next')">{{ t('nextPage') }}</a-button>
          </div>
        </section>
        <template v-if="view.writable">
          <div class="line">
            <a-button v-if="view.request('check')" :disabled="view.busy" @click="view.save('check')">{{ t('checkPeriod') }}</a-button>
            <a-popconfirm v-if="view.request('confirm')" :title="t('lockHint')" :ok-text="t('lockReview')"
                          :cancel-text="t('cancel')" @confirm="view.save('confirm')">
              <a-button type="primary" :disabled="view.busy">{{ t('lockReview') }}</a-button>
            </a-popconfirm>
            <a-button v-if="view.canPreview && view.selected.progress.periodStart != null &&
                              view.selected.progress.periodEnd != null && !view.correcting" :disabled="view.busy" @click="view.previewChange()">
              {{ t('previewChanges') }}
            </a-button>
          </div>
          <template v-if="view.correcting && view.impact">
            <h4>{{ t('previewChanges') }}</h4>
            <a-descriptions bordered size="small" :column="1">
              <a-descriptions-item v-for="[label, value] in impactRows" :key="label" :label="label">
                {{ value }}
              </a-descriptions-item>
            </a-descriptions>
            <p v-if="view.impact.rangeChanged != null">{{ t(view.impact.rangeChanged ? 'scopeRevised' : 'scopeStable') }}</p>
            <GoalAttribution v-if="view.impact.attribution" :value="view.impact.attribution" historical />
            <div v-for="change in view.impact.populationChanges" :key="JSON.stringify(change.assessed) || 'unknown'">
              {{ t('roster_' + change.kind) }} {{ change.assessed?.id }}
            </div>
            <article v-for="diff in view.impact.changes" :key="diff.subject.type + ':' + diff.subject.id">
              {{ differenceText(diff, view.selected) }}
            </article>
            <small v-if="view.impact.hasMoreChanges">{{ t('sampleChanges') }}</small>
            <p>{{ t('correctHint') }}</p>
            <a-textarea v-model:value="view.reason" :maxlength="512" :disabled="view.busy" :rows="3"
                        :placeholder="t('correctionReason')" :aria-label="t('correctionReason')" />
            <div class="line">
              <a-button v-if="view.impact.canRetain" :disabled="!view.request('retain') || view.busy" @click="view.save('retain')">{{ t('retainReview') }}</a-button>
              <a-button type="primary" :disabled="!view.request('correct') || view.busy" @click="view.save('correct')">{{ t('submitCorrection') }}</a-button>
              <a-button :disabled="view.busy" @click="view.correcting = false; view.reason = ''">{{ t('cancel') }}</a-button>
            </div>
          </template>
        </template>
      </template>
    </a-spin>
  </a-drawer>
</template>

<script setup lang="ts">
import dayjs, { type Dayjs } from 'dayjs'
import { computed, reactive, shallowRef, toRef, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { downloadFileByUrl } from '@jetlinks-web/utils'
import { messages } from './messages'
import { colors, type Attention, type Goal, type ObjectId } from './model'
import { reviewRows, reviewTime, reviewText, reviewReason, type Review, type OriginalPeriod, type Difference, type ChangeFact, type ReviewSubject } from './reviews'
import { onGoalReturn } from './useGoalResults'
import type { ActionReview, ReviewReturn } from './reviews'
import { useGoalReviews } from './useGoalReviews'
import GoalAttribution from './GoalAttribution.vue'

const props = defineProps<{ goal: Goal; editable: boolean; busy: boolean; report?: string; resume?: ReviewReturn; followEnabled?: boolean; traceEnabled?: boolean; assessed?: ObjectId; previousReviewId?: string; deviations?: boolean; original?: OriginalPeriod; missing?: Attention['missingPeriod'] }>()
const emit = defineEmits<{ denied: []; refresh: [location?: ReviewReturn]; follow: [action: ActionReview] }>()
const { t, locale } = useI18n({ useScope: 'local', messages })
const view = reactive(useGoalReviews(toRef(props, 'goal'), toRef(props, 'editable'), () => emit('denied'), location => emit('refresh', location)))
const canFollow = computed(() => {
  const row = view.selected
  return props.followEnabled && row && (row.confirmed || row.definition.confirmation === 'automatic') &&
    (row.basis || row.definition).requirement?.timing?.type === 'perOccurrence' &&
    row.progress.periodStart != null && row.progress.periodEnd != null &&
    (!view.selectedPart || view.selectedPart.effectiveReviewId === row.id)
})
function follow(subject: ObjectId, startedAt?: number) {
  const row = view.selected
  if (!row || !canFollow.value || view.busy) return
  const { periodStart, periodEnd } = row.progress
  if (periodStart == null || periodEnd == null) return
  const input = { goalId: props.goal.id, start: periodStart, end: periodEnd,
    selection: { reviewId: row.id, subject, startedAt } }
  view.close()
  emit('follow', input)
}
onGoalReturn(view.returned)
defineExpose({ resume: view.resume })
onMounted(() => props.resume ? view.resume(props.resume) : props.deviations ? view.openDeviations() : props.original ? view.openOriginal(props.original) : props.report && view.openReport(props.report))
const dates = shallowRef<[Dayjs, Dayjs]>([dayjs().subtract(11, 'month').startOf('month'), dayjs().endOf('day')])
// 列表可能从更早的受限页续查。定位只用于按原窗口重新取权，不携带处理凭据。
const missingPeriod = computed(() => props.goal.attention?.missingPeriod || props.missing)
function openMissing() {
  const period = missingPeriod.value
  if (!period) return
  dates.value = [dayjs(period.start), dayjs(period.end - 1)]
  view.open = true
  view.byPeriod([period.start, period.end])
}
function openCalendar() {
  view.byPeriod([dates.value[0].startOf('day').valueOf(), dates.value[1].add(1, 'day').startOf('day').valueOf()])
}
function changeRange(value: [Dayjs, Dayjs] | null) {
  if (!value?.[0] || !value[1]) return
  dates.value = value
  openCalendar()
}
function morePeriods() {
  if (view.range && view.calendar?.next) view.byPeriod(view.range, view.calendar.next)
}
function periodDate(time: number, zone?: string) {
  return new Date(time).toLocaleDateString(locale.value.replace('_', '-'), { timeZone: zone || 'UTC' })
}
const impactRows = computed(() => {
  if (!view.impact || !view.selected) return []
  const trial = { ...view.selected, confirmed: false, progress: view.impact.progress, attribution: view.impact.attribution }
  return reviewRows(trial, locale.value, t, true)
})
const subjectName = (object: ObjectId) => view.eventNames.get(object.type + ':' + object.id) || object.id
function factReason(value?: string) {
  const key = value && reviewReason(value)
  return key ? t(key) : '—'
}
const records = computed(() => view.selected ? (view.previous ? [view.selected, view.previous] : [view.selected]) : [])
function measurement(reading: NonNullable<Difference['beforeReading']>) {
  const actual = reading.amount == null ? t(reading.empty ? 'notApplicable' : 'missingOutput') : reading.amount + ' ' + reading.unit
  return reading.numerator != null && reading.denominator != null ? actual + ' (' + reading.numerator + '/' + reading.denominator + ')' : actual
}
function differenceText(change: Difference, review: Review) {
  const object = (value: ObjectId) => value.type + '/' + value.id
  function describe(fact?: ChangeFact, reading?: Difference['beforeReading']) {
    if (reading) return measurement(reading)
    if (!fact) return '—'
    const parts = [factReason(fact.reason)]
    if (fact.assessed) parts.push(t('reviewAssessed') + ' ' + object(fact.assessed))
    if (fact.deadline != null) parts.push(t('deadline') + ' ' + reviewTime(review, fact.deadline, locale.value))
    if (fact.fulfilledAt != null) parts.push(t('fulfilled') + ' ' + reviewTime(review, fact.fulfilledAt, locale.value))
    if (fact.witness) parts.push(t('reviewWitness') + ' ' + object(fact.witness))
    if (fact.candidates?.length) parts.push(t('candidateRecord') + ' ' + fact.candidates.map(object).join(', '))
    return parts.join(' · ')
  }
  return object(change.subject) + ' · ' + describe(change.before, change.beforeReading) + ' → ' + describe(change.after, change.afterReading)
}
function references(item: ReviewSubject) {
  const values = [{ role: 'subject', object: item.subject }]
  if (item.assessed) values.push({ role: 'reviewAssessed', object: item.assessed })
  for (const object of item.handling || []) {
    if (item.witness?.type !== object.type || item.witness.id !== object.id) values.push({ role: 'candidateRecord', object })
  }
  if (item.witness) values.push({ role: 'reviewWitness', object: item.witness })
  return values
}
const label = (object: ObjectId) => view.names.get(object.type + ':' + object.id) || object.id
function choose(id: unknown) {
  if (typeof id === 'string') void view.select(id)
}
function exportReport(row: Review) {
  const content = reviewText(row, locale.value, t)
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  try {
    downloadFileByUrl(url, row.definition.name.replace(/[\\/:*?"<>|]/g, '_') + '-' + row.recordedAt, 'txt')
  } finally {
    URL.revokeObjectURL(url)
  }
}
</script>
<style scoped>
.trace { margin-block: 10px; padding: 12px; background: var(--ant-color-fill-quaternary, #f7f8fa); border-radius: 6px }
.line { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin: 16px 0; overflow-wrap: anywhere; }
.versions { min-width: 180px; flex: 1; }
article { padding-bottom: 12px; border-bottom: 1px solid var(--ant-color-border-secondary, #eee); line-height: 1.8; }
article .line { justify-content: flex-start; margin-bottom: 4px; }
section { margin-top: 16px; overflow-wrap: anywhere; }
</style>
