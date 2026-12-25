<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ProcessComparison, ProcessPhrase, type ObjectPropertyMetadata } from '@jetlinks-web-core/components'
import { useEditorDismiss } from '@jetlinks-web-core/components/InlineEditSurface/useEditorDismiss'
import { comparisonOperators, scalar, type TriggerObject, type Reading } from '@jetlinks-web-core/components/ProcessEditor/model'
import { sceneUnitLabel } from '../thingModel'
import ConditionOperand from './ConditionOperand.vue'
import { comparable, comparisonValue, matchesTrigger, operandSource, operandText, triggerField, type Comparison, type Operand } from './conditions'

const props = defineProps<{ initial?: Comparison; subject?: TriggerObject; reading?: Reading; disabled?: boolean; editing: boolean }>()
const emit = defineEmits<{ edit: []; cancel: []; remove: []; apply: [row: Comparison] }>()
const { t } = useI18n()
const panel = ref<HTMLElement>()
const choosingTarget = ref(false)
const active = ref<'left' | 'operator' | 'value' | 'reference'>()
const draft = shallowRef<Partial<Comparison>>({})
const row = computed(() => props.editing ? draft.value : props.initial || {})
const left = computed(() => row.value.left)
const right = computed(() => row.value.right)
const operator = computed(() => row.value.operator || 'eq')
const literal = computed(() => right.value && 'value' in right.value ? right.value.value : undefined)
const sourceChanged = computed(() => !!left.value?.path && !!props.reading && !matchesTrigger(left.value, props.reading))
const field = computed<ObjectPropertyMetadata | undefined>(() => {
  const current = left.value
  if (!current || sourceChanged.value) return
  return current.metadata || { id: current.property || current.fieldId || current.label, name: current.label,
    valueType: { type: current.valueType === 'number' ? 'double' : current.valueType, unit: current.unit } }
})
const choices = computed(() => {
  if (!field.value) return []
  const keys: string[] = [...comparisonOperators(field.value)]
  if (left.value?.valueType === 'string' && field.value.valueType.type !== 'enum' && (!right.value || 'value' in right.value))
    keys.push('like', 'nlike')
  return keys.map(value => ({ value, label: t(['like', 'nlike'].includes(value)
    ? 'IotSceneLinkage.term.' + value : 'components.ProcessEditor.' + value) }))
})
const valid = computed(() => !sourceChanged.value && left.value && (!left.value.path || !!props.reading) && right.value && comparable(left.value, right.value, operator.value))
const current = computed(() => right.value && !('value' in right.value) ? right.value : undefined)
const text = computed(() => left.value && right.value ? comparisonValue(left.value, right.value, t) : t('components.ProcessEditor.fill'))
const incomplete = ref(false)
function finish() {
  if (!valid.value || !left.value || !right.value) {
    incomplete.value = true
    return false
  }
  emit('apply', { left: left.value, operator: operator.value, right: right.value })
  return true
}
function open(word: NonNullable<typeof active.value>, target = false) {
  choosingTarget.value = target
  if (!props.editing) {
    draft.value = { ...props.initial }
    emit('edit')
  }
  incomplete.value = false
  active.value = word === 'value' && current.value ? 'reference' : word
}
watch(() => props.editing, editing => {
  if (!editing) {
    active.value = undefined
    incomplete.value = false
  } else if (!props.initial) {
    draft.value = props.reading ? { left: triggerField(props.reading) } : {}
    active.value = props.reading ? 'operator' : 'left'
  }
}, { immediate: true })
function chooseLeft(value: Operand) {
  draft.value = { ...draft.value, left: value }
  if (!choices.value.some(item => item.value === operator.value)) draft.value = { left: value }
  if (valid.value) finish()
  else {
    draft.value = { left: value, operator: operator.value }
    active.value = 'operator'
  }
}
function select(operator: string) {
  draft.value = { ...draft.value, operator }
  if (valid.value) finish()
  else active.value = 'value'
}
function change(value: unknown) {
  draft.value = { ...draft.value, right: scalar(value) ? { value } : undefined }
}
function reference(value: Operand) {
  draft.value = { ...draft.value, right: value }
  finish()
}
function cancel() {
  const trigger = panel.value?.querySelector<HTMLElement>('button[aria-expanded=true]')
  emit('cancel')
  void nextTick(() => (trigger?.isConnected ? trigger : panel.value?.querySelector('button'))?.focus({ preventScroll: true }))
}
watch([active, panel], ([part, root]) => {
  if (part === 'value') root?.querySelector<HTMLElement>('input,textarea')?.focus({ preventScroll: true })
}, { flush: 'post' })
useEditorDismiss({ active: computed(() => props.editing), panel, anchor: () => panel.value,
  dismiss(escape) { if (escape) cancel(); else finish() } })
