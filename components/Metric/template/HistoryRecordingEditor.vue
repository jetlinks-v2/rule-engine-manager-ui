<template>
  <TemplateClause stacked icon="HistoryOutlined" :title="title || t('historyRecording')">
    <div class="history-recording">
      <div class="history-recording__row">
        <span>{{ t('historyRecordAs') }}</span>
        <Editable type="select" :value="mode" :component-props="{ disabled, bordered:false, defaultOpen:true, dropdownMatchSelectWidth:false, 'aria-label':t('historyRecording'), options:choices }" @change="choose($event as Mode)" />
      </div>
      <div v-if="mode === 'interval'" class="history-recording__row">
        <span>{{ t('historyRecordEvery') }}</span>
        <TemplateDuration :model-value="duration(output.history?.intervalMillis || 60000)" :min="0.001" :disabled="disabled" @update:model-value="setDuration('intervalMillis',$event)" />
      </div>
      <template v-if="mode === 'onChange'">
        <div class="history-recording__row">
          <span>{{ t('historyDeadband') }}</span>
          <Editable type="number" :value="output.history?.deadband || 0" :component-props="{ min:0, disabled, controls:false, bordered:false, 'aria-label':t('historyDeadband') }" @change="patch({ deadband:Number($event || 0) })" />
          <span v-if="output.unit">{{ output.unit }}</span>
        </div>
        <div class="history-recording__row">
          <span>{{ t('historyRecordAtMost') }}</span>
          <TemplateDuration :model-value="duration(output.history?.maxIntervalMillis || 0)" :disabled="disabled" :empty-label="t('historyNoHeartbeat')" @update:model-value="setDuration('maxIntervalMillis',$event)" />
        </div>
      </template>
    </div>
    <small v-if="['interval','onChange'].includes(metricStorageMode(output))">{{ t('historyRecordingIntervalHint') }}</small>
    <small v-else-if="metricStorageMode(output) === 'latest'">{{ t('historyLatestOnlyHint') }}</small>
  </TemplateClause>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import TemplateClause from './TemplateClause.vue'
import TemplateDuration from './TemplateDuration.vue'
import { durationSeconds } from './window'
import { metricMessages } from '../messages'
import type { MetricTemplateOutput, MetricHistoryPolicy } from '../types'
import { metricStorageMode, metricStorageSummary } from '../outputStorage'
const props = defineProps<{ output:MetricTemplateOutput; disabled?:boolean; title?:string; defaultOutput?:MetricTemplateOutput; inherited?:boolean; completeHistory?:boolean }>()
const emit = defineEmits<{ (event:'patch', value:Partial<MetricTemplateOutput>):void; (event:'inherit'):void }>()
const { t } = useI18n({ useScope:'local', messages:metricMessages })
type Mode = MetricHistoryPolicy['mode'] | 'latest' | 'inherit'
const mode = computed<Mode>(()=>props.inherited ? 'inherit' : metricStorageMode(props.output))
const choices = computed(()=>[
  ...(props.defaultOutput ? [{ value:'inherit', label:t('storageInheritTemplate',{ policy:metricStorageSummary(props.defaultOutput,t) }), icon:'BranchesOutlined', disabled:props.completeHistory && metricStorageMode(props.defaultOutput) !== 'all' }] : []),
  { value:'all', label:t('historyAllResults'), icon:'UnorderedListOutlined', description:t('historyAllResultsHint') },
  { value:'onChange', label:t('historyOnChange'), icon:'SwapOutlined', description:t('historyOnChangeHint'), disabled:props.completeHistory },
  { value:'interval', label:t('historyInterval'), icon:'ClockCircleOutlined', description:t('historyIntervalRecordingHint'), disabled:props.completeHistory },
  { value:'latest', label:t('configLatestOnly'), icon:'DashboardOutlined', description:t('historyLatestOnlyHint'), disabled:props.completeHistory },
])
function choose(value:Mode) {
  if (props.disabled) return
  if (props.completeHistory && (value === 'inherit' ? !props.defaultOutput || metricStorageMode(props.defaultOutput) !== 'all' : value !== 'all')) return
  if (value === 'inherit') { emit('inherit'); return }
  emit('patch',{ persist:value !== 'latest', latestOnly:value === 'latest', history:value === 'all' || value === 'latest' ? undefined : { mode:value, deadband:0, intervalMillis:value === 'interval' ? 60000 : 0, maxIntervalMillis:value === 'onChange' ? 60000 : 0 } })
}
function patch(fields:Partial<MetricHistoryPolicy>) { if (!props.disabled && props.output.history) emit('patch',{ history:{ ...props.output.history, ...fields } }) }
const duration = (millis:number)=>millis > 0 ? `PT${millis / 1000}S` : undefined
function setDuration(field:'intervalMillis'|'maxIntervalMillis', value?:string) {
  const millis = (durationSeconds(value) || 0) * 1000
  if (field === 'intervalMillis' && millis <= 0) return
  patch({ [field]:Math.round(millis) })
}
</script>
<style scoped lang="less">
.history-recording {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}
.history-recording__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--space-1);
  line-height: 2rem;
  min-width: 0;
}
.history-recording :deep(.editable-field) {
  color: var(--primary-color);
}
.history-recording :deep(.ant-input-number) {
  width: 4rem;
}
small {
  display: block;
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  line-height: 1.6;
}
</style>
