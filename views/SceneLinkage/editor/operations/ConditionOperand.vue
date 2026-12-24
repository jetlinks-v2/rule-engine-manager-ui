<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ObjectTargetPicker } from '@jetlinks-web-core/components'
import { SUBJECT, targetReader, type TriggerObject, type OperationTarget, type Reading } from '@jetlinks-web-core/components/ProcessEditor/model'
import { sceneUnitLabel } from '../thingModel'
import { operandTarget } from './service'
import { triggerField, comparable, operandText, type Operand } from './conditions'

const props = defineProps<{ initial?: Operand; subject?: TriggerObject; reading?: Reading; left?: Operand; operator: string }>()
defineEmits<{ select: [value: Operand] }>()
const { t, locale } = useI18n()
const start = operandTarget(props.initial, props.subject) || (props.subject && { ...props.subject, id: SUBJECT })
const target = shallowRef<OperationTarget>()
const fields = shallowRef<Operand[]>([])
const loading = ref(false), failed = ref(false), retry = ref(0)
const search = ref('')
const options = computed(() => fields.value.filter(field => !props.left || comparable(props.left, field, props.operator)))
const visible = computed(() => options.value.filter(field => field.label.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())))
watch([target, locale, retry], async ([root], _, cleanup) => {
  search.value = ''
  fields.value = []
  failed.value = false
  loading.value = !!root
  if (!root) return
  const controller = new AbortController()
  cleanup(() => controller.abort())
  try {
    const values = await targetReader(props.subject, controller.signal).properties(root, true)
    if (!controller.signal.aborted) fields.value = values
  } catch { if (!controller.signal.aborted) failed.value = true }
  finally { if (!controller.signal.aborted) loading.value = false }
})
</script>

<template>
  <div class="data-picker">
    <button v-if="reading" type="button" class="data-choice" @click="$emit('select', triggerField(reading))">
      <AIcon type="ThunderboltOutlined" />{{ operandText(triggerField(reading), t) }}
    </button>
    <ObjectTargetPicker purpose="current" :initial="start" :target="subject" @change="target = $event" />
    <template v-if="target">
      <a-spin v-if="loading" size="small" />
      <a-button v-else-if="failed" type="link" @click="retry++">{{ t('components.ProcessEditor.retry') }}</a-button>
      <template v-else-if="options.length">
        <a-input v-if="options.length > 6" v-model:value="search" allow-clear :placeholder="t('IotSceneLinkage.compare.search')" />
        <div class="fields">
          <button v-for="item in visible" :key="JSON.stringify([item.memberProvider, item.property])" type="button"
            class="data-choice" @click="$emit('select', item)">
            <span>{{ item.label }}<small v-if="item.providerName && fields.some(other => other !== item && other.label === item.label)"> · {{ item.providerName }}</small></span>
            <small v-if="item.unit">{{ sceneUnitLabel(item.unit) }}</small>
          </button>
          <small v-if="!visible.length">{{ t('IotSceneLinkage.compare.noMatch') }}</small>
        </div>
      </template>
      <small v-else>{{ t('IotSceneLinkage.compare.empty') }}</small>
      <small v-if="target.related">{{ t('IotSceneLinkage.compare.unique') }}</small>
    </template>
  </div>
</template>

<style scoped>
.data-picker { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; width: min(304px, 72vw); }
.fields { max-height: min(216px, 32vh); overflow: auto; }
.data-choice {
  display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px;
  border: 0; background: transparent; border-radius: var(--ant-border-radius, 6px);
  cursor: pointer; text-align: start; font: inherit; color: inherit; overflow-wrap: anywhere;
}
.data-choice:hover, .data-choice:focus-visible { background: var(--jet-theme-primary-soft, var(--ant-color-primary-bg)); }
.data-picker small { color: var(--jet-theme-text-secondary, var(--ant-color-text-secondary)); font-size: 13px; }
.data-choice > small { margin-inline-start: auto; }
</style>
