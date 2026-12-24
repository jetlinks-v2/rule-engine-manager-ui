<script setup lang="ts">
import { sceneUnitLabel } from '../thingModel'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ConditionOperand from './ConditionOperand.vue'
import { comparable, operators, type Comparison, type Operand } from './conditions'
import { comparisonOperators, type TriggerObject, type Reading } from '@jetlinks-web-core/components/ProcessEditor/model'

const props = defineProps<{ initial?: Comparison; subject?: TriggerObject; reading?: Reading }>()
const emit = defineEmits<{ cancel: []; apply: [value: Comparison] }>()
const { t } = useI18n()
const left = shallowRef<Operand>(), field = shallowRef<Operand>()
const operator = ref(props.initial?.operator || 'eq')
const initial = props.initial?.right
const constant = ref(!initial || 'value' in initial)
const literal = ref(initial && 'value' in initial ? initial.value : undefined)
const right = computed(() => constant.value ? literal.value == null ? undefined : { value: literal.value } : field.value)
const comparisons = computed(() => left.value?.metadata ? comparisonOperators(left.value.metadata)
  : left.value?.valueType === 'number' ? Object.keys(operators) : ['eq', 'ne'])
watch(comparisons, keys => { if (left.value && !keys.includes(operator.value)) operator.value = 'eq' })
const choices = computed(() => left.value?.metadata?.valueType.type === 'enum'
  ? left.value.metadata.valueType.elements?.map(item => ({ value: item.value, label: item.text })) : undefined)
const result = computed(() => left.value && right.value && comparable(left.value, right.value, operator.value)
  ? { left: left.value, right: right.value, operator: operator.value } : undefined)
</script>

<template>
  <a-modal open :width="540" :mask-closable="false" :title="t('IotSceneLinkage.compare.title')"
    :ok-button-props="{ disabled: !result }" @cancel="emit('cancel')" @ok="result && emit('apply', result)">
    <div class="comparison-editor">
      <ConditionOperand :initial="props.initial?.left" :subject="subject" :reading="reading"
        @change="left = $event" />
      <a-select v-model:value="operator" :aria-label="t('IotSceneLinkage.compare.operator')" style="min-width: 110px">
        <a-select-option v-for="key in comparisons" :key="key" :value="key">{{ t('components.ProcessEditor.' + key) }}</a-select-option>
      </a-select>
      <a-radio-group v-model:value="constant" size="small" button-style="solid">
        <a-radio-button :value="true">{{ t('IotSceneLinkage.compare.literal') }}</a-radio-button>
        <a-radio-button :value="false">{{ t('IotSceneLinkage.compare.property') }}</a-radio-button>
      </a-radio-group>
      <ConditionOperand v-if="!constant" :initial="initial && !('value' in initial) ? initial : undefined"
        :subject="subject" @change="field = $event" />
      <a-select v-else-if="choices" v-model:value="literal" :options="choices" :placeholder="t('components.ProcessEditor.selectReference')" />
      <a-input-number v-else-if="left?.valueType === 'number'" v-model:value="literal" style="width: 100%" :addon-after="left.unit && sceneUnitLabel(left.unit)" />
      <a-select v-else-if="left?.valueType === 'boolean'" v-model:value="literal"
        :options="[{ value: true, label: t('components.ProcessEditor.true') }, { value: false, label: t('components.ProcessEditor.false') }]" />
      <a-input v-else v-model:value="literal" :maxlength="512" :disabled="!left" />
      <div v-if="left && right && !result" role="alert">{{ t('IotSceneLinkage.compare.mismatch') }}</div>
      <small v-else-if="left?.object?.related || (!constant && field?.object?.related)">{{ t('IotSceneLinkage.compare.unique') }}</small>
      <small v-else>{{ t('IotSceneLinkage.compare.hint') }}</small>
    </div>
  </a-modal>
</template>

<style scoped>
.comparison-editor { display: grid; gap: 14px; padding: 10px 0; max-height: 65vh; overflow: auto; grid-template-columns: minmax(0, 1fr); }
.comparison-editor small { color: var(--ant-color-text-secondary, #606b7b); }
.comparison-editor [role=alert] { color: var(--ant-color-error, #c63737); }
</style>