defineExpose({ finish })
</script>

<template>
  <div ref="panel" class="comparison-row" @keydown.esc.prevent.stop="cancel">
    <div class="words">
      <strong>{{ t('IotSceneLinkage.rule.and') }}</strong>
      <a-popover placement="bottomLeft" trigger="click" :open="active === 'left'">
        <template #content>
          <ConditionOperand v-if="active === 'left'" :key="String(choosingTarget)" :selecting="choosingTarget" :initial="left" :reading="reading" :subject="subject"
            :operator="operator" @select="chooseLeft" @keydown.esc="cancel" />
        </template>
        <span v-if="left?.object">
          <ProcessPhrase :text="operandSource(left, t)" :disabled="disabled" @edit="open('left', true)" />
          {{ t('IotSceneLinkage.summary.deviceThingModelConnector') }}
          <ProcessPhrase :text="left.label" :disabled="disabled" @edit="open('left')" />
        </span>
        <ProcessPhrase v-else :text="left ? operandText(left, t) : t('IotSceneLinkage.compare.choose')" :disabled="disabled"
          :expanded="active === 'left'" @edit="open('left')" />
      </a-popover>
      <ProcessComparison v-if="left" :operator="operator" :choices="choices" :active="active"
        :field="active === 'value' ? field : undefined" :value="literal" :numeric="typeof literal === 'number' && field?.valueType.type !== 'enum'"
        :unit="left.unit && sceneUnitLabel(left.unit)" :text="text" :incomplete="incomplete" :disabled="disabled || sourceChanged"
        @edit="open" @dismiss="cancel" @select="select" @change="change" @enter="finish">
        <template v-if="current?.object" #value>
          <ProcessPhrase :text="operandSource(current, t)" :disabled="disabled || sourceChanged" @edit="open('reference', true)" />
          {{ t('IotSceneLinkage.summary.deviceThingModelConnector') }}
          <ProcessPhrase :text="current.label" :disabled="disabled || sourceChanged" @edit="open('reference')" />
        </template>
        <template v-if="!['like', 'nlike'].includes(operator)" #valueMenu>
          <div @keydown.esc.prevent.stop="cancel">
            <ConditionOperand v-if="active === 'reference'" :key="String(choosingTarget)" :initial="current"
              :left="left" :operator="operator" :subject="subject" :selecting="choosingTarget" @select="reference">
              <a-button type="link" size="small" @click="change(undefined); active = 'value'">
                {{ t('IotSceneLinkage.compare.enter') }}
              </a-button>
            </ConditionOperand>
            <a-button v-else type="link" size="small" @click="open('reference')">
              <AIcon type="SwapOutlined" />{{ t('IotSceneLinkage.compare.other') }}
            </a-button>
          </div>
        </template>
      </ProcessComparison>
    </div>
    <div class="row-tools">
      <a-button v-if="editing" type="link" size="small" :disabled="!valid" :aria-label="t('components.ProcessEditor.apply')" @click="finish">
        <AIcon type="CheckOutlined" />
      </a-button>
      <a-button type="text" size="small" :disabled="disabled" :aria-label="t(editing ? 'components.ProcessEditor.cancel' : 'components.ProcessEditor.delete')"
        @click="editing ? cancel() : emit('remove')"><AIcon type="CloseOutlined" /></a-button>
    </div>
    <span v-if="sourceChanged || (incomplete && !valid)" role="alert">
      {{ t(sourceChanged ? 'IotSceneLinkage.compare.changed' : 'IotSceneLinkage.compare.mismatch') }}
    </span>
  </div>
</template>

<style scoped>
.comparison-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; width: 100%; align-items: start; gap: 4px; }
.words { display: flex; align-items: center; min-height: 32px; gap: 2px; flex-wrap: wrap; }
.words strong { margin-inline-end: 4px; }
.row-tools { display: flex; justify-content: flex-end; align-items: center; width: 52px; min-height: 32px; }
.row-tools :deep(button) { padding-inline: 4px; }
.row-tools :deep(.ant-btn-text) { color: var(--jet-theme-text-secondary, var(--ant-color-text-secondary)); }
[role=alert] { grid-column: 1 / -1; color: var(--ant-color-error); font-size: 14px; }
</style>
