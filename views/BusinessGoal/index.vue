<template>
  <FullPage :padding="0">
    <div class="goals">
      <header class="toolbar">
        <h2>{{ t('title') }}</h2>
        <a-space v-if="!editing" wrap>
          <GoalFulfilment ref="portfolio" :capabilities="capabilities" :editable="editable" @refresh="load(selected?.id)" :items="items" :selected="selected?.id" :disabled="busy" @denied="stale(true)" />
          <a-button v-for="key in filterKeys" :key="key" :type="filters[key] ? 'primary' : 'default'"
                    :aria-pressed="filters[key]" :disabled="busy" @click="toggle(key)">{{ t(key) }}</a-button>
          <a-select :value="filters.attention" allow-clear :placeholder="t('focus')" :disabled="busy"
                    :aria-label="t('focus')" style="width: 170px" @change="focus"
                    :options="focusReasons.map(key => ({ value: key, label: t('focus_' + key) }))" />
          <a-date-picker v-if="filters.attention === 'risk'" show-time value-format="x" :placeholder="t('dueBefore')"
                         :disabled="busy" @change="deadline" />
        </a-space>
        <a-space>
          <GoalHandover v-if="editable && !editing" :disabled="busy"
                        :recovery="capabilities.includes('reservationRecovery')" :closure="capabilities.includes('closurePreview')" :selected="selected" @refresh="load()" @denied="stale(true)" />
          <a-button v-if="!editing" :loading="busy" @click="load(selected?.id)">
            <template #icon><AIcon type="ReloadOutlined" /></template>{{ t('refresh') }}
          </a-button>
          <a-button v-if="editable && !editing" type="primary" :disabled="busy" @click="edit(true)">
            <template #icon><AIcon type="PlusOutlined" /></template>{{ t('add') }}
          </a-button>
        </a-space>
      </header>
      <a-alert v-if="error" type="warning" :message="t(error)" show-icon>
        <template #action>
          <a-button size="small" :disabled="busy" @click="retry()">{{ t('retry') }}</a-button>
        </template>
      </a-alert>
      <div v-if="!items.length && !editing && !selected" class="empty">
        <a-spin v-if="busy" />
        <a-button v-else-if="next" type="link" @click="load(undefined, true)">{{ t('continueFocus') }}</a-button>
        <a-empty v-else-if="!error" :description="t('empty')">
          <a-button v-if="editable" type="link" @click="edit(true)">{{ t('start') }}</a-button>
        </a-empty>
      </div>
      <div v-else class="workspace" :class="{ editing }">
        <aside v-if="!editing" :aria-label="t('title')">
          <button v-for="item in items" :key="item.id" class="goal"
                  :aria-pressed="item.id === selected?.id" :disabled="busy" @click="select(item.id)">
            <strong>{{ item.name }}</strong>
            <span v-if="item.lifecycle && item.lifecycle.stage !== 'active'">{{ t('life_' + item.lifecycle.stage) }}</span>
            <span v-else-if="item.lifecycle?.scheduledAt">{{ t('scheduled', { when: local(item.lifecycle.scheduledAt) }) }}</span>
            <span v-if="item.attention?.reasons.length" class="focus">
              {{ item.attention.reasons.map(reason => t('focus_' + reason)).join(' · ') }}
            </span>
            <a-tag v-if="!item.lifecycle || item.lifecycle.stage === 'active' || item.problem" :color="colors[outcome(item)]">{{ t(outcome(item)) }}</a-tag>
            <span v-if="item.reading?.amount != null">{{ item.reading.amount }} {{ item.reading.unit }}</span>
            <span v-else-if="item.violated">{{ t('count', { count: item.violated }) }}</span>
          </button>
          <a-button v-if="next" type="link" block :loading="busy" @click="load(undefined, true)">{{ t('more') }}</a-button>
        </aside>
        <main>
          <a-alert v-if="editing && (editor.failed || editor.unavailable)" show-icon type="warning"
                   :message="t(editor.denied ? 'accessDenied' : editor.failed ? 'catalogError' : 'missingChoice')" class="notice">
            <template #action><a-button size="small" :disabled="busy" @click="editor.refresh">{{ t('retry') }}</a-button></template>
          </a-alert>
          <template v-if="editing">
            <a-alert v-if="transfer" type="info" show-icon class="notice" :message="transfer" />
            <a-alert v-if="impact" type="warning" show-icon class="notice" :message="t('impact', { n: impact })" />
            <a-alert v-if="editingSchedule" show-icon type="warning" :message="t('replaceSchedule', { when: editingSchedule })" />
            <GoalEditor v-model:value="draft" :editor="editor" :disabled="busy" :saving="saving" @cancel="cancel" />
            <div class="actions">
              <a-button :type="trial ? 'default' : 'primary'" :disabled="!definition || saving" :loading="busy && !saving" @click="preview">
                <template #icon><AIcon type="FileSearchOutlined" /></template>{{ t('preview') }}
              </a-button>
              <a-button v-if="trial && !trial.problem" type="primary" :disabled="!canSave" :loading="saving" @click="change(false)">{{ t('save') }}</a-button>
              <span v-if="!trial">{{ t('trialHint') }}</span>
            </div>
            <a-divider v-if="trial" />
            <h3 v-if="trial">{{ t('trial') }}</h3>
          </template>
          <template v-else-if="selected">
            <div v-if="selected.attention?.reasons.length" class="notice">
              <a-tag v-for="reason in selected.attention.reasons" :key="reason">{{ t('focus_' + reason) }}</a-tag>
              <span v-if="selected.attention.shortfall">{{ t('missingSlots', { n: selected.attention.shortfall }) }}</span>
              <span v-if="selected.attention.missedGroups">{{ t('missedGroups', { n: selected.attention.missedGroups }) }}</span>
              <span v-if="selected.attention.handlingPeriod != null"> · {{ t('focus_handling') }} {{ local(selected.attention.handlingPeriod) }}</span>
              <span v-if="selected.attention.recheckPeriod != null"> · {{ t('focus_recheck') }} {{ local(selected.attention.recheckPeriod) }}</span>
              <span v-if="selected.attention.confirmationPeriod != null"> · {{ t('focus_confirm') }} {{ local(selected.attention.confirmationPeriod) }}</span>
            </div>
            <header class="heading">
              <h3>{{ selected.definition.name }}</h3>
              <a-space wrap>
                <GoalReviews ref="reviews" :follow-enabled="capabilities.includes('actionFollowUp') && capabilities.includes('periodComparison')"
                             @follow="portfolio?.follow($event)" :trace-enabled="capabilities.includes('deviationTrace')" :goal="selected" :missing="items.find(item => item.id === selected?.id)?.attention?.missingPeriod"
                             :editable="editable" :busy="busy" @denied="stale(true)" @refresh="refreshReport" />
                <GoalClosure v-if="capabilities.includes('closurePreview')" :full-enabled="capabilities.includes('fullClosure')"
                             :follow-enabled="capabilities.includes('actionFollowUp') && capabilities.includes('periodComparison')" @follow="portfolio?.follow($event)" :id="selected.id" :revision="selected.revision"
                             :goal="selected" :editable="editable" :disabled="busy" @refresh="refreshReport" @denied="stale(true)" />
                <template v-if="editable && configuration">
                  <a-button v-if="selected.enabled && configuration?.metric?.source" :disabled="busy" @click="reuse">
                    {{ t('sameScope') }}
                  </a-button>
                  <a-button v-else-if="selected.enabled && selected.definition.requirement?.timing" :disabled="busy" @click="reuse">
                    {{ t('reuse') }}
                  </a-button>
                  <a-button :disabled="busy || selected.handoverPending" @click="edit(false)">{{ t(selected.enabled ? 'edit' : 'enable') }}</a-button>
                  <a-popconfirm v-if="selected.enabled && !capabilities.includes('closurePreview')" :title="t('stopHint')" :ok-text="t('confirm')" :cancel-text="t('cancel')" @confirm="change(true)">
                    <a-button :loading="saving" :disabled="busy">{{ t('disable') }}</a-button>
                  </a-popconfirm>
                </template>
              </a-space>
            </header>
            <p v-if="selected.definition.requirementRef">{{ t('linked') }}</p>
            <p v-else-if="configuration && editor.summary">{{ editor.summary }}</p>
            <p v-else-if="!configuration">{{ t('readonly') }}</p>
            <p v-else-if="!editor.loading">{{ selected.definition.name }}</p>
            <p v-if="selected.lifecycle">
              <a-tag>{{ t('life_' + selected.lifecycle.stage) }}</a-tag>
              <span>{{ t('liveRevision', { n: selected.lifecycle.activeRevision }) }}</span>
            </p>
            <p v-if="editor.ownerName"><AIcon type="TeamOutlined" /> {{ t('followUp') }} · {{ editor.ownerName }}</p>
            <p v-if="selected.definition.commitment?.effectiveFrom">{{ t('effective') }} · {{ local(selected.definition.commitment.effectiveFrom) }}</p>
            <p v-if="selected.definition.commitment?.effectiveUntil">{{ t('until') }} · {{ local(selected.definition.commitment.effectiveUntil) }}</p>
            <a-alert v-if="selected.scheduledAt" show-icon type="info" :message="t(selected.handoverPending ? 'handoverPending' : 'scheduled', { when: local(selected.scheduledAt) })" />
            <a-alert v-if="!selected.enabled" type="info" show-icon :message="t('disabledHistory')" />
          </template>
          <a-spin v-else-if="busy" />
          <Results :pending-items="capabilities.includes('pendingItems')" :due-before="filters.dueBefore"
                   :trial="editing" :timing="(editing ? draft : configuration)?.timing?.type || editor.original?.requirement?.timing?.type"
                   v-if="current && current.phase !== 'disabled'" :progress="current" :drilldown="drilldown" :operation="operation" :details="editor.details"
                   :declared="Boolean((editing ? draft : configuration)?.metric?.source)"
                   :single-output="Boolean((editing ? draft : configuration)?.metric?.configId)"
                   :temporal="Boolean((editing ? definition : selected?.definition)?.requirement?.timing || (editing ? definition : selected?.definition)?.requirementRef)"
                   :minimum="(editing ? definition : selected?.definition)?.assessment?.minimum"
                   :share="(editing ? definition : selected?.definition)?.assessment?.subjectMinimum"
                   :zone="editor.original?.requirement?.timing?.zone || (editing ? draft.timing?.zone || draft.metric?.zone : configuration?.timing?.zone || configuration?.metric?.zone)"
                   :boundary="editing ? draft.boundary : configuration?.boundary"
                   @subjects="drilldown.showSubjects" @evidence="drilldown.showEvidence" />
          <GoalAttribution v-if="current?.attribution || (!editing && current?.resultVersion && !current.problem &&
                            (selected?.definition.requirement?.assessedBy || editor.original?.requirement?.assessedBy))"
                           :value="current?.attribution" :goal="selected?.id" :version="current?.resultVersion" @stale="stale" />
        </main>
      </div>
    </div>
  </FullPage>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'
