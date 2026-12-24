<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ObjectTargetPicker } from '@jetlinks-web-core/components'
import { SUBJECT, targetReader, type TriggerObject, type OperationTarget, type Reading } from '@jetlinks-web-core/components/ProcessEditor/model'
import { sceneUnitLabel } from '../thingModel'
import { operandTarget } from './service'
import { triggerField, comparable, operandText, type Operand } from './conditions'

const props = defineProps<{ selecting?: boolean; initial?: Operand; subject?: TriggerObject; reading?: Reading; left?: Operand; operator: string }>()
defineEmits<{ select: [value: Operand] }>()
const { t, locale } = useI18n()
const start = operandTarget(props.initial, props.subject) || (props.subject && { ...props.subject, id: SUBJECT })
const target = shallowRef<OperationTarget | undefined>(start)
const fields = shallowRef<Operand[]>([])
const browsing = ref(!!props.selecting || !start)
const preview = ref('')
const loading = ref(false), failed = ref(false), retry = ref(0)
const search = ref('')
const options = computed(() => fields.value.filter(field => !props.left || comparable(props.left, field, props.operator)))
const visible = computed(() => options.value.filter(field => field.label.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())))
watch([target, locale, retry, browsing], async ([root, , , choosing], _, cleanup) => {
  search.value = ''
  preview.value = ''
  fields.value = []
  failed.value = false
  loading.value = !!root && !choosing
  if (!root || choosing) return
  const controller = new AbortController()
  cleanup(() => controller.abort())
  try {
    const reader = targetReader(props.subject, controller.signal)
    const values = await reader.properties(root, true)
    if (root.related && values.length) {
      const resolved = await reader.selected(root)
      if (!controller.signal.aborted && resolved && 'name' in resolved && typeof resolved.name === 'string')
        preview.value = resolved.name
    }
    if (!controller.signal.aborted) fields.value = values
  } catch { if (!controller.signal.aborted) failed.value = true }
  finally { if (!controller.signal.aborted) loading.value = false }
}, { immediate: true })
</script>

<template>
  <div class="data-picker">
    <button v-if="reading && (!browsing || !target)" type="button" class="data-choice" @click="$emit('select', triggerField(reading))">
      <AIcon type="ThunderboltOutlined" />{{ operandText(triggerField(reading), t) }}
    </button>
    <ObjectTargetPicker purpose="current" :initial="start" :target="subject" :selecting="selecting" @browse="browsing = $event" @change="target = $event" />
    <template v-if="target && !browsing">
      <a-spin v-if="loading" size="small" />
      <a-button v-else-if="failed" type="link" @click="retry++">{{ t('components.ProcessEditor.retry') }}</a-button>
      <template v-else-if="options.length">
        <small v-if="preview">{{ t('IotSceneLinkage.compare.resolved', { name: preview }) }}</small>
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
      <small v-else>{{ t(target.related && !fields.length ? 'IotSceneLinkage.compare.unique' : 'IotSceneLinkage.compare.empty') }}</small>
    </template>
    <slot v-if="!browsing || !target" />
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
