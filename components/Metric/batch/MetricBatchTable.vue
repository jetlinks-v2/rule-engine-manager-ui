<template>
  <section class="batch-table">
    <header class="batch-table__head"><h4>{{ group.configuration.name || template.name }}</h4><span>{{ t('batchObjectCount',{count:rows.length}) }}</span>
      <a-select v-model:value="filter" :options="filters" :aria-label="t('batchFilterRows')" size="small" />
      <a-button type="text" size="small" :disabled="locked" :aria-label="t('remove')" @click="emit('remove')"><AIcon type="DeleteOutlined" /></a-button>
    </header>
    <MetricBatchFill v-if="canFillTogether && targets.length" :group="{...group,template}" :targets="targets" :picker="picker" :disabled="busy || checking" @apply="emit('fill',targets,$event)" />
    <div v-else-if="canFillTogether && rows.some(editable)" class="batch-table__selection-hint"><span>{{ t('batchSelectRowsHint') }}</span><a-button type="link" size="small" @click="selected = undefined">{{ t('batchSelectAll') }}</a-button></div>
    <a-table :columns="columns" :data-source="visible" row-key="key" :pagination="false" :row-selection="rowSelection" :loading="checking" :scroll="{x:tableWidth}" :sticky="{getContainer:tableContainer}" size="middle">
      <template #bodyCell="{column,record}">
        <template v-if="column.key === 'object'"><b>{{ record.context.label }}</b><small v-if="record.overrides?.length">{{ t('batchIndividual') }}</small></template>
        <template v-else-if="column.input">
          <MetricBatchSourceCell :context="record.context" :template="record.template" :input="column.input" :mapping="record.configuration.inputMappings[column.input.id]" :label="record.sources?.[column.input.id]?.label" :error="record.configuration.inputMappings[column.input.id] ? issues(record)[column.input.id] : undefined" :loading="record.sourcesLoading" :picker="picker" :disabled="!editable(record)" @select="emit('input',record,column.input.id,$event.mapping)" />
        </template>
        <template v-else-if="column.parameter">
          <div class="batch-table__parameter">
            <div class="batch-table__value"><MetricBatchParameterCell :parameter="column.parameter" :model-value="effectiveParameterValue(column.parameter,record.configuration.parameters,record.template.parameters)" :disabled="!editable(record)" @update:model-value="emit('parameter',record,column.parameter.id,$event)" /></div>
            <a-tooltip v-if="record.overrides?.includes(`parameter:${column.parameter.id}`) && editable(record)" :title="t('parameterRestoreDefault')"><a-button type="text" size="small" :aria-label="`${column.parameter.name || column.parameter.id} · ${t('parameterRestoreDefault')}`" @click="emit('parameter',record,column.parameter.id,undefined)"><AIcon type="UndoOutlined" /></a-button></a-tooltip>
          </div>
        </template>
        <template v-else-if="column.key === 'status'"><a-tag :color="record.excluded || record.status === 'existing' ? undefined : record.status === 'saved' ? 'success' : record.status === 'failed' ? 'error' : 'blue'">{{ status(record) }}</a-tag><small v-if="record.error" class="batch-table__error" role="status">{{ record.error }}</small></template>
        <template v-else-if="column.key === 'actions'">
          <a-dropdown :trigger="['click']" :disabled="busy || checking"><a-button type="text" :aria-label="`${record.context.label} · ${t('batchActions')}`"><AIcon type="MoreOutlined" /></a-button>
            <template #overlay><a-menu>
              <a-menu-item v-if="editable(record)" @click="emit('advanced',record)">{{ t('batchAdvanced') }}</a-menu-item>
              <a-menu-item v-if="record.status === 'existing' && !record.inherited" @click="record.allowCreate = true; record.status = 'ready'">{{ t('batchCreateAnother') }}</a-menu-item>
              <a-menu-item v-if="['ready','failed','activationFailed'].includes(record.status)" @click="record.excluded = !record.excluded">{{ t(record.excluded ? 'batchInclude' : 'batchSkip') }}</a-menu-item>
              <a-menu-item v-if="['failed','unknown'].includes(record.status) && record.activate != null" @click="emit('reconcile',record)">{{ t('batchReconcile') }}</a-menu-item>
              <a-menu-item v-if="record.status === 'unknown'" @click="record.status = 'ready'">{{ t('batchRetryOriginal') }}</a-menu-item>
              <a-menu-item v-if="record.individual && !started" @click="emit('reset',record)"><SelectOption icon="UndoOutlined" :label="t('batchResetUniform')" :description="t('batchResetRowHint')" /></a-menu-item>
            </a-menu></template>
          </a-dropdown>
        </template>
      </template>
    </a-table>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import { useI18n } from 'vue-i18n'
