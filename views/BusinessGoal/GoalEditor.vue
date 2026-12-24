<template>
  <section class="statement" :aria-label="t('configure')">
    <header>
      <InputEditable class="title" :value="value.name" :max-length="maxNameLength" :disabled="disabled" :label="t('name')"
                     :placeholder="value.id && (value.data || value.operation && (direct || value.relation)) ? editor.autoName : t('configure')" @update:value="patch({ name: $event })" />
      <a-button :disabled="saving" @click="emit('cancel')">{{ t('cancel') }}</a-button>
    </header>
    <div v-if="value.requirementRef" class="step">
      <span class="marker"><AIcon type="LinkOutlined" /></span>
      <div class="body">
        <strong>{{ editor.original?.name || t('linked') }}</strong>
        <div class="line" v-if="origin">
          <span v-if="editor.linkedScope">{{ editor.linkedScope }}</span>
          <span>{{ t(origin.type === 'perPeriod' ? 'repeatIntent' : 'deadlineIntent') }}</span>
          <span>{{ durationLabel }}</span>
          <span>{{ t(origin.period) }} · {{ t(origin.type === 'perPeriod' ? 'byStart' : 'byDeadline') }}</span>
          <span>{{ origin.zone }}</span>
        </div>
        <small class="scope-note">{{ t(editor.failed || editor.unavailable ? 'resolveOriginal' : 'linked') }}</small>
      </div>
    </div>
    <div v-else class="step">
      <span class="marker"><AIcon type="AimOutlined" /></span>
      <div class="body">
        <div class="line">
          <strong>{{ t('check') }}</strong>
          <GoalWord :value="value.type" :options="editor.types" :loading="editor.loading" :disabled="disabled"
                    :placeholder="t('typeHint')" icon="AppstoreOutlined" searchable @change="setType" />
          <GoalWord v-if="type" ref="instance" :value="value.id" :options="editor.instances"
                    :loading="editor.searching" :placeholder="t('objectHint')" :disabled="disabled"
                    :search="editor.search" :scroll="editor.scroll" searchable remote @change="setObject" />
          <template v-if="value.id && (editor.scopes.length || value.members)">
            <AIcon type="ArrowRightOutlined" class="arrow" />
            <GoalWord :value="scopeKey" :options="scopeOptions" :placeholder="t('chooseScope')"
                      :disabled="disabled" @change="setScope" />
          </template>
        </div>
        <div v-if="ready && !value.data" class="line qualifier">
          <FactEditor :value="value.filters" :fields="editor.filterFields" :add-label="t('limitScope')" :prefix="t('when')"
                      :disabled="disabled" :loading="editor.loading" @update:value="patch({ filters: $event })" />
        </div>
        <small v-if="ready && editor.incompleteScope" class="scope-note">{{ t('finishScope') }}</small>
        <small v-else-if="ready && !value.data && editor.scopeCount !== undefined && (value.members || value.filters.length || editor.partial || editor.limited)" class="scope-note" aria-live="polite">
          {{ editor.scopeCount ? t('appliesTo', { count: editor.scopeCount, total: editor.scopeTotal }) : t('emptyScope') }}
          <span v-if="editor.partial">{{ t('partial') }}</span>
          <span v-if="editor.limited">{{ t('limitedFacts') }}</span>
        </small>
      </div>
    </div>
    <div v-if="ready" class="step">
      <span class="marker"><AIcon type="BranchesOutlined" /></span>
      <div class="body">
        <div class="line">
          <strong>{{ t('intent') }}</strong>
          <template v-if="!intent">
            <a-button v-for="choice in intents" :key="choice.value" class="intent" :disabled="disabled || choice.disabled"
                      :title="choice.description" @click="choose(choice.value)">
              <template #icon><AIcon :type="choice.icon" /></template>{{ choice.label }}
            </a-button>
          </template>
          <GoalWord v-else :value="intent" :options="intents" :placeholder="t('intent')"
                    :disabled="disabled" @change="choose" />
          <GoalOutput v-if="value.data" :value="value" :editor="editor" :disabled="disabled" :zones="zones"
                      :local-zone="localZone" @change="patch" />
        </div>
        <small v-if="value.filters.length" class="scope-note">{{ t('clearFilters') }}</small>
      </div>
    </div>
    <div v-if="ready && value.timing && !editor.incompleteScope" class="step">
      <span class="marker"><AIcon type="ClockCircleOutlined" /></span>
      <GoalTiming :key="value.timing.type" class="body" :value="value" :editor="editor" :disabled="disabled" @patch="patch" />
    </div>
    <div v-if="ready && describing && !editor.incompleteScope && value.timing?.type !== 'perPeriod'" class="step">
      <span class="marker"><AIcon type="FlagOutlined" /></span>
      <div class="body">
        <div class="line">
          <strong>{{ t('require') }}</strong>
          <template v-if="!value.operation">
            <span v-if="!modes.length && !editor.loading">{{ t('noFields') }}</span>
            <a-button v-for="mode in modes" :key="mode.value" class="intent" :disabled="disabled" :title="mode.description"
                      @click="setOperation(mode.value)">
              <template #icon><AIcon :type="mode.icon" /></template>{{ t(mode.value + 'Choice') }}
            </a-button>
          </template>
          <GoalWord v-else :value="value.operation" :options="value.timing ? modes.filter(m => m.value !== 'condition') : modes" :placeholder="t('what')" :disabled="disabled"
                    @change="setOperation" />
          <GoalWord v-if="value.operation && !direct" ref="relation" :value="value.relation && linkKey(value.relation)"
                    :options="relationOptions" :loading="editor.loading" :placeholder="t('relationship')"
                    searchable :disabled="disabled" @change="setRelation" />
          <span v-if="value.operation === 'notExists' && value.relation">{{ t('relationshipWord') }}</span>
          <FactEditor v-if="direct" :value="value.conditions" :fields="editor.fields" :loading="editor.loading"
                      required :disabled="disabled" @update:value="patch({ conditions: $event })" />
        </div>
        <p v-if="value.operation && !direct && !editor.loading && !editor.relations.length">{{ t('noRelations') }}</p>
        <div v-if="value.relation" class="line qualifier">
          <FactEditor :value="value.conditions" :fields="editor.fields" :disabled="disabled" :loading="editor.loading"
                      :prefix="t('where')" :add-label="t('qualify')" @update:value="patch({ conditions: $event })" />
          <template v-if="value.timing">
            <span>{{ t('recognizeAt') }}</span>
            <GoalWord :value="value.timing.fulfilledAt && memberKey(value.timing.fulfilledAt)" :options="finishOptions"
                      :disabled="disabled" :placeholder="t('endAt')" @change="setFinish" />
            <template v-if="value.timing.fulfilledAt && value.operation === 'exists'">
              <GoalWord v-if="links.length || value.timing.evidenceFor" :disabled="disabled" :placeholder="t('sharedEvidence')"
                        :value="value.timing.evidenceFor ? memberKey(value.timing.evidenceFor) : 'shared'"
                        :options="proofOptions" @change="chooseProof" />
              <small v-else-if="!editor.loading">{{ t('noEvidenceKey') }}</small>
              <small class="scope-note">{{ t('planBasis') }}</small>
            </template>
            <span v-if="!supportsTiming(editor.fields, 'perOccurrence') && !editor.loading">{{ t('noFinish') }}</span>
            <FactEditor v-if="value.conditions.length && value.operation === 'exists'" :value="value.timing.pending"
                        :fields="editor.fields" :disabled="disabled" :loading="editor.loading" :prefix="t('pendingWhen')"
                        :add-label="t('pendingWhen')" @update:value="patch({ timing: { ...value.timing, pending: $event } })" />
          </template>
          <small v-if="editor.noRelated" class="scope-note">{{ t('emptyRelation') }}</small>
          <p v-if="value.conditions.length > 1 || value.timing && value.conditions.length">{{ t('same') }}</p>
        </div>
      </div>
    </div>
    <div v-if="value.timing && !editor.incompleteScope || value.requirementRef" class="step">
      <span class="marker"><AIcon type="TrophyOutlined" /></span>
      <div class="body">
        <div class="line">
          <template v-if="value.timing">
            <span v-if="value.timing.type === 'perPeriod'">{{ t('day') }}</span>
            <GoalWord v-else :value="value.timing.period" :options="options(['day', 'month'])"
                      :placeholder="t('month')" :disabled="disabled" @change="setPeriod" />
            <span>{{ t(value.timing.type === 'perPeriod' ? 'byStart' : 'byDeadline') }}</span>
          </template>
          <template v-if="value.assessment">
            <GoalWord v-if="assessedOptions.length || value.timing?.assessedBy" :options="[groupChoices[0], ...assessedOptions]"
                      :value="value.timing?.assessedBy ? memberKey(value.timing.assessedBy.member) : 'root'"
                      :placeholder="t('assessmentMode')" :disabled="disabled" @change="setAssessed" />
            <GoalWord v-else-if="canGroup || value.assessment.groupBy === 'subject'"
                      :value="value.assessment.groupBy" :options="groupChoices"
                      :placeholder="t('assessmentMode')" :disabled="disabled" @change="group" />
            <span v-else>{{ groupChoices[0].label }}</span>
            <span>{{ t('atLeast') }}</span>
            <a-input-number :value="value.assessment.minimum" :min="0" :max="100"
                            :aria-label="t('atLeast')" :disabled="disabled"
                            @change="patch({ assessment: { ...value.assessment, minimum: $event == null ? NaN : Number($event) } })" /> %
          </template>
          <a-button v-if="!value.requirementRef" type="link" size="small" :disabled="disabled"
                    @click="patch({ assessment: value.assessment ? undefined : { groupBy: 'root', minimum: 100 } })">
            {{ t(value.assessment ? 'singleOnly' : 'setRate') }}
          </a-button>
        </div>
        <div v-if="value.timing" class="line qualifier">
          <AIcon type="GlobalOutlined" />{{ t('localTime') }}
          <GoalWord :value="value.timing.zone" :options="zones" searchable :placeholder="t('localTime')" :disabled="disabled"
                    @change="patch({ timing: { ...value.timing, zone: $event } })" />
        </div>
      </div>
    </div>
    <div v-if="(ready || value.requirementRef) && canShare" class="step">
      <span class="marker"><AIcon type="PieChartOutlined" /></span>
      <div class="body">
        <a-button v-if="share == null && value.metric?.source?.form !== 'distribution'" type="link" size="small" :disabled="disabled" @click="setShare(100)">
          {{ t('addShare') }}
        </a-button>
        <div v-else class="line">
          <strong>{{ t('shareAtLeast') }}</strong>
          <a-input-number :min="0" :max="100" :aria-label="t('shareAtLeast')" :disabled="disabled"
                          :value="share" @change="setShare($event == null ? NaN : Number($event))" /> %
          <a-button v-if="value.metric?.source?.form !== 'distribution'" type="link" size="small" :disabled="disabled" @click="setShare(undefined)">{{ t('removeShare') }}</a-button>
          <small>{{ t(value.metric?.source?.form === 'distribution' ? 'summaryOnly' : 'oneEach') }}</small>
        </div>
      </div>
    </div>
    <div v-if="value.timing?.assessedBy" class="step">
      <span class="marker"><AIcon type="TeamOutlined" /></span>
      <div class="body">
        <span>{{ t('roster') }}</span>
        <GoalWord :value="roster ? linkKey(roster.members) : 'reported'" :options="rosterOptions"
                  :placeholder="t('roster')" :disabled="disabled" @change="setRoster" />
        <template v-if="roster">
          <small v-if="!editor.loading && !editor.population.available">{{ t('unprovenRoster') }}</small>
          <template v-else>
            <GoalWord :value="roster.unit && memberKey(roster.unit)" :options="rosterUnits"
                      :placeholder="t('rosterUnit')" :disabled="disabled" @change="setUnit" />
            <GoalWord v-if="roster.unit" :value="roster.until && memberKey(roster.until)" :options="rosterEnds"
                      :placeholder="t('rosterUntil')" :disabled="disabled" @change="setUntil" />
          </template>
        </template>
      </div>
    </div>
    <div v-if="value.timing || origin || value.metric && value.metric.cycle !== 'current'" class="step">
      <span class="marker"><AIcon type="CheckCircleOutlined" /></span>
      <a-checkbox :checked="value.confirmation !== 'automatic'" :disabled="disabled"
                  @change="patch({ confirmation: $event.target.checked ? 'required' : 'automatic' })">
        {{ t('needsConfirmation') }}
      </a-checkbox>
    </div>
    <div v-if="ready || value.requirementRef" class="step">
      <span class="marker"><AIcon type="TeamOutlined" /></span>
      <div class="body">
        <div class="line">
          <strong>{{ t('followUp') }}</strong>
          <GoalWord :value="value.responsible?.type" :options="editor.types" searchable :disabled="disabled"
                    :placeholder="t('ownerType')" @change="patch({ responsible: { type: $event } })" />
          <GoalWord v-if="value.responsible?.type" :value="value.responsible.id" :options="editor.people"
                    :loading="editor.ownerSearch.searching" :placeholder="t('ownerHint')" :disabled="disabled"
                    :search="editor.ownerSearch.search" :scroll="editor.ownerSearch.scroll" searchable remote
                    @change="patch({ responsible: { type: value.responsible?.type, id: $event } })" />
        </div>
        <div class="line qualifier">
          <span>{{ t('effective') }}</span>
          <a-date-picker :value="asDate(value.effectiveFrom)" show-time :disabled="disabled" :placeholder="t('nowOn')"
                         @change="patch({ effectiveFrom: $event?.valueOf() })" />
          <span>{{ t('until') }}</span>
          <a-date-picker :value="asDate(value.effectiveUntil)" show-time :disabled="disabled" :placeholder="t('noEnd')"
                         @change="patch({ effectiveUntil: $event?.valueOf() })" />
          <small>{{ localZone }}</small>
        </div>
      </div>
    </div>
    <p v-if="!value.id && !value.requirementRef" class="hint">{{ t('description') }}</p>
  </section>
