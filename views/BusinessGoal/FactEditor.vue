<template>
  <div v-for="(row, i) in value" :key="i" class="phrase">
    <span v-if="i || prefix" class="connector">{{ i ? t('andWord') : prefix }}</span>
    <GoalWord :ref="el => setRef(i, el)" :value="row.member && memberKey(row.member)" :options="options" searchable
              :disabled="disabled" :loading="loading" :placeholder="t('field')" @change="select(i, $event)" />
    <template v-if="selected[i]">
      <GoalWord :value="row.operator" :disabled="disabled" :placeholder="t('comparison')"
                :options="operators(selected[i]).map(value => ({ value, label: t(value) }))"
                @change="update(i, { ...row, operator: $event })" />
      <GoalWord v-if="selected[i]?.choices" :value="choiceIndex(row, i)" :placeholder="t('chooseValue')"
                :options="choices(i)" :disabled="disabled" @change="changeValue(i, selected[i]?.choices?.[Number($event)]?.value)" />
      <ReferenceWord v-else-if="selected[i]?.reference" :reference="selected[i]!.reference!"
                             :label="selected[i]!.name" :disabled="disabled" :value="row.value == null ? undefined : String(row.value)"
                             @update:value="changeValue(i, $event ?? undefined)" />
      <a-date-picker v-else-if="selected[i]?.time" show-time value-format="x" :disabled="disabled"
                     :value="row.value == null ? undefined : String(row.value)" :placeholder="selected[i]?.name"
                     @change="changeValue(i, $event == null ? undefined : Number($event))" />
      <Editable v-else class="value" :class="{ invalid: invalid[i] }" :value="String(row.value ?? '')"
                :component-props="{ disabled, inputmode: numeric(i) ? 'decimal' : 'text', maxlength: numeric(i) ? 64 : 512,
                  placeholder: t(numeric(i) ? 'number' : 'text'), 'aria-label': selected[i]?.name }"
                @change="changeValue(i, String($event ?? ''))">
        {{ row.value ?? t(numeric(i) ? 'number' : 'text') }}{{ selected[i]?.unit }}
        <AIcon type="EditOutlined" aria-hidden="true" />
      </Editable>
    </template>
    <a-button v-if="!required || value.length > 1" size="small" type="text" :disabled="disabled"
              :aria-label="t('remove')" :title="t('remove')" @click="remove(i)">
      <template #icon><AIcon type="CloseOutlined" /></template>
    </a-button>
  </div>
  <div v-if="!loading && value.length && !fields.length" class="error" role="alert">{{ t('noFields') }}</div>
  <div v-else-if="invalid.some(Boolean)" class="error" role="alert">{{ t('invalidValue') }}</div>
  <a-button v-if="value.length < maxComparisons" type="link" size="small" class="add" :disabled="disabled || loading" @click="add">
    <template #icon><AIcon :type="!value.length && !required ? 'FilterOutlined' : 'PlusOutlined'" /></template>
    {{ value.length ? t('another') : addLabel }}
  </a-button>
</template>

<script setup lang="ts">
import { computed, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import ReferenceWord from './ReferenceWord.vue'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import GoalWord from './GoalWord.vue'
import { fieldOption } from './catalog'
import { messages } from './messages'
import { fieldOf, literal, maxComparisons, memberKey, operators, type Clause, type Field, type Scalar } from './model'

const props = defineProps<{
  value: Clause[]; fields: Field[]; loading: boolean; required?: boolean; disabled: boolean; addLabel?: string; prefix?: string
}>()
const emit = defineEmits<{ (event: 'update:value', value: Clause[]): void }>()
const { t } = useI18n({ useScope: 'local', messages })
const options = computed(() => props.fields.map(field => fieldOption(field, t)))
const selected = computed(() => props.value.map(row => fieldOf(props.fields, row)))
const invalid = computed(() => props.value.map((row, i) => {
  const field = selected.value[i]
  return row.value != null && field && !literal(row, field)
}))
const inputs = new Map<number, InstanceType<typeof GoalWord>>()
function setRef(i: number, el: unknown) {
  if (el) inputs.set(i, el as InstanceType<typeof GoalWord>)
  else inputs.delete(i)
}
const numeric = (i: number) => selected.value[i]?.kind !== 'string'
function choices(i: number) {
  return selected.value[i]?.choices?.map((choice, index) => ({ label: choice.label, value: String(index) })) || []
}
function choiceIndex(row: Clause, i: number) {
  const index = selected.value[i]?.choices?.findIndex(option => option.value === row.value)
  return index != null && index >= 0 ? String(index) : undefined
}
function update(i: number, row: Clause) {
  emit('update:value', props.value.map((item, index) => i === index ? row : item))
}
function select(i: number, key: string) {
  const member = props.fields.find(item => memberKey(item.member) === key)?.member
  update(i, { member, operator: 'eq' })
}
function changeValue(i: number, value?: Scalar) {
  update(i, { ...props.value[i], value, valueType: undefined })
}
async function add() {
  const index = props.value.length
  emit('update:value', [...props.value, { operator: 'eq' }])
  await nextTick()
  inputs.get(index)?.edit()
}
function remove(i: number) { emit('update:value', props.value.filter((_, index) => index !== i)) }
</script>

<style scoped>
.phrase { display: inline-flex; align-items: center; gap: 7px; flex-wrap: wrap; max-width: 100%; min-width: 0; }
.value { background: var(--ant-primary-1, #f0f5ff); border-radius: 5px; color: var(--jet-theme-primary, #315efb); min-width: 76px; }
.value.invalid { outline: 1px solid var(--ant-color-error, #cf1322); }
.connector, .add { font-size: 14px; color: var(--jet-theme-text-secondary, #52627a); }
.add:hover { color: var(--jet-theme-primary, #315efb); }
.error { width: 100%; font-size: 13px; color: var(--ant-color-error, #cf1322); }
</style>
