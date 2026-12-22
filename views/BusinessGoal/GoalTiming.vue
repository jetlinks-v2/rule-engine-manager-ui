<template>
  <div class="phrases">
    <div class="sentence">
      <span v-if="clock">{{ t(clock.type) }}</span>
      <template v-if="clock">
        <template v-if="!periodic">
          <GoalWord :value="key(clock.startedAt)" :options="starts" :placeholder="t('startAt')"
                    :disabled="disabled" @change="update({ startedAt: pick(editor.subjectFields, $event) })" />
          <span>{{ t(clock.byDeadline ? 'dueBy' : 'within') }}</span>
          <GoalWord v-if="clock.byDeadline" :value="key(clock.dueAt)" :options="starts.filter(f => f.value !== key(clock?.startedAt))"
                    :placeholder="t('dueField')" :disabled="disabled" @change="update({ dueAt: pick(editor.subjectFields, $event) })" />
        </template>
        <template v-if="!clock.byDeadline">
        <template v-if="clock.byField">
          <GoalWord :value="key(clock.field)" :options="options(durations)" :disabled="disabled"
                    :placeholder="t('fromField')" @change="update({ field: pick(durations, $event) })" />
          {{ t('minutes') }}
        </template>
        <template v-else-if="!clock.cases.length">
          <a-input-number :value="(clock.minutes || 0) / scale" :disabled="disabled" :min="1" :precision="0"
                          :aria-label="t('duration')" @change="update({ minutes: Number($event) * scale })" />
          <GoalWord :value="unit" :options="choices(durationUnits(clock.minutes))" :disabled="disabled"
                    :placeholder="t('duration')" @change="changeUnit" />
        </template>
        <a-button v-if="durations.length && !clock.cases.length" type="link" size="small" :disabled="disabled"
                  @click="update({ field: undefined, byField: !clock.byField, minutes: scale })">
          {{ t(clock.byField ? 'constant' : 'fromField') }}
        </a-button>
        <a-button v-if="!clock.byField && editor.subjectFields.length" type="link" size="small" :disabled="disabled" @click="switchCases">
          {{ t(clock.cases.length ? 'constant' : 'byCases') }}
        </a-button>
        </template>
        <a-button v-if="!periodic && starts.length > 1" type="link" size="small" :disabled="disabled"
                  @click="update({ byDeadline: !clock.byDeadline, dueAt: undefined, byField: false, field: undefined, cases: [], minutes: scale })">
          {{ t(clock.byDeadline ? 'constant' : 'dueField') }}
        </a-button>
      </template>
    </div>
    <template v-if="clock">
      <div v-if="clock.cases.length" class="cases">
        <div v-for="(row, i) in clock.cases" :key="i" class="sentence">
          <FactEditor :value="row.when" :fields="editor.subjectFields" :disabled="disabled" :loading="editor.loading"
                      :prefix="t('caseIf')" required @update:value="setCase(i, { ...row, when: $event })" />
          <AIcon type="ArrowRightOutlined" />
          <a-input-number :value="row.minutes / caseScale(row)" :min="1" :precision="0" :disabled="disabled"
                          :aria-label="t('duration')" @change="setCase(i, { ...row, minutes: Number($event) * caseScale(row) })" />
          <GoalWord :value="caseScale(row) === 60 ? 'hours' : 'minutes'" :options="choices(durationUnits(row.minutes))"
                    :disabled="disabled" :placeholder="t('duration')" @change="changeCaseUnit(i, row, $event)" />
          <a-button type="text" size="small" :aria-label="t('remove')" :disabled="disabled" @click="removeCase(i)">
            <AIcon type="CloseOutlined" />
          </a-button>
        </div>
        <a-button v-if="clock.cases.length < maxDurationCases && editor.subjectFields.length" type="link" size="small" :disabled="disabled" @click="addCase">
          + {{ t('addCase') }}
        </a-button>
        <small>{{ t('oneCase') }}</small>
      </div>
      <template v-if="periodic">
        <div class="sentence">
          <span>{{ t('minimumOne') }}</span>
          <GoalWord :value="key(clock.sample)" :options="options(samples, true)" :loading="editor.loading"
                    :placeholder="t('whichReading')" :disabled="disabled" searchable
                    @change="emit('patch', { timing: { ...clock, sample: pick(samples, $event) }, conditions: [] })" />
          <span v-if="!samples.length && !editor.loading">{{ t('noHistory') }}</span>
        </div>
        <small v-if="clock.sample">{{ t('sampleMeaning') }}</small>
        <div v-if="clock.sample" class="sentence">
          <FactEditor :value="value.conditions" :fields="samples.filter(f => memberKey(f.member) === key(clock?.sample))"
                      :disabled="disabled" :loading="editor.loading" :prefix="t('where')" :add-label="t('validReading')"
                      @update:value="emit('patch', { conditions: $event })" />
        </div>
        <div class="sentence">
          <span>{{ t('countFrom') }}</span>
          <GoalWord :value="key(clock.activeFrom) || 'observed'" :options="[...choices(['observed']), ...starts.filter(f => f.value !== key(clock?.activeUntil))]"
                    :placeholder="t('startAt')" :disabled="disabled" @change="update({ activeFrom: pick(editor.subjectFields, $event) })" />
          <span>{{ t('until') }}</span>
          <GoalWord :value="key(clock.activeUntil) || 'ongoing'" :options="[...choices(['ongoing']), ...starts.filter(f => f.value !== key(clock?.activeFrom))]"
                    :placeholder="t('until')" :disabled="disabled" @change="update({ activeUntil: pick(editor.subjectFields, $event) })" />
        </div>
        <small>{{ t('aligned') }}</small>
        <small v-if="!clock.activeFrom">{{ t('firstObserved') }}</small>
        <div v-if="clock.exemption" class="cases">
          <div class="sentence">
            <span>{{ t('except') }}</span>
            <GoalWord :value="clock.exemption.relation && linkKey(clock.exemption.relation)"
                      :options="editor.relations" :disabled="disabled" :placeholder="t('relationship')"
                      @change="update({ exemption: { relation: editor.relations.find(r => r.value === $event)?.link, when: [] } })" />
            <template v-if="clock.exemption.relation">
              <GoalWord v-for="side in sides" :key="side" :value="key(clock.exemption[side])" :options="times(editor.exceptionFields).filter(f => f.value !== key(clock?.exemption?.[side === 'start' ? 'end' : 'start']))"
                        :placeholder="t(side + 'At')" :disabled="disabled"
                        @change="update({ exemption: { ...clock.exemption, [side]: pick(editor.exceptionFields, $event) } })" />
              <span>{{ t('covers') }}</span>
            </template>
            <a-button type="text" size="small" :aria-label="t('remove')" :disabled="disabled" @click="update({ exemption: undefined })">
              <AIcon type="CloseOutlined" />
            </a-button>
          </div>
          <small v-if="editor.noExceptions">{{ t('emptyRelation') }}</small>
          <small v-if="clock.exemption.relation && !editor.loading && !supportsTiming(editor.exceptionFields, 'perPeriod')">{{ t('noInterval') }}</small>
          <FactEditor v-if="clock.exemption.relation" :value="clock.exemption.when" :fields="editor.exceptionFields"
                      :disabled="disabled" :loading="editor.loading" :prefix="t('where')" :add-label="t('qualify')"
                      @update:value="update({ exemption: { ...clock.exemption, when: $event } })" />
        </div>
        <a-button v-else-if="editor.relations.length" type="link" size="small" :disabled="disabled"
                  @click="update({ exemption: { when: [] } })">+ {{ t('except') }}</a-button>
      </template>
      <small v-else-if="!starts.length && !editor.loading">{{ t('noStart') }}</small>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import GoalWord from './GoalWord.vue'