import type { ReviewReturn } from './reviews'
import { colors, outcome, focusReasons } from './model'
import GoalEditor from './GoalEditor.vue'
import GoalHandover from './GoalHandover.vue'
import GoalClosure from './GoalClosure.vue'
import Results from './Results.vue'
import GoalFulfilment from './GoalFulfilment.vue'
import GoalReviews from './GoalReviews.vue'
import GoalAttribution from './GoalAttribution.vue'
import { useBusinessGoals } from './useBusinessGoals'

const portfolio = ref<InstanceType<typeof GoalFulfilment>>()
const reviews = ref<InstanceType<typeof GoalReviews>>()
async function refreshReport(location?: ReviewReturn) {
  await load(selected.value?.id)
  await nextTick()
  if (location && selected.value?.id === location.goalId) await reviews.value?.resume(location)
}
const filterKeys = ['mine'] as const
function deadline(value?: string | number) {
  filters.dueBefore = value ? Number(value) : undefined
  void load()
}
const local = (n: number) => new Date(n).toLocaleString()
const { t, capabilities, filters, focus, toggle, stale, editingSchedule, transfer, impact, editor, operation, editable, busy, saving, error, drilldown, editing, trial, draft, selected, configuration, current,
  items, next, definition, canSave, load, select, edit, reuse, cancel, preview, change, retry } = useBusinessGoals()
