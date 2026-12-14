<template>
  <span v-if="disabled" class="batch-parameter-read">{{ parameterValueText(parameter,modelValue,t) }}</span>
  <InlineEditSurface v-else-if="complex" ref="surface" :open="open" :label="parameter.name || parameter.id" :options="{placement:'popover'}">
    <template #display="{contentId}"><span ref="anchor"><a-button block :aria-expanded="open" :aria-controls="contentId" :title="parameterValueText(parameter,modelValue,t)" @click="open = true">{{ parameterValueText(parameter,modelValue,t) }}</a-button></span></template>
    <section class="batch-parameter-editor"><b>{{ parameter.name || parameter.id }}</b><div><MetricParameterValue :parameter="parameter" v-model="draft" /></div><footer><a-button size="small" @click="cancel">{{ t('cancel') }}</a-button><a-button type="primary" size="small" @click="finish">{{ t('batchApplySettings') }}</a-button></footer></section>
  </InlineEditSurface>
  <MetricParameterValue v-else :parameter="parameter" :model-value="modelValue" @update:model-value="emit('update:modelValue',$event)" />
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { isEqual } from 'lodash-es'
import { useI18n } from 'vue-i18n'
import { InlineEditSurface, useEditorDismiss } from '@jetlinks-web-core/components/InlineEditSurface'
import MetricParameterValue from '../MetricParameterValue.vue'
import { parameterValueText } from '../parameterPresentation'
import { metricMessages } from '../messages'
import { copy } from '../service'
import type { MetricParameter } from '../types'
const props = defineProps<{parameter:MetricParameter;modelValue:unknown;disabled?:boolean}>()
const emit = defineEmits<{'update:modelValue':[value:unknown]}>()
const {t} = useI18n({useScope:'local',messages:metricMessages})
const open = ref(false), anchor = ref<HTMLElement>(), surface = ref<InstanceType<typeof InlineEditSurface>>()
const draft = ref<unknown>()
watch(open,value=>{if(value)draft.value = props.modelValue === undefined ? undefined : copy(props.modelValue)})
const complex = computed(()=>['object','array'].includes(props.parameter.valueType?.type || ''))
function cancel() {open.value = false}
function finish() {
  if (!props.disabled && !isEqual(draft.value,props.modelValue)) emit('update:modelValue',draft.value)
  open.value = false
}
watch(()=>props.disabled,value=>{if(value)cancel()})
useEditorDismiss({active:open,panel:computed(()=>surface.value?.element),anchor:()=>anchor.value,dismiss:keyboard=>{if(keyboard)cancel();else finish()}})
</script>
<style scoped>
.batch-parameter-read{overflow-wrap:anywhere}.batch-parameter-editor{display:flex;flex-direction:column;gap:12px;width:360px;max-width:calc(100vw - 48px);padding:12px;box-sizing:border-box}.batch-parameter-editor>b{font-size:13px;font-weight:500}.batch-parameter-editor>div{max-height:50dvh;overflow:auto}.batch-parameter-editor>footer{display:flex;justify-content:flex-end;gap:8px}
</style>
