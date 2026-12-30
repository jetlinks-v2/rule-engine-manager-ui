<template>
  <a-button :disabled="disabled" @click="show">{{ t('portfolio') }}</a-button>
  <a-drawer :title="t('portfolio')" :open="open" width="min(100%, 840px)" @close="close()">
    <a-space direction="vertical" class="wide" size="middle">
      <a-radio-group v-model:value="mode" button-style="solid">
        <a-radio-button value="openPeriods">{{ t('outstandingHistory') }}</a-radio-button>
        <a-radio-button value="currentOwner">{{ t('currentOwner') }}</a-radio-button>
        <a-radio-button value="originalOwner">{{ t('originalOwner') }}</a-radio-button>
        <a-radio-button value="goals">{{ t('goalPicker') }}</a-radio-button>
        <a-radio-button value="scope">{{ t('scopePicker') }}</a-radio-button>
        <a-radio-button value="history">{{ t('historicalPicker') }}</a-radio-button>
        <a-radio-button value="assessed">{{ t('unitPicker') }}</a-radio-button>
      </a-radio-group>
      <a-select v-if="mode === 'goals'" v-model:value="ids" class="wide" mode="multiple"
                option-filter-prop="label" :placeholder="t('selectedGoals')" :aria-label="t('selectedGoals')"
                :options="items.map(item => ({ label: item.name, value: item.id, disabled: ids.length >= 100 && !ids.includes(item.id) }))" />
      <a-alert v-else-if="mode === 'openPeriods'" type="info" show-icon :message="t('historyHint')" />
      <a-space v-else wrap>
        <a-select v-model:value="type" show-search option-filter-prop="label" :placeholder="t('objectKind')"
                  :options="types.items.value" :loading="types.loading.value" style="width: 210px" />
        <a-select v-model:value="id" show-search :filter-option="false" :disabled="!type" :placeholder="t('chooseValue')"
                  :options="objects.objects.value" :loading="objects.searching.value" style="width: 240px"
                  @search="objects.search" @popupScroll="objects.scroll" />
      </a-space>
      <a-space v-if="mode === 'history' || mode === 'goals'" wrap>
        <a-checkbox v-model:checked="filterUnit">{{ t('filterUnit') }}</a-checkbox>
        <template v-if="filterUnit">
          <a-checkbox v-model:checked="verifyUnit">{{ t('verifyUnit') }}</a-checkbox>
          <a-select v-model:value="unitType" show-search option-filter-prop="label" :placeholder="t('objectKind')"
                    :options="types.items.value" :loading="types.loading.value" style="width: 210px" />
          <a-select v-model:value="unit" show-search :filter-option="false" :disabled="!unitType" :placeholder="t('unitPicker')"
                    :options="units.objects.value" :loading="units.searching.value" style="width: 240px"
                    @search="units.search" @popupScroll="units.scroll" />
        </template>
      </a-space>
      <a-space wrap>
        <a-select :value="attention" allow-clear :placeholder="t('openReason')" style="min-width: 145px"
                  :options="openReasons.map(value => ({ value, label: t('focus_' + value) }))" @change="focus" />
        <a-range-picker v-model:value="dates" :allow-clear="false" />
        <a-button type="primary" :disabled="!query" :loading="busy" @click="load()">{{ t('reviewRange') }}</a-button>
      </a-space>
      <a-alert v-if="error || types.failed.value || objects.searchFailed.value || units.searchFailed.value" type="warning" show-icon
               :message="t(error || 'catalogError')" />
      <template v-if="page">
        <a-space v-if="comparison?.comparison" direction="vertical" class="wide">
          <a-space wrap>
            <a-button type="link" :disabled="busy" @click="comparison = undefined">{{ t('returnRange') }}</a-button>
            <strong>{{ t('comparisonRange') }}</strong>
            <span v-if="assessed">{{ t('unitPicker') }} · {{ assessed.id }}</span>
            <small>{{ t('proofCutoff', { date: new Date(comparison.comparison.asOf).toLocaleString(locale) }) }}</small>
          </a-space>
          <template v-if="action">
            <span v-if="action.fulfilledAt != null">
              {{ t('fulfilled') }} {{ new Date(action.fulfilledAt).toLocaleString(locale) }} · {{ t(action.late ? 'trace_late' : 'traceTimely') }}
              <span v-if="!action.windows.some(w => w.window === 'after')"> · {{ t('actionWaiting') }}</span>
            </span>
            <span v-else>{{ t('actionUnavailable') }}</span>
          </template>
          <a-alert v-if="comparison.comparison.limited || !pairs.size" type="info" show-icon
                   :message="t(comparison.comparison.limited ? 'comparisonLimit' : 'comparisonShort')" />
        </a-space>
        <template v-else>
        <a-alert v-if="!page.complete" type="warning" show-icon :message="t('unknownPeriods')" />
        <div v-if="page.selection === 'currentScope'">{{ t('currentScope') }}</div>
        <div v-if="page.selection === 'recordedGroups'">{{ t('recordedRange') }}</div>
        <div v-if="page.selection === 'historicalScope'">{{ t('historicalRange') }}</div>
        <div v-if="(query?.assessed && !query.verifyUnit) || query?.role === 'assessed'">{{ t('unitUnverified') }}</div>
        <section v-if="page.summary">
          <strong>{{ t('overall', { ...page.summary }) }}</strong>
          <div><template v-for="reason in openReasons" :key="reason">
            <a-button v-if="page.summary.reasons[reason]" type="link" size="small" @click="focus(reason)">
              {{ t('focus_' + reason) }} {{ page.summary.reasons[reason] }}
            </a-button>
          </template></div>
          <a-space wrap>
            <span v-for="(count, verdict) in page.summary.verdicts" :key="verdict">{{ t(verdict === 'achieved' ? 'satisfied' : verdict === 'missed' ? 'violated' : String(verdict)) }} {{ count }}</span>
            <span v-if="page.summary.split">{{ t('period_split') }} {{ page.summary.split }}</span>
          </a-space>
        </section>
        <small v-else-if="summaryRequested && !page.summary">{{ t('narrowRange') }}</small>
        <strong v-if="page.expected != null">{{ t('pageCoverage', { total: page.expected, done: page.evaluated }) }}</strong>
        <a-empty v-if="page.complete && !page.items.length && !page.next && !continued" :description="t(attention ? 'noReason' : 'noPeriods')" />
        <small v-if="continued && !page.items.length && !page.next">{{ t('endOfHistory') }}</small>
        </template>
        <article v-for="{ row, pair, observation } in rows" :key="JSON.stringify([row.goalId, row.start, row.end])">
          <a-space wrap>
            <a-tag v-if="row.settled != null" :color="row.settled ? 'success' : 'warning'">{{ t(row.settled ? 'settled' : 'unsettled') }}</a-tag>
            <strong>{{ row.name }}</strong>
            <a-button v-if="!comparison && capabilities?.includes('periodComparison')" type="link" size="small"
                      :disabled="busy" @click="compare(row.goalId)">{{ t('comparePeriods') }}</a-button>
            <span>{{ date(row.start, row.zone) }} – {{ date(row.end - 1, row.zone) }} · {{ row.zone }}</span>
            <a-tag v-if="!row.parts.some(p => p.unitScope && p.unitScope !== 'expected')" :color="row.state === 'missing' ? 'warning' : 'default'">{{ t('period_' + row.state) }}</a-tag>
          </a-space>
          <div v-if="observation">
            {{ t('actionPeriod_' + observation.window) }}
            <strong v-if="observation.achievedRun && observation.achievedRun >= 2">{{ t('actionRun', { n: observation.achievedRun }) }}</strong>
          </div>
          <div v-if="pair" class="comparison">
            <a-space wrap>
              <a-tag :color="pair.state === 'comparable' ? 'blue' : 'default'">{{ t('comparison_' + pair.state) }}</a-tag>
              <span>{{ t('versusPeriod', { date: date(pair.beforeStart, row.zone) }) }}</span>
              <span v-for="why in pair.reasons" :key="why">{{ t('compare_' + why) }}</span>
              <template v-if="pair.state === 'comparable'">
                <span v-if="pair.delta != null">{{ t('valueChange') }} {{ signed(pair.delta, row) }}</span>
                <span v-if="pair.gapDelta != null">{{ t('gapChange') }} {{ signed(pair.gapDelta, row) }}</span>
              </template>
              <strong v-if="pair.missedRun">{{ t('missedRun', { n: pair.missedRun }) }}</strong>
            </a-space>
          </div>
          <section v-for="part in row.parts" :key="[part.revision, part.sourceRevision, part.from, part.until].join('/')">
            <a-space wrap>
              <span>{{ t('periodVersion', { target: part.revision, source: part.sourceRevision }) }}</span>
              <a-tag v-if="part.unitScope">{{ t('unit_' + part.unitScope) }}</a-tag>
              <a-button v-if="(!query?.assessed && query?.role !== 'assessed' || part.unitScope === 'expected') &&
                                (part.reasons.length || part.settled === false || row.state === 'missing' && !part.latest)"
                        type="link" size="small" :disabled="busy" @click="original(row, part)">{{ t('openOriginal') }}</a-button>
              <span v-if="part.name && part.name !== row.name">{{ part.name }}</span>
              <span v-if="part.responsible && owners.get(`${part.responsible.type}:${part.responsible.id}`)">
                {{ t('originalOwner') }} · {{ owners.get(`${part.responsible.type}:${part.responsible.id}`) }}
              </span>
              <span v-if="part.restriction">{{ t('restriction_' + part.restriction) }}</span>
              <span v-if="part.standard?.minimum != null">{{ t('targetMinimum', { n: part.standard.minimum }) }}</span>
              <span v-if="part.standard?.subjectMinimum != null">{{ t('shareLabel', { n: part.standard.subjectMinimum }) }}</span>
              <span v-if="part.standard && 'unit' in part.standard">{{ limitText(part.standard as Boundary) }}</span>
              <span v-for="reason in part.reasons" :key="reason">{{ t('focus_' + reason) }}</span>
              <span v-if="part.retained">{{ t('retainReview') }} · {{ part.retained.reason }}</span>
            </a-space>
            <div v-for="proof in proofs(part)" :key="proof.reviewId">
              <a-button type="link" size="small" :disabled="busy" @click="showReport(row.goalId, proof.reviewId)">
                {{ t(proof.confirmed ? 'formalVersion' : proof.reviewId === part.effectiveReviewId ? 'automaticReview' : 'lastDraft') }}
              </a-button>
              <span v-if="proof.verdict">{{ t(proof.verdict === 'achieved' ? 'satisfied' : proof.verdict === 'missed' ? 'violated' : proof.verdict) }}</span>
              <span v-if="proof.output"> · {{ proof.output.satisfied }}/{{ proof.output.total }} · {{ rateText(proof.output, locale, t) }}</span>
              <span v-else-if="proof.reading?.amount != null">
                · {{ proof.reading.amount }} {{ proof.reading.unit }}
                <template v-if="proof.reading.numerator != null && proof.reading.denominator != null">
                  ({{ proof.reading.numerator }}/{{ proof.reading.denominator }})
                </template>
              </span>
              <template v-if="proof.distribution">
                <span v-for="(count, status) in proof.distribution" :key="status"> · {{ t(status) }} {{ count }}</span>
              </template>
              <small>{{ t('proofCutoff', { date: date(proof.cutoff, row.zone, true) }) }}</small>
            </div>
            <small v-if="!part.effectiveReviewId && !part.confirmed && !part.latest?.confirmed">{{ t('noFormal') }}</small>
          </section>
        </article>
        <a-button v-if="!comparison && page.next" :loading="busy" @click="load(page.next)">{{ t('more') }}</a-button>
      </template>
    </a-space>
    <GoalReviews v-if="report" :resume="report.resume" :goal="report.goal" :report="report.id" :original="report.original"
                 :follow-enabled="capabilities?.includes('actionFollowUp') && capabilities?.includes('periodComparison')" @follow="follow"
                 :trace-enabled="capabilities?.includes('deviationTrace')" :assessed="assessed"
                 :previous-review-id="report.previousReviewId" :busy="false" :editable="!!report.original && editable" @denied="deny" @refresh="returned" />
  </a-drawer>
