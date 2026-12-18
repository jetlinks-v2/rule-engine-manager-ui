<template>
  <MetricCardShell :title="group.templateName" :icon="metricOutputPresentation(group.output,{labels:group.stateLabels}).icon" class="aggregate-card">
    <template #actions><small v-if="variantLabel" class="aggregate-card__variant">{{ variantLabel }}</small></template>
    <div class="aggregate-card__body">
      <div class="aggregate-card__output"><MetricOutputSwitch :outputs="groups.map(item=>item.output)" :output="group.output" :output-id="group.output.metricId" @change="selectOutput" />
        <a-select v-if="availableOperations.length>1" size="small" :aria-label="t('policyMode')" :value="operation" :options="availableOperations.map(item=>({value:item,label:t(item)}))" @change="selectOperation($event as AggregateViewOperation)" /><small v-else-if="availableOperations.length">{{ t(operation) }}</small>
      </div>
      <div v-if="group.availability" class="aggregate-card__missing"><strong>—</strong><span>{{ t(group.availability==='unsupported' ? 'noAggregationPolicy' : 'noAggregateRecords') }}</span></div>
      <div v-else-if="operation==='distribution' || operation==='percentage'" class="aggregate-card__states">
        <span v-for="key in stateKeys" :key="key"><IconValueView v-if="appearance(key).icon" :value="appearance(key).icon" :size="14" indicator /><i v-else :style="{background:appearance(key).color}" />{{ label(key) }}<strong>{{ operation==='percentage' ? percent(key) : period.distribution[key] || 0 }}</strong></span>
        <span v-if="operation==='percentage' && !period.valid">—</span>
        <span v-else-if="operation==='distribution' && period.observed>period.valid"><AIcon type="QuestionCircleOutlined" />{{ t('unknown') }}<strong>{{ period.observed-period.valid }}</strong></span>
      </div>
      <MetricValueView v-else :value="{metricId:group.output.metricId,value}" :output="group.output" :unit="group.output.unit" summary hide-feedback />
      <p v-if="!group.availability" class="aggregate-card__coverage">{{ t('validBucketResults',{count:period.valid}) }}<span> / {{ t('recordedBucketResults',{count:period.observed}) }}</span><span v-if="period.observed>period.valid"> · {{ t('unconfirmedResults',{count:period.observed-period.valid}) }}</span></p>
      <div class="aggregate-card__trend"><MetricAggregateTrend v-if="visible && !group.availability" :key="group.id" v-model:view="views[group.id]" :group="group" :operation="operation" :bounds="bounds" :interval="interval" compact /><span v-else-if="group.availability">{{ t('memberValuesAvailable') }}</span></div>
    </div>
    <footer v-if="highlights.length || !hideMembers" class="aggregate-card__footer"><div class="aggregate-card__highlights"><div v-for="item in highlights" :key="item.id">{{ item.output.label || item.output.metricId }}<MetricValueView :value="{metricId:item.output.metricId,value:aggregateValue(aggregatePeriod(item),item.defaultOperation)}" :output="item.output" :unit="item.output.unit" inline hide-feedback /></div></div><a-button v-if="!hideMembers" type="link" size="small" @click="$emit('members')">{{ t('viewCurrent') }}<AIcon type="RightOutlined" /></a-button></footer>
  </MetricCardShell>
