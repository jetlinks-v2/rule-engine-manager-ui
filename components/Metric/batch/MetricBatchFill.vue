<template>
  <div class="batch-fill">
    <header class="batch-fill__head"><strong>{{ t('batchFillTitle') }}</strong><span>{{ t('batchSelectedRows',{count:targets.length}) }}</span></header>
    <a-form layout="vertical" class="batch-fill__fields">
      <a-form-item :label="t('batchFillFieldLabel')" class="batch-fill__item batch-fill__field">
        <a-select v-model:value="fieldKey" :options="fields" option-label-prop="label" :disabled="disabled" :aria-label="t('batchFillField')" style="width:100%">
          <template #option="option"><SelectOption :label="option.label" :description="option.kind === 'input' ? t('batchInput') : t('parameters')" :icon="option.kind === 'input' ? 'LinkOutlined' : 'SlidersOutlined'" /></template>
        </a-select>
      </a-form-item>
      <a-form-item v-if="field" :label="t('batchFillValueLabel')" class="batch-fill__item batch-fill__value">
        <MetricBatchSourceCell v-if="field.kind === 'input'" :context="sourceContext" :input="field.input" :template="group.template" :mapping="mapping" :label="sourceLabel" :picker="picker" :disabled="disabled" @select="mapping = $event.mapping; sourceLabel = $event.label; own = canUseOwnInput($event.mapping,sourceContext)" />
        <MetricBatchParameterCell v-else :parameter="field.parameter" v-model="parameterValue" :disabled="disabled" />
      </a-form-item>
      <div class="batch-fill__options">
        <a-checkbox v-if="field?.kind === 'input' && mapping && canUseOwnInput(mapping,sourceContext)" v-model:checked="own" :disabled="disabled">{{ t('batchOwnSource') }}</a-checkbox>
        <a-checkbox v-model:checked="overwrite" :disabled="disabled">{{ t('batchOverwriteIndividual') }}</a-checkbox>
        <a-button v-if="field?.kind === 'parameter'" type="text" size="small" :disabled="disabled || !affected" @click="apply(true)">{{ t('parameterRestoreDefault') }}</a-button>
        <small v-if="field?.kind === 'input' && mapping" class="batch-fill__source-hint">{{ t(own ? 'batchOwnSourceHint' : 'batchFixedSourceHint') }}</small>
      </div>
      <div class="batch-fill__actions"><a-button type="primary" :disabled="disabled || !affected || field?.kind === 'input' && !mapping" @click="apply()">{{ t('batchFillApply',{count:affected}) }}</a-button></div>
    </a-form>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import MetricBatchParameterCell from './MetricBatchParameterCell.vue'
import MetricBatchSourceCell from './MetricBatchSourceCell.vue'
import { canUseOwnInput } from './batch'
import { copy } from '../service'
import { effectiveParameterValue } from '../parameterPresentation'
import { metricMessages } from '../messages'
import type { MetricBatchFillRequest, MetricBatchGroup, MetricBatchRow } from './batch'
import type { MetricContext, MetricInputMapping, MetricParameter, MetricSourcePicker, MetricTemplateInput } from '../types'
type Field = {value:string;label:string;id:string} & ({kind:'input';input:MetricTemplateInput}|{kind:'parameter';parameter:MetricParameter})
const props = defineProps<{group:MetricBatchGroup;targets:MetricBatchRow[];picker?:MetricSourcePicker;disabled?:boolean}>()
const emit = defineEmits<{apply:[value:MetricBatchFillRequest]}>()
const {t} = useI18n({useScope:'local',messages:metricMessages})
const fields = computed<Field[]>(()=>[
  ...props.group.template.inputDefinitions.map(input=>({value:JSON.stringify(['input',input.id]),label:input.name || input.id,id:input.id,kind:'input' as const,input})),
  ...props.group.template.parameterDefinitions.filter(parameter=>parameter.expands?.editable).map(parameter=>({value:JSON.stringify(['parameter',parameter.id]),label:parameter.name || parameter.id,id:parameter.id,kind:'parameter' as const,parameter})),
])
const fieldKey = ref<string>(), overwrite = ref(false), own = ref(true), mapping = ref<MetricInputMapping>(), sourceLabel = ref<string>(), parameterValue = ref<unknown>()
const field = computed(()=>fields.value.find(field=>field.value === fieldKey.value))
const sourceContext = computed(()=>props.targets[0]?.context || props.group.context)
const affected = computed(()=>props.targets.filter(row=>overwrite.value || !row.overrides?.includes(`${field.value?.kind}:${field.value?.id}`)).length)
watch(fields,values=>{if(!values.some(field=>field.value === fieldKey.value))fieldKey.value = values[0]?.value},{immediate:true})
watch([fieldKey,()=>props.targets[0]?.key],()=>{
  const selected = field.value, first = props.targets[0]
  if (!selected) return
  const value = first?.configuration.inputMappings[selected.id]
  mapping.value = value ? copy(value) : undefined; sourceLabel.value = first?.sources?.[selected.id]?.label
  parameterValue.value = selected.kind === 'parameter' ? effectiveParameterValue(selected.parameter,first?.configuration.parameters || {},props.group.template.parameters) : undefined
  own.value = !!value && canUseOwnInput(value,sourceContext.value)
},{immediate:true})
function apply(reset = false) {
  const selected = field.value
  if (!selected || props.disabled || !affected.value) return
  emit('apply',{kind:selected.kind,id:selected.id,value:selected.kind === 'input' ? mapping.value : reset ? undefined : parameterValue.value,source:sourceContext.value,own:own.value,overwrite:overwrite.value})
}
</script>
<style scoped>
.batch-fill{container-type:inline-size;padding:12px 16px;border-bottom:1px solid var(--line)}
.batch-fill__head{display:flex;align-items:baseline;flex-wrap:wrap;gap:8px;margin-bottom:12px}.batch-fill__head>strong{font-size:13px;font-weight:500;color:var(--ink-1)}.batch-fill__head>span{font-size:12px;color:var(--ink-3)}
.batch-fill__fields{display:grid;grid-template-columns:minmax(180px,280px) minmax(220px,360px) max-content;grid-template-areas:'field value action' 'options options options';justify-content:start;align-items:end;gap:12px}.batch-fill__fields>*{min-width:0}.batch-fill__field{grid-area:field}.batch-fill__value{grid-area:value}.batch-fill__actions{grid-area:action;display:flex;justify-content:flex-end}
.batch-fill__item{margin-bottom:0}
.batch-fill__options{grid-area:options;display:flex;align-items:center;flex-wrap:wrap;gap:8px 16px}.batch-fill__options>.ant-btn{margin-inline-start:auto}
.batch-fill__source-hint{flex-basis:100%;color:var(--ink-3);font-size:12px}
@container(max-width:600px){.batch-fill__fields{grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);grid-template-areas:'field value' 'options options' 'action action'}}
@container(max-width:400px){.batch-fill__fields{grid-template-columns:minmax(0,1fr);grid-template-areas:'field' 'value' 'options' 'action'}.batch-fill__actions>.ant-btn{width:100%}}
</style>