</script>

<style scoped lang="less">
.goals { display: flex; flex-direction: column; height: 100%; background: var(--ant-color-bg-container, #fff); }
.focus { grid-column: 1 / -1; color: var(--ant-color-text-secondary, #595959); }
.toolbar, .heading, .actions { display: flex; align-items: center; gap: 12px; justify-content: space-between; flex-wrap: wrap; }
.toolbar { padding: 16px 24px; border-bottom: 1px solid #f0f0f0; }
h2, h3 { margin: 0; font-size: 18px; font-weight: 600; overflow-wrap: anywhere; }
h3 { font-size: 16px; }
p, .actions span, .goal span:not(.ant-tag) { color: #667085; font-size: 13px; }
p { margin: 8px 0 24px; }
.empty { margin: auto; }
.workspace { display: grid; grid-template-columns: minmax(220px, 25%) minmax(0, 1fr); min-height: 0; flex: 1; }
.workspace.editing { display: block; overflow: auto; }
aside, main { padding: 16px; overflow: auto; }
aside { border-right: 1px solid #f0f0f0; }
main { box-sizing: border-box; padding: 24px; min-width: 0; }
.editing main { width: min(100%, 960px); margin: auto; padding-top: 32px; }
.heading { margin-bottom: 12px; }
.notice { margin-bottom: 12px; }
.actions { justify-content: flex-start; padding-top: 16px; border-top: 1px solid #eef0f4; }
.goal { width: 100%; display: block; padding: 14px; background: transparent; text-align: left; border: 1px solid transparent; border-radius: 6px; cursor: pointer; }
.goal strong { display: block; margin-bottom: 8px; overflow-wrap: anywhere; font-weight: 500; }
.goal:hover { background: #fafafa; }
.goal[aria-pressed=true] { border-color: var(--ant-primary-color, #315efb); background: var(--ant-primary-1, #f0f5ff); }
@media (max-width: 760px) {
  .workspace { display: flex; flex-direction: column; }
  aside { display: flex; padding: 8px; flex: none; border: 0; }
  .goal { min-width: 185px; }
  main { padding: 16px; }
}
</style>