</template>
<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import {useI18n} from 'vue-i18n'
import MetricCardShell from '../MetricCardShell.vue'
import MetricValueView from '../MetricValue.vue'
import IconValueView from '@jetlinks-web-core/components/IconValue/IconValueView.vue'
import MetricAggregateTrend from './MetricAggregateTrend.vue'
import MetricOutputSwitch from '../MetricOutputSwitch.vue'
import {metricMessages} from '../messages'
import {metricOutputPresentation} from '../outputPresentation'
import {stateAppearance,recordedStateLabel} from '../stateIntervals'
import {aggregateValue,aggregateStateValue,aggregatePeriod,aggregateViewOperations,statePercentage,percentageStateKeys} from './aggregatePresentation'
import {collectionMessages} from './messages'
import type {MetricAggregateGroup,AggregateViewOperation} from './types'
const props=defineProps<{groups:MetricAggregateGroup[];bounds:[number,number];interval:number;visible:boolean;preferenceKey?:string;variantLabel?:string;hideMembers?:boolean}>()
defineEmits<{(event:'members'):void}>()
const {t,locale}=useI18n({useScope:'local',messages:{ja:{...metricMessages.ja,...collectionMessages.ja},zh:{...metricMessages.zh,...collectionMessages.zh},en:{...metricMessages.en,...collectionMessages.en}}})
const selected=ref(props.groups.find(item=>item.output.metricId===item.displaySettings?.primaryOutput)?.output.metricId || props.groups[0].output.metricId)
// Retain user zoom when an offscreen chart is disposed or another output is inspected.
const views=ref<Record<string,[number,number] | undefined>>({})
const group=computed(()=>props.groups.find(item=>item.output.metricId===selected.value) || props.groups[0])
const operations=ref<Record<string,AggregateViewOperation>>({})
const availableOperations=computed(()=>aggregateViewOperations(group.value))
const operation=computed(()=>availableOperations.value.includes(operations.value[group.value.output.metricId]) ? operations.value[group.value.output.metricId] : group.value.defaultOperation==='distribution' ? 'percentage' : group.value.defaultOperation)
// Browser preferences never modify template policies, and stale options cannot enable a disallowed reducer.
watch(()=>props.preferenceKey,key=>{
  selected.value=props.groups.find(item=>item.output.metricId===item.displaySettings?.primaryOutput)?.output.metricId || props.groups[0].output.metricId
  operations.value={}
  try {const saved=key ? JSON.parse(localStorage.getItem(key) || 'null') : null
    if(saved && typeof saved==='object') {
      if(props.groups.some(item=>item.output.metricId===saved.output))selected.value=saved.output
      for(const item of props.groups)if(aggregateViewOperations(item).includes(saved.operations?.[item.output.metricId]))operations.value[item.output.metricId]=saved.operations[item.output.metricId]
    }
  } catch { /* Preferences are optional. */ }
},{immediate:true})
function savePreference(){try {if(props.preferenceKey)localStorage.setItem(props.preferenceKey,JSON.stringify({output:selected.value,operations:operations.value}))} catch { /* Preferences are optional. */ }}
function selectOutput(id:string){if(props.groups.some(item=>item.output.metricId===id)){selected.value=id;savePreference()}}
function selectOperation(value:AggregateViewOperation){if(availableOperations.value.includes(value)){operations.value={...operations.value,[group.value.output.metricId]:value};savePreference()}}
const highlights=computed(()=>{
  const ids=group.value.displaySettings?.summaryOutputs
  return Array.isArray(ids) ? ids.flatMap(id=>props.groups.filter(item=>item.output.metricId===id && item.id!==group.value.id && !item.availability && item.defaultOperation!=='distribution')).slice(0,2) : []
})
const period=computed(()=>aggregatePeriod(group.value))
const stateKeys=computed(()=>operation.value==='percentage' && period.value.valid ? percentageStateKeys(group.value,Object.keys(period.value.distribution)) : Object.keys(period.value.distribution))
const value=computed(()=>aggregateValue(period.value,operation.value))
const percent=(key:string)=>{const value=statePercentage(period.value,key);return value===undefined ? '—' : `${Number(value.toFixed(1))}%`}
const raw=(key:string)=>aggregateStateValue(group.value,key)
const label=(key:string)=>recordedStateLabel(raw(key),group.value.stateLabels || [],String(locale.value),t)
const appearance=(key:string)=>stateAppearance(raw(key),group.value.stateLabels)
</script>
<style scoped>
.aggregate-card__body{display:flex;flex:1;flex-direction:column;gap:4px;min-width:0;padding:8px 16px 12px}
.aggregate-card__variant{font-size:10px;color:var(--ink-3);flex:none}
.aggregate-card__output{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;min-height:26px;color:var(--ink-2)}
.aggregate-card__output small{font-size:11px;color:var(--ink-3);flex:none}
.aggregate-card__output :deep(.ant-select){min-width:88px;max-width:100%}
.aggregate-card__coverage{font-size:11px;color:var(--ink-3);margin:4px 0 0;min-height:18px}
.aggregate-card__states{display:flex;align-items:center;flex-wrap:wrap;gap:8px 16px;min-height:48px}
.aggregate-card__states>span{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--ink-2)}
.aggregate-card__states strong{font-size:24px;color:var(--ink-1);font-variant-numeric:tabular-nums}
.aggregate-card__states i{width:7px;height:7px;border-radius:50%}
.aggregate-card__footer{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;border-top:1px solid var(--line);padding:8px 16px;min-height:60px}
.aggregate-card__footer>.ant-btn{margin-left:auto}
.aggregate-card__highlights{display:flex;flex:1 1 160px;gap:6px 14px;flex-wrap:wrap;font-size:11px;color:var(--ink-3)}
.aggregate-card__highlights>div{display:flex;align-items:baseline;gap:4px}
.aggregate-card__trend{height:72px;flex:none;margin-top:auto;color:var(--ink-3);font-size:11px;display:grid;align-items:center}
.aggregate-card__missing{display:flex;align-items:center;gap:12px;color:var(--ink-2);font-size:12px;min-height:46px}
.aggregate-card__missing strong{font-size:28px;color:var(--ink-1)}
</style>
