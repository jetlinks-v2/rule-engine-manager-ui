<script setup lang="ts">
import { sceneUnitLabel } from '../thingModel'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ObjectTargetPicker } from '@jetlinks-web-core/components'
import { operandTarget } from './service'
import { triggerField, type Operand } from './conditions'
import { targetReader, type TriggerObject, type OperationTarget, type Reading } from '@jetlinks-web-core/components/ProcessEditor/model'

const props = defineProps<{ initial?: Operand; subject?: TriggerObject; reading?: Reading }>()
const emit = defineEmits<{ change: [value?: Operand] }>()
const { t } = useI18n()
const mode = ref(props.initial?.object || !props.reading ? 'object' : 'trigger')
const target = shallowRef<OperationTarget>()
const options = shallowRef<Operand[]>([])
const selected = ref<number>()
const loading = ref(false), failed = ref(false), retry = ref(0)
const current = computed(() => mode.value === 'trigger'
  ? props.reading && triggerField(props.reading)
  : selected.value === undefined ? undefined : options.value[selected.value])
watch(current, value => emit('change', value), { immediate: true })
watch([target, mode, retry], async ([root, kind], _, onCleanup) => {
  options.value = []
  selected.value = undefined
  failed.value = false
  if (!root || kind !== 'object') return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  loading.value = true
  try {
    const fields = await targetReader(props.subject, controller.signal).properties(root, true)
    if (controller.signal.aborted) return
    options.value = fields
    const index = fields.findIndex(item => item.memberProvider === props.initial?.memberProvider && item.property === props.initial?.property)
    if (index >= 0) selected.value = index
  } catch { if (!controller.signal.aborted) failed.value = true }
  finally { if (!controller.signal.aborted) loading.value = false }
})
</script>

<template>
  <div class="condition-operand">
    <a-radio-group v-if="reading" v-model:value="mode" size="small" button-style="solid">
      <a-radio-button value="trigger">{{ t('IotSceneLinkage.compare.trigger') }}</a-radio-button>
      <a-radio-button value="object">{{ t('IotSceneLinkage.compare.property') }}</a-radio-button>
    </a-radio-group>
    <span v-if="mode === 'trigger'">{{ reading?.name }} {{ reading?.unit && sceneUnitLabel(reading.unit) }}</span>
    <template v-else>
      <ObjectTargetPicker purpose="current" :initial="operandTarget(initial, subject)" :target="subject" @change="target = $event" />
      <template v-if="target">
        <a-spin v-if="loading" />
        <a-button v-else-if="failed" type="link" @click="retry++">{{ t('IotSceneLinkage.action.retry') }}</a-button>
        <a-select v-else-if="options.length" v-model:value="selected" show-search option-filter-prop="label"
          :placeholder="t('IotSceneLinkage.compare.property')"
          :options="options.map((field, value) => ({ value, label: [field.label, field.unit && sceneUnitLabel(field.unit)].filter(Boolean).join(' ') }))" />
        <a-empty v-else :description="t('IotSceneLinkage.compare.empty')" />
      </template>
    </template>
  </div>
</template>

<style scoped>
.condition-operand { display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr); }
</style>