</template>

<script setup lang="ts">
import GoalReviews from './GoalReviews.vue'
import { limitText, type Boundary, type Summary } from './model'
import { rateText, openReasons, type FulfilmentPage } from './reviews'
import { useGoalFulfilment } from './useGoalFulfilment'

const props = defineProps<{ items: Summary[]; selected?: string; disabled: boolean; editable: boolean; capabilities?: string[] }>()
const emit = defineEmits<{ (event: 'denied' | 'refresh'): void }>()
const { t, locale, open, mode, ids, type, id, dates, owners, continued,
    filterUnit, unitType, unit, units, summaryRequested, verifyUnit, attention, original, returned, focus, types, objects, busy,
    error, page, report, query, show, close, deny, rows, pairs, compare, comparison, assessed, action, follow,
    load, showReport, date, proofs } = useGoalFulfilment(props, emit)
defineExpose({ follow })
function signed(value: number, row: FulfilmentPage['items'][number]) {
  const reading = row.parts.find(part => part.latest?.reading)?.latest?.reading
  const unit = !reading || ['%', 'percent'].includes(reading.unit?.trim()) ? t('percentagePoints') : reading.unit
  return value.toLocaleString(locale.value.replace('_', '-'), { signDisplay: 'exceptZero', maximumSignificantDigits: 8 }) + ' ' + unit
}
</script>

<style scoped>
.wide { width: 100% }
.comparison { margin-block: 8px; padding: 10px 12px; background: var(--ant-color-fill-quaternary, #f7f8fa); border-radius: 6px }
article { border-top: 1px solid var(--ant-color-border-secondary, #e8e8e8); padding-top: 14px }
section { margin: 8px 0 0 12px }
small { margin-inline-start: 8px; color: var(--ant-color-text-secondary, #606973) }
</style>
