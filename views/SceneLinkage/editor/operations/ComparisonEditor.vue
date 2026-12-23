<script setup lang="ts">
import { sceneUnitLabel } from '../thingModel'
import { computed, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import ConditionOperand from './ConditionOperand.vue'
import { comparable, operators, type Comparison, type Operand } from './conditions'
import type { TriggerObject, Reading } from '@jetlinks-web-core/components/ProcessEditor/model'

const props = defineProps<{ initial?: Comparison; subject?: TriggerObject; reading?: Reading }>()
const emit = defineEmits<{ cancel: []; apply: [value: Comparison] }>()
const { t } = useI18n()
const left = shallowRef<Operand>(), field = shallowRef<Operand>()
const operator = ref(props.initial?.operator || 'eq')
const initial = props.initial?.right
const constant = ref(!initial || 'value' in initial)
const literal = ref(initial && 'value' in initial ? initial.value : undefined)
const right = computed(() => constant.value ? literal.value == null ? undefined : { value: literal.value } : field.value)
const result = computed(() => left.value && right.value && comparable(left.value, right.value, operator.value)
  ? { left: left.value, right: right.value, operator: operator.value } : undefined)
</script>

<template>
  <a-modal open :width="540" :mask-closable="false" :title="t('IotSceneLinkage.compare.title')"
    :ok-button-props="{ disabled: !result }" @cancel="emit('cancel')" @ok="result && emit('apply', result)">
    <div class="comparison-editor">
      <ConditionOperand :initial="props.initial?.left" :subject="subject" :reading="reading"
        @change="left = $event" />
      <a-select v-model:value="operator" :aria-label="t('IotSceneLinkage.compare.operator')" style="width: 96px">
        <a-select-option v-for="(label, key) in operators" :key="key" :value="key"
          :disabled="left?.valueType !== 'number' && !['eq', 'ne'].includes(key)">{{ label }}</a-select-option>
      </a-select>
      <a-radio-group v-model:value="constant" size="small" button-style="solid">
        <a-radio-button :value="true">{{ t('IotSceneLinkage.compare.literal') }}</a-radio-button>
        <a-radio-button :value="false">{{ t('IotSceneLinkage.compare.property') }}</a-radio-button>
      </a-radio-group>
      <ConditionOperand v-if="!constant" :initial="initial && !('value' in initial) ? initial : undefined"
        :subject="subject" @change="field = $event" />
      <a-input-number v-else-if="left?.valueType === 'number'" v-model:value="literal" style="width: 100%" :addon-after="left.unit && sceneUnitLabel(left.unit)" />
      <a-select v-else-if="left?.valueType === 'boolean'" v-model:value="literal"
        :options="[{ value: true, label: 'true' }, { value: false, label: 'false' }]" />
      <a-input v-else v-model:value="literal" :maxlength="512" :disabled="!left" />
      <div v-if="left && right && !result" role="alert">{{ t('IotSceneLinkage.compare.mismatch') }}</div>
      <small v-else>{{ t('IotSceneLinkage.compare.hint') }}</small>
    </div>
  </a-modal>
</template>

<style scoped>
.comparison-editor { display: grid; gap: 14px; padding: 10px 0; max-height: 65vh; overflow: auto; grid-template-columns: minmax(0, 1fr); }
.comparison-editor small { color: var(--ant-color-text-secondary, #606b7b); }
.comparison-editor [role=alert] { color: var(--ant-color-error, #c63737); }
</style>