import FactEditor from './FactEditor.vue'
import { durationUnits, isMinuteField, linkKey, maxDurationCases, memberKey, type Member, type Field, type TimingDraft, type Draft } from './model'
import { fieldOption, supportsTiming } from './catalog'
import { messages } from './messages'
import type { Editor } from './useGoalEditor'
const props = defineProps<{ value: Draft; editor: Editor; disabled: boolean }>()
const emit = defineEmits<{ (event: 'patch', value: Partial<Draft>): void }>()
const { t } = useI18n({ useScope: 'local', messages })
const clock = computed(() => props.value.timing)
const periodic = computed(() => clock.value?.type === 'perPeriod')
const sides = ['start', 'end'] as const
const choices = (keys: string[]) => keys.map(value => ({ value, label: t(value) }))
const key = (member?: Member) => member && memberKey(member)
const pick = (fields: Field[], id: string) => fields.find(f => key(f.member) === id)?.member
const options = (fields: Field[], history = false) => fields.map(f => fieldOption(f, t, history))
const times = (fields: Field[]) => options(fields.filter(f => f.time))
const samples = computed(() => props.editor.subjectFields.filter(f => f.history))
const starts = computed(() => times(props.editor.subjectFields))
const durations = computed(() => props.editor.subjectFields.filter(isMinuteField))
const hours = ref<boolean>()
const unit = computed(() => {
  const value = clock.value
  if (!value) return 'minutes'
  const divisible = !(Number(value.minutes) % 60)
  return (hours.value ?? !periodic.value) && divisible ? 'hours' : 'minutes'
})
const scale = computed(() => unit.value === 'hours' ? 60 : 1)
function update(change: Partial<TimingDraft>) {
  if (clock.value) emit('patch', { timing: { ...clock.value, ...change } })
}
function changeUnit(value: string) {
  hours.value = value === 'hours'
}
type Case = TimingDraft['cases'][number]
function caseScale(row: Case) {
  return (row.inHours ?? (!periodic.value && row.minutes % 60 === 0)) ? 60 : 1
}
function changeCaseUnit(i: number, row: Case, value: string) {
  const inHours = value === 'hours'
  setCase(i, { ...row, inHours })
}
const blank = (): Case => ({ when: [{ operator: 'eq' }], minutes: clock.value?.minutes || scale.value })
function switchCases() { update({ cases: clock.value?.cases.length ? [] : [blank()], minutes: clock.value?.minutes || scale.value }) }
function setCase(i: number, row: Case) { update({ cases: clock.value?.cases.map((r, index) => index === i ? row : r) }) }
function addCase() { update({ cases: [...(clock.value?.cases || []), blank()] }) }
function removeCase(i: number) {
  if (clock.value?.cases.length === 1) switchCases()
  else update({ cases: clock.value?.cases.filter((_, index) => index !== i) })
}
</script>

<style scoped>
.phrases { display: grid; gap: 10px; }
.sentence { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cases { padding: 10px 12px; background: var(--ant-primary-1, #f0f5ff); border-radius: 8px; }
.cases .sentence + .sentence { margin-top: 8px; }
small { display: block; color: var(--muted); font-size: 13px; }
:deep(.ant-input-number) { width: 82px; }
</style>