</template>

<script setup lang="ts">
import InputEditable from '@jetlinks-web-core/components/Editable/InputEditable.vue'
import type { Editor } from './useGoalEditor'
import FactEditor from './FactEditor.vue'
import GoalWord from './GoalWord.vue'
import GoalOutput from './GoalOutput.vue'
import GoalTiming from './GoalTiming.vue'
import { supportsTiming } from './catalog'
import { linkKey, maxNameLength, memberKey, type Draft } from './model'
import { useGoalSentence } from './useGoalSentence'

const props = defineProps<{ value: Draft; editor: Editor; disabled: boolean; saving: boolean }>()
const emit = defineEmits<{ (event: 'update:value', value: Draft): void; (event: 'cancel'): void }>()
const { t, instance, relation, modes, options, finishOptions, localZone, asDate,
    intent, describing, intents, choose, origin, durationLabel, canGroup, groupChoices,
    roster, rosterOptions, rosterUnits, rosterEnds, setRoster, setUnit, setUntil, assessedOptions,
    setAssessed, canShare, share, setShare, zones, group, setPeriod, links,
    proofOptions, chooseProof, setFinish, direct, type, scopeKey, scopeOptions, ready,
    relationOptions, patch, setType, setObject, setScope, setOperation, setRelation } = useGoalSentence(props, emit)