import MetricBatchFill from './MetricBatchFill.vue'
import MetricBatchParameterCell from './MetricBatchParameterCell.vue'
import MetricBatchSourceCell from './MetricBatchSourceCell.vue'
import { localizedTemplate } from '../template/text'
import { metricMessages } from '../messages'
import { effectiveParameterValue } from '../parameterPresentation'
import type { MetricBatchFillRequest, MetricBatchGroup, MetricBatchRow } from './batch'
import type { MetricInputMapping, MetricSourcePicker } from '../types'
const props = defineProps<{group:MetricBatchGroup;rows:MetricBatchRow[];picker?:MetricSourcePicker;editable:(row:MetricBatchRow)=>boolean;issues:(row:MetricBatchRow)=>Record<string,string>;busy:boolean;checking:boolean;started:boolean;scrollContainer?:HTMLElement}>()
const emit = defineEmits<{remove:[];input:[row:MetricBatchRow,id:string,value:MetricInputMapping];parameter:[row:MetricBatchRow,id:string,value:unknown];fill:[rows:MetricBatchRow[],value:MetricBatchFillRequest];advanced:[row:MetricBatchRow];reset:[row:MetricBatchRow];reconcile:[row:MetricBatchRow]}>()
const {t,locale} = useI18n({useScope:'local',messages:metricMessages})
const selected = ref<string[]>(), filter = ref('all')
const canFillTogether = computed(()=>props.rows.length > 1 && (props.group.template.inputDefinitions.length > 0 || props.group.template.parameterDefinitions.some(parameter=>parameter.expands?.editable)))
const template = computed(()=>localizedTemplate(props.group.template,String(locale.value)))
const locked = computed(()=>props.busy || props.checking || props.started)
const filters = computed(()=>[{value:'all',label:t('batchAllRows')},{value:'changed',label:t('batchChangedRows')},{value:'issues',label:t('batchIssueRows')}])
const visible = computed(()=>props.rows.filter(row=>filter.value === 'changed' ? !!row.overrides?.length : filter.value === 'issues' ? Object.keys(props.issues(row)).length || ['failed','unknown','activationFailed'].includes(row.status) : true))
const targets = computed(()=>props.rows.filter(row=>props.editable(row) && (!selected.value || selected.value.includes(row.key))))
const rowSelection = computed(()=>canFillTogether.value ? {selectedRowKeys:targets.value.map(row=>row.key),onChange:(keys:(string|number)[])=>{selected.value = keys.map(String)},getCheckboxProps:(row:MetricBatchRow)=>({disabled:!props.editable(row)})} : undefined)
const columns = computed(()=>[
  {key:'object',title:t('batchObject'),fixed:'left' as const,width:180},
  ...template.value.inputDefinitions.map(input=>({key:JSON.stringify(['input',input.id]),title:t('batchInputColumn',{name:input.name || input.id}),width:280,input})),
  ...template.value.parameterDefinitions.filter(parameter=>parameter.expands?.editable).map(parameter=>({key:JSON.stringify(['parameter',parameter.id]),title:`${parameter.name || parameter.id}${parameter.valueType?.unit ? ` (${parameter.valueType.unit})` : ''}`,width:['object','array','date'].includes(parameter.valueType?.type || '') ? 220 : 160,parameter})),
  {key:'status',title:t('batchState'),fixed:'right' as const,width:160},{key:'actions',title:t('batchActions'),fixed:'right' as const,width:64},
])
const tableWidth = computed(()=>columns.value.reduce((width,column)=>width + column.width,canFillTogether.value ? 48 : 0))
function tableContainer() {return props.scrollContainer || document.body}
function status(row:MetricBatchRow) {
  if (row.excluded) return t('batchStatus_skipped')
  if (row.status === 'saved') return t(row.configuration.state === 'enabled' ? 'batchStatus_enabled' : row.configuration.state === 'disabled' ? 'batchStatus_savedDisabled' : 'batchStatus_saved')
  const count = Object.keys(props.issues(row)).length
  return row.status === 'ready' && count ? t('batchIncompleteInputs',{count}) : t(`batchStatus_${row.status}`)
}
</script>
<style scoped>
.batch-table{min-width:0;border-bottom:1px solid var(--line)}.batch-table__head{display:flex;align-items:center;gap:8px;padding:12px 16px;flex-wrap:wrap}.batch-table__head h4{margin:0;font-size:14px;font-weight:600;color:var(--ink-1)}.batch-table__head>span{font-size:12px;color:var(--ink-3);flex:1}.batch-table__head>.ant-select{min-width:120px}.batch-table small{display:block;margin-top:4px;font-size:12px;color:var(--ink-3);overflow-wrap:anywhere}.batch-table b{font-weight:500}.batch-table small.batch-table__error{color:var(--error-color,#ff4d4f)}
.batch-table__parameter{display:flex;align-items:center;gap:4px;min-width:0}.batch-table__value{flex:1;min-width:0}.batch-table__parameter>.ant-btn{flex:none}
.batch-table__selection-hint{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 16px;border-bottom:1px solid var(--line);color:var(--ink-3);font-size:12px}
</style>
