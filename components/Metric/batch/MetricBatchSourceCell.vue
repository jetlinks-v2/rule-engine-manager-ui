<template>
  <InlineEditSurface ref="surface" :open="open && !!picker?.editor" :label="input.name || input.id" :options="{placement:'popover'}">
    <template #display="{contentId}">
      <span ref="anchor" class="batch-source-cell">
        <button type="button" class="inline-edit-trigger batch-source-cell__trigger" :class="{'is-missing':!mapping,'is-invalid':!!error}" :disabled="disabled || !picker" :aria-expanded="open" :aria-controls="contentId" :aria-label="`${input.name || input.id} · ${label || mapping?.id || t('batchBindSource')}`" @click="choose">
          <AIcon :type="loading ? 'LoadingOutlined' : 'LinkOutlined'" :spin="loading" /><span>{{ label || mapping?.id || t('batchBindSource') }}</span><AIcon v-if="!disabled" type="DownOutlined" />
        </button>
        <small v-if="error || failure" role="status">{{ error || failure }}</small>
      </span>
    </template>
    <div class="batch-source-editor">
      <header><b>{{ input.name || input.id }}</b><a-button type="text" size="small" :aria-label="t('close')" @click="close"><AIcon type="CloseOutlined" /></a-button></header>
      <div class="batch-source-editor__body"><component :is="picker.editor" v-if="open && picker?.editor" /></div>
    </div>
  </InlineEditSurface>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { InlineEditSurface, useEditorDismiss } from '@jetlinks-web-core/components/InlineEditSurface'
import { metricMessages } from '../messages'
import { useMetricBatchSource, type MetricBatchSourceProps } from './useMetricBatchSource'
import type { MetricSourceSelection } from '../types'
const props = defineProps<MetricBatchSourceProps>()
const emit = defineEmits<{select:[value:MetricSourceSelection]}>()
const {t} = useI18n({useScope:'local',messages:metricMessages})
const {open,failure,choose,close} = useMetricBatchSource(props,value=>emit('select',value))
const surface = ref<InstanceType<typeof InlineEditSurface>>(), anchor = ref<HTMLElement>()
useEditorDismiss({active:open,panel:computed(()=>surface.value?.element),anchor:()=>anchor.value,dismiss:close})
</script>
<style scoped>
.batch-source-cell{display:grid;gap:4px;min-width:0}.batch-source-cell__trigger{display:flex;align-items:center;gap:6px;width:100%;min-height:32px;text-align:start;color:var(--ink-2);border:1px solid var(--line);border-radius:var(--r-1,4px);background:var(--panel-background);padding:4px 8px;font:inherit;cursor:pointer}.batch-source-cell__trigger>span:not(.anticon){flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.batch-source-cell__trigger.is-missing{color:var(--accent)}.batch-source-cell__trigger:disabled{cursor:default;background:transparent;border-color:transparent}.batch-source-cell__trigger.is-invalid,.batch-source-cell small{color:var(--error-color,#ff4d4f)}.batch-source-cell small{font-size:12px}.batch-source-cell__trigger:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.batch-source-editor{display:flex;flex-direction:column;gap:8px;width:390px;max-width:calc(100vw - 48px);height:min(520px,calc(100dvh - 100px));padding:12px;box-sizing:border-box}.batch-source-editor>header{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none}.batch-source-editor>header>b{font-size:13px;font-weight:500}.batch-source-editor__body{flex:1;min-height:0;overflow:hidden}
</style>