</script>

<style scoped>
.scope-note { display: block; color: var(--muted); line-height: 1.6; }
.statement { box-sizing: border-box; --ink: var(--jet-theme-primary, #315efb); --muted: var(--jet-theme-text-secondary, #637189); }
header, .line, .marker { display: flex; align-items: center; }
header { gap: 16px; justify-content: space-between; margin-bottom: 30px; }
.title { font-size: 19px; font-weight: 600; flex: 1; min-width: 0; }
.step { position: relative; display: flex; gap: 16px; padding-bottom: 22px; }
.step:has(+ .step)::before { position: absolute; top: 40px; bottom: 6px; left: 17px; border-left: 1px solid #dce2eb; content: ''; }
.marker { justify-content: center; flex: none; height: 34px; width: 34px; border-radius: 50%; background: var(--ant-primary-1, #f0f5ff); color: var(--ink); font-size: 18px; }
.body { min-width: 0; flex: 1; }
.line { flex-wrap: wrap; gap: 8px; min-height: 34px; font-size: 15px; }
strong { font-weight: 600; margin-right: 4px; }
.intent { border-radius: 6px; box-shadow: none; }
.arrow, p, .qualifier { color: var(--muted); }
.qualifier { margin-top: 6px; padding-left: 40px; font-size: 14px; }
p { font-size: 13px; width: 100%; margin: 4px 0; }
.hint { padding-left: 50px; }
@media (max-width: 680px) {
  .step { gap: 9px; }
  .qualifier { padding-left: 0; }
  .line { gap: 6px; font-size: 14px; }
  .hint { padding-left: 43px; }
}
</style>
