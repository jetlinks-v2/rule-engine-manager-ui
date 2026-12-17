<template>
  <a-drawer :open="!!selection" :title="t('failureDetails')" :width="760" @close="emit('close')">
    <div v-if="selection" class="metric-failures">
      <p class="metric-failures__hint">{{ t('failureBatchHint') }}</p>
      <MetricRequestFailure v-if="error" :message="t('failureReadFailed')" :description="error"><template #action><a-button type="text" size="small" @click="load(!!data)">{{ t('retry') }}</a-button></template></MetricRequestFailure>
      <a-skeleton v-if="loading && !data" active :paragraph="{rows:6}" />
      <a-empty v-else-if="data && !data.rows.length" :description="t(data.complete?'noFailureReferences':'failureUnknown')" />
      <a-collapse v-if="data?.rows.length" ghost expand-icon-position="end">
        <a-collapse-panel v-for="row in data.rows" :key="row.id">
          <template #header>
            <div class="metric-failures__heading"><b>{{ name(row) }}</b><span>{{ t('failureLastAt') }}</span></div>
            <div class="metric-failures__target">{{ names[objectKey(row.objectType,row.objectId)] || row.objectId }} · {{ typeLabels[row.objectType] || row.objectType }}</div>
            <div class="metric-failures__summary"><time>{{ t(row.lastFailureAt?'failureLastAt':'failureBatchTime') }} {{ time(row.lastFailureAt ?? row.time) }}</time><span>{{ t('stage_'+(row.stage || 'unknown')) }} · {{ t('kind_'+(row.kind || 'unknown')) }}</span></div>
          </template>
          <p>{{ t('failureEvidenceHint') }}</p>
          <dl>
            <template v-if="row.lastFailureAt"><dt>{{ t('failureLastAt') }}</dt><dd>{{ time(row.lastFailureAt) }}</dd></template>
            <template v-if="row.metricId"><dt>{{ t('failureStep') }}</dt><dd>{{ row.metricId }}</dd></template>
            <dt>{{ t('configuration') }}</dt><dd>{{ row.ruleId }}</dd>
            <template v-if="row.dataVersion"><dt>{{ t('failureVersion') }}</dt><dd>{{ row.dataVersion }}</dd></template>
            <template v-if="row.resultId || row.executionId"><dt>{{ t('failureReference') }}</dt><dd>{{ row.resultId || row.executionId }}</dd></template>
            <dt>{{ t('failureBatch') }}</dt><dd>{{ row.id }}</dd>
          </dl>
          <a-button type="link" size="small" @click="emit('locate',row,data?.labels[row.ruleId])">{{ t('failureLocateCurrent') }}<AIcon type="ArrowRightOutlined" /></a-button>
        </a-collapse-panel>
      </a-collapse>
      <p v-if="data && !data.complete" class="metric-failures__hint">{{ t('partial') }}</p>
      <a-button v-if="data?.nextCursor" type="text" :loading="loading" @click="load(true)">{{ t('failureMore') }}</a-button>
    </div>
  </a-drawer>
</template>
<script setup lang="ts">
import MetricRequestFailure from '../MetricRequestFailure.vue'
import {computed,toRef} from 'vue'
import {useI18n} from 'vue-i18n'
import type {RegisteredMetricDimension} from '../extensions/registry'
import type {FailureSelection,FailureRow,RuntimeLabel} from './api'
import {runtimeMessages} from './runtimeMessages'
import {useMetricFailures} from './useMetricFailures'
import {objectKey} from './presentation'
const props=defineProps<{selection?:FailureSelection;dimensions:RegisteredMetricDimension[];scopeKey:string}>()
const emit=defineEmits<{(event:'close'):void;(event:'locate',row:FailureRow,label?:RuntimeLabel):void}>()
const {t,locale}=useI18n({useScope:'local',messages:runtimeMessages})
const {data,loading,error,names,load}=useMetricFailures(toRef(props,'selection'),toRef(props,'dimensions'),toRef(props,'scopeKey'))
const typeLabels=computed(()=>Object.fromEntries(props.dimensions.map(item=>[item.provider.ownerType,typeof item.provider.label==='function'?item.provider.label():item.provider.label])))
function time(value:number){return new Date(value).toLocaleString(locale.value)}
function name(row:FailureRow){const label=data.value?.labels[row.ruleId];return label?.name || label?.texts.name?.[locale.value] || label?.texts.name?.[locale.value.split('-')[0]] || label?.templateName || t('unknown')}
</script>
<style scoped>
.metric-failures{display:flex;flex-direction:column;gap:12px;min-width:0}.metric-failures p{margin:0;font-size:12px;line-height:1.6}.metric-failures__range,.metric-failures__hint,.metric-failures__target{color:var(--ink-3);font-size:12px}.metric-failures__heading{display:flex;align-items:baseline;gap:12px;justify-content:space-between}.metric-failures__heading b{font-weight:500;overflow-wrap:anywhere}.metric-failures__heading>span{white-space:nowrap;color:var(--danger);font-size:12px;font-variant-numeric:tabular-nums}.metric-failures__target{margin:3px 0;overflow-wrap:anywhere}.metric-failures__summary{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;color:var(--ink-2)}.metric-failures dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 16px;margin:12px 0;font-size:12px}.metric-failures dt{color:var(--ink-3)}.metric-failures dd{margin:0;overflow-wrap:anywhere}.metric-failures :deep(.ant-collapse-item){border-bottom:1px solid var(--line)}
</style>
