<template>
  <section class="metric-overview">
    <header class="metric-overview__heading">
      <div class="metric-overview__identity"><slot name="navigation" /><h2>{{ t('overviewHeading') }}</h2></div>
      <div class="metric-overview__controls">
        <a-input-search v-model:value="searchText" class="metric-overview__search" allow-clear :placeholder="t('overviewSearch')" :aria-label="t('overviewSearchLabel')" @search="patch({keyword:searchText.trim()})" />
        <a-dropdown :trigger="['click']"><a-button type="text"><AIcon type="AppstoreOutlined" />{{ typeLabels[query.ownerType] || t('overviewAllTypes') }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu :selected-keys="[query.ownerType]" style="max-height:50vh;overflow:auto" @click="patch({ownerType:String($event.key)})"><a-menu-item key=""><SelectOption :label="t('overviewAllTypes')" /></a-menu-item><a-menu-item v-for="dimension in dimensions" :key="dimension.provider.ownerType"><SelectOption :label="typeLabels[dimension.provider.ownerType]" /></a-menu-item></a-menu></template></a-dropdown>
        <a-dropdown :trigger="['click']"><a-button type="text"><AIcon type="ClockCircleOutlined" />{{ t(query.window) }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu :selected-keys="[query.window]" @click="patch({window:$event.key as RuntimeWindow})"><a-menu-item v-for="window in windows" :key="window"><SelectOption :label="t(window)" /></a-menu-item></a-menu></template></a-dropdown>
        <a-button type="text" :aria-label="t('overviewRefresh')" :loading="loading" @click="refresh"><AIcon type="ReloadOutlined" /></a-button>
      </div>
    </header>
    <div class="metric-overview__scroll">
      <OverviewBlock v-if="query.keyword" :title="t('overviewSearchLabel')" :loading="search.loading">
        <p class="metric-overview__hint">{{ t('searchHint') }}</p><a-alert v-if="search.error" type="warning" :message="search.error" />
        <div class="metric-overview__matches">
          <button v-for="object in search.data?.objects" :key="objectKey(object.ownerType,object.ownerId)" type="button" @click="emit('object',object)"><span>{{ object.label }}</span><small>{{ typeLabels[object.ownerType] }} · {{ object.ownerId }}</small></button>
          <button v-for="item in search.data?.configurations" :key="item.configuration.id" type="button" @click="openConfiguration(item)"><span>{{ item.configuration.name || item.templateName || t('configuration') }}</span><small>{{ t('configuration') }}</small></button>
          <button v-for="template in search.data?.templates" :key="template.id" type="button" @click="emit('template',template)"><span>{{ template.name }}</span><small>{{ t('template') }}</small></button>
        </div>
        <p v-if="!search.error && !search.data?.objects.length && !search.data?.templates.length && !search.data?.configurations.length" class="metric-overview__empty">{{ t('overviewSearchEmpty') }}</p>
      </OverviewBlock>
      <a-empty v-if="!dimensions.length || unavailable" :description="t(unavailable?'overviewScopeUnavailable':'overviewNoObjectTypes')" />
      <template v-else>
        <div class="metric-overview__summary">
          <OverviewBlock class="metric-overview__totals" :loading="summary.loading" :error="summary.error" @retry="retryBlock('summary')">
            <template #title>{{ t('globalRuntime') }} <a-tooltip :title="t('globalRuntimeHint')"><AIcon type="InfoCircleOutlined" :aria-label="t('globalRuntimeHint')" /></a-tooltip></template>
            <div class="metric-overview__stats">
              <div><span>{{ t('executions') }}</span><strong>{{ count(attempts) }}</strong><small>{{ t('cancelled',{count:count(summaryRow?.cancelled)}) }}</small></div>
              <div><span>{{ t('failureRate') }}</span><strong :class="{'has-failures':summaryRow && BigInt(summaryRow.failed)>0n}">{{ summaryRow ? percentage(summaryRow.failed,attempts || '0') || '—' : '—' }}</strong><button class="metric-overview__failure-link" type="button" :disabled="!summary.data" @click="openFailures()">{{ t('failures') }} {{ count(summaryRow?.failed) }}<AIcon type="RightOutlined" /></button></div>
              <div><span>{{ t(query.phase) }} · {{ t('p95') }}</span><strong>{{ latencyMs(summaryRow?.p95Nanos,locale) }}<em v-if="summaryRow?.p95Nanos!=null"> ms</em></strong><small>{{ t('measured',{measured:count(summaryRow?.measured),total:count(attempts)}) }}</small></div>
            </div>
          </OverviewBlock>
          <OverviewBlock :loading="current.loading" :error="current.error" @retry="retryBlock('current')">
            <span class="metric-overview__attention-label">{{ t('attention') }} <a-tooltip v-if="current.data && !current.data.complete" :title="t('currentUnknownHint')"><AIcon type="InfoCircleOutlined" :aria-label="t('currentUnknownHint')" /></a-tooltip></span>
            <strong class="metric-overview__attention">{{ observableCount(current.data?.rows.find(row=>row.state==='*')?.configurations,current.data?.complete,locale) }}</strong>
            <div class="metric-overview__categories"><button v-for="state in issueStates" :key="state" type="button" :aria-pressed="issueFilter===state" @click="issueFilter=issueFilter===state?'all':state">{{ t(state) }} <b>{{ observableCount(current.data?.rows.find(row=>row.state===state)?.targets || (current.data?'0':undefined),current.data?.complete,locale) }}</b></button></div>
          </OverviewBlock>
        </div>
        <div v-if="summary.data || current.data" class="metric-overview__coverage"><span v-if="summary.data && !summary.data.complete || current.data && !current.data.complete"><AIcon type="InfoCircleOutlined" />{{ summary.data?.collectionStartedAt && summary.data.collectionStartedAt>summary.data.from?t('collectionStarted',{time:time(summary.data.collectionStartedAt)}):t('partial') }}</span><span v-if="summary.data?.observedThrough">{{ t('observed',{time:time(summary.data.observedThrough)}) }}</span></div>
        <div class="metric-overview__columns metric-overview__trends">
          <OverviewBlock :title="t('executionTrend')" :loading="trend.loading" :error="trend.error" @retry="retryBlock('trend')"><RuntimeTrend v-if="trend.data?.rows.length" :data="trend.data" /><p v-else class="metric-overview__empty metric-overview__chart-empty">{{ t('noSamples') }}</p></OverviewBlock>
          <OverviewBlock :title="t('latencyTrend')+' · P95'" :loading="trend.loading" :error="trend.error" @retry="retryBlock('trend')"><template #actions><div class="metric-overview__phase"><a-segmented size="small" :value="query.phase" :options="[{label:t('evaluation'),value:'evaluation'},{label:t('computation'),value:'computation'}]" @update:value="patch({phase:$event as RuntimePhase})" /><a-tooltip :title="t('phaseHint')+' '+(trend.data?t('quantileHint',{error:(trend.data.quantileUpperError*100).toFixed(2)+'%'}):'')"><AIcon type="InfoCircleOutlined" :aria-label="t('phaseHint')" /></a-tooltip></div></template><RuntimeTrend v-if="trend.data?.rows.some(row=>row.p95Nanos!=null)" :data="trend.data" latency /><p v-else class="metric-overview__empty metric-overview__chart-empty">{{ t('noMeasuredLatency') }}</p></OverviewBlock>
        </div>
        <div class="metric-overview__columns metric-overview__columns--details">
          <OverviewBlock :title="t('issues')" :loading="issues.loading" :error="issues.error" @retry="retryBlock('issues')">
            <template #title>{{ t('issues') }} <a-tooltip :title="t('currentHint')"><AIcon type="InfoCircleOutlined" class="metric-overview__help" :aria-label="t('currentHint')" /></a-tooltip></template>
            <template #actions><a-dropdown :trigger="['click']"><a-button type="text" size="small">{{ t(issueFilter) }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu :selected-keys="[issueFilter]" @click="issueFilter=String($event.key)"><a-menu-item v-for="state in ['all',...issueStates]" :key="state"><SelectOption :label="t(state)" /></a-menu-item></a-menu></template></a-dropdown></template>
            <ul v-if="visibleIssues.length" class="metric-overview__rows"><li v-for="(row,index) in visibleIssues" :key="index"><button type="button" @click="row.state==='failed'?openFailures(row,true):openTarget(row,issues.data?.labels)"><span class="metric-overview__row-label"><b>{{ metricName(row,issues.data?.labels) }}</b><small>{{ targetName(row) }} · {{ typeLabels[row.objectType||''] }}</small><small v-if="row.state==='waiting' && row.reason">{{ t(row.reason) }}<template v-if="row.waitingSince"> · {{ t('issueFirstSeen',{time:time(row.waitingSince)}) }}</template></small></span><a-badge :status="row.state==='failed'?'error':'warning'" :text="t(row.state)" /></button></li></ul>
            <div v-else-if="issues.data" class="metric-overview__issue-empty" role="status">
              <p>{{ t(issueEmptyMessage(issues.data.complete,issueFilter)) }}</p>
              <template v-if="!issues.data.complete"><small>{{ t('currentUnknownHint') }}</small><a-button type="text" size="small" @click="retryBlock('issues')">{{ t('refreshCurrent') }}</a-button></template>
            </div>
            <p v-if="visibleIssues.length && issues.data && !issues.data.complete" class="metric-overview__notice">{{ t('currentPartial') }}</p>
          </OverviewBlock>
          <OverviewBlock :title="t('hotspots')" :loading="ranking.loading" :error="ranking.error" @retry="loadRanking">
            <template #title>{{ t('hotspots') }} <a-tooltip :title="t('hotspotsHint')"><AIcon type="InfoCircleOutlined" :aria-label="t('hotspotsHint')" /></a-tooltip></template>
            <template #actions><a-dropdown :trigger="['click']"><a-button type="text" size="small">{{ t(rankBy+'Rank') }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu :selected-keys="[rankBy]" @click="rankBy=$event.key as Ranking"><a-menu-item v-for="rank in ['failures','latency','executions']" :key="rank"><SelectOption :label="t(rank+'Rank')" /></a-menu-item></a-menu></template></a-dropdown></template>
            <ul v-if="rankedRows.length" class="metric-overview__rows"><li v-for="(row,index) in rankedRows" :key="index"><button type="button" @click="rankBy==='failures'?openFailures(row):openTarget(row,ranking.data?.labels)"><span class="metric-overview__rank">{{ index+1 }}</span><span class="metric-overview__row-label"><b>{{ metricName(row,ranking.data?.labels) }}</b><small>{{ targetName(row) }} · {{ typeLabels[row.objectType||''] }}</small></span><strong>{{ rankBy==='latency'?latencyMs(row.meanNanos,locale)+' ms':rankBy==='executions'?frequency(row.ratePerSecond):count(row.failed) }}</strong></button></li></ul>
            <p v-else class="metric-overview__empty">{{ t(rankBy==='failures'?'noFailures':rankBy==='latency'?'noMeasuredLatency':'noSamples') }}</p>
          </OverviewBlock>
        <OverviewBlock :title="t('records')" :loading="records.loading" :error="records.error" @retry="loadRecords()">
          <template #title>{{ t('records') }} <a-tooltip :title="t('recordHint')"><AIcon type="InfoCircleOutlined" class="metric-overview__help" :aria-label="t('recordHint')" /></a-tooltip></template>
          <template #actions>
            <a-dropdown :trigger="['click']">
              <a-button type="text" size="small">{{ t(retained?'retained':query.window) }}<AIcon type="DownOutlined" /></a-button>
              <template #overlay><a-menu :selected-keys="[retained?'all':'window']" @click="loadRecords($event.key==='all')">
                <a-menu-item key="window"><SelectOption :label="t(query.window)" :description="t('recent')" /></a-menu-item>
                <a-menu-item key="all"><SelectOption :label="t('retained')" :description="t('retainedHint')" /></a-menu-item>
              </a-menu></template>
            </a-dropdown>
            <a-dropdown :trigger="['click']"><a-button type="text" size="small">{{ t(recordGroup) }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu :selected-keys="[recordGroup]" @click="recordGroup=$event.key as RecordGroup"><a-menu-item v-for="group in recordGroups" :key="group"><SelectOption :label="t(group)" /></a-menu-item></a-menu></template></a-dropdown>
            <a-button v-if="records.loading" type="text" size="small" @click="cancelRecords">{{ t('cancel') }}</a-button>
          </template>
          <p v-if="retained" class="metric-overview__hint">{{ t('retainedHint') }}</p>
          <strong class="metric-overview__record-total">{{ t('recordsTotal',{count:count(records.data?.total)}) }}</strong>
          <ul v-if="records.data?.groups.length" class="metric-overview__volumes"><li v-for="(row,index) in records.data.groups" :key="index"><span>{{ recordName(row) }}</span><div class="metric-overview__bar"><i :style="{width:recordWidth(row.records)}" /></div><b>{{ count(row.records) }}</b></li></ul>
          <p v-else-if="records.data" class="metric-overview__empty">{{ t('noRecords') }}</p><p v-if="records.data && !records.data.complete" class="metric-overview__notice">{{ t('truncated') }}</p>
        </OverviewBlock>
        </div>
      </template>
    </div>
    <MetricFailures :selection="failureSelection" :dimensions="dimensions" :scope-key="scopeKey" @close="failureSelection=undefined" @locate="locateFailure" />
  </section>
</template>
<script setup lang="ts">
import {computed,ref,toRef,watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {RegisteredMetricDimension} from '../extensions/registry'
import type {MetricObjectSelection,MetricReference,MetricTemplateEntity,MetricWorkspaceSelection} from '../types'
import type {OverviewQuery,OverviewItem,RuntimeIssue,RuntimeRow,RecordRow,RuntimeWindow,RuntimePhase,Ranking,RecordGroup,RuntimeLabel,FailureSelection,FailureRow} from './api'
import {RUNTIME_RESOLUTION,RUNTIME_WINDOWS} from './api'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import {overviewMessages} from './messages'
import {runtimeMessages} from './runtimeMessages'
import {metricMessages} from '../messages'
import {useMetricOverview} from './useMetricOverview'
import {addCounts,percentage,formatCount,latencyMs,objectKey,recordLabel,observableCount,issueEmptyMessage} from './presentation'
import OverviewBlock from './OverviewBlock.vue'
import RuntimeTrend from './RuntimeTrend.vue'
import MetricFailures from './MetricFailures.vue'
const props=defineProps<{dimensions:RegisteredMetricDimension[];scopeKey:string;query:OverviewQuery}>()
const emit=defineEmits<{(event:'query',value:OverviewQuery):void;(event:'object',value:MetricWorkspaceSelection & Partial<MetricObjectSelection>):void;(event:'open',value:MetricWorkspaceSelection,reference:MetricReference):void;(event:'template',value:MetricTemplateEntity):void}>()
const {t,locale}=useI18n({useScope:'local',messages:{zh:{...metricMessages.zh,...overviewMessages.zh,...runtimeMessages.zh},en:{...metricMessages.en,...overviewMessages.en,...runtimeMessages.en},ja:{...metricMessages.ja,...overviewMessages.ja,...runtimeMessages.ja}}})
const {summary,trend,current,issues,ranking,records,search,rankBy,recordGroup,retained,names,refresh,loadRanking,loadRecords,cancelRecords,retryBlock,loading,unavailable}=useMetricOverview(toRef(props,'dimensions'),toRef(props,'scopeKey'),toRef(props,'query'))
const windows=['1h','24h','7d','31d'] as const,issueStates=['failed','waiting','expired'],recordGroups=['objectType','template','output','valueType']
const issueFilter=ref('all'),searchText=ref(props.query.keyword)
const failureSelection=ref<FailureSelection>()
watch([()=>props.scopeKey,()=>props.query.window,()=>props.query.phase,()=>props.query.ownerType],()=>{failureSelection.value=undefined})
watch(()=>props.query.keyword,value=>{searchText.value=value})
const summaryRow=computed(()=>summary.value.data?.rows[0])
const attempts=computed(()=>summaryRow.value?addCounts(summaryRow.value.success,summaryRow.value.failed):undefined)
const typeLabels=computed(()=>Object.fromEntries(props.dimensions.map(item=>[item.provider.ownerType,typeof item.provider.label==='function'?item.provider.label():item.provider.label])))
const visibleIssues=computed(()=>issues.value.data?.rows.filter(row=>issueFilter.value==='all' || row.state===issueFilter.value) || [])
const rankedRows=computed(()=>ranking.value.data?.rows.filter(row=>rankBy.value==='failures'?BigInt(row.failed)>0n:rankBy.value==='latency'?row.meanNanos!=null:row.ratePerSecond!=null) || [])
function frequency(value?:number|null){return value==null?'—':new Intl.NumberFormat(locale.value,{maximumFractionDigits:2}).format(value)+' /s'}
function patch(value:Partial<OverviewQuery>){emit('query',{...props.query,...value})}
function count(value:string|undefined){return formatCount(value,locale.value)}
function time(value:number){return new Date(value).toLocaleString(locale.value)}
function targetName(row:RuntimeIssue|RuntimeRow){return row.objectType && row.objectId?names.value[objectKey(row.objectType,row.objectId)] || row.objectId:t('unknown')}
function metricName(row:RuntimeIssue|RuntimeRow,labels?:Record<string,RuntimeLabel>){const label=labels?.[row.ruleId||''];return label?.name || label?.texts.name?.[locale.value] || label?.texts.name?.[locale.value.split('-')[0]] || label?.templateName || t('unknown')}
function openFailures(row?:RuntimeIssue|RuntimeRow,current=false){
  const range=current?undefined:row?ranking.value.data:summary.value.data
  const to=range?.to ?? Math.floor(Date.now()/RUNTIME_RESOLUTION)*RUNTIME_RESOLUTION
  failureSelection.value={scope:{types:props.dimensions.map(item=>item.provider.ownerType).filter(type=>!props.query.ownerType || type===props.query.ownerType),from:range?.from ?? to-RUNTIME_WINDOWS['31d'],to,phase:props.query.phase,objectType:row?.objectType,objectId:row?.objectId},ruleId:row?.ruleId}
}
function locateFailure(row:FailureRow,label?:RuntimeLabel){failureSelection.value=undefined;openTarget(row,label?{[row.ruleId]:label}:undefined)}
function openTarget(row:RuntimeIssue|RuntimeRow,labels?:Record<string,RuntimeLabel>){if(!row.objectType || !row.objectId)return;const owner={ownerType:row.objectType,ownerId:row.objectId},label=labels?.[row.ruleId||''];if(label?.outputId)emit('open',owner,{configId:label.configId,outputId:label.outputId});else emit('object',owner)}
function openConfiguration(item:OverviewItem){const owner={ownerType:item.configuration.ownerType,ownerId:item.configuration.ownerId};if(item.outputs[0])emit('open',owner,{configId:item.configuration.id,outputId:item.outputs[0].metricId});else emit('object',owner)}
function recordName(row:RecordRow){return recordLabel(row,typeLabels.value,locale.value)}
function recordWidth(value:string){const max=records.value.data?.groups.reduce((current,row)=>BigInt(row.records)>current?BigInt(row.records):current,0n) || 0n;return max?`${BigInt(value)*10000n/max/100n}%`:'0%'}
</script>
<style scoped>
.metric-overview{height:100%;min-height:0;min-width:0;display:flex;flex-direction:column;gap:12px;padding:14px 20px 0;box-sizing:border-box;container-type:inline-size}
.metric-overview__heading,.metric-overview__identity,.metric-overview__controls{display:flex;align-items:center;gap:12px}
.metric-overview__heading{justify-content:space-between;flex-wrap:wrap}.metric-overview h2{font-size:18px;font-weight:600;color:var(--ink-1);margin:0}
.metric-overview__controls{gap:4px;flex:1;min-width:0;justify-content:flex-end;flex-wrap:wrap}.metric-overview__search{width:clamp(180px,24cqw,280px);margin-inline-end:8px}
.metric-overview__scroll{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:12px;padding-bottom:16px}
.metric-overview__scroll>*{flex-shrink:0}
.metric-overview__summary{display:grid;grid-template-columns:minmax(0,2.7fr) minmax(240px,1fr);gap:12px}.metric-overview__columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.metric-overview__columns--details{grid-template-columns:repeat(3,minmax(0,1fr))}
.metric-overview__trends{gap:0;border:1px solid var(--line);border-radius:6px;background:var(--bg);overflow:hidden}
.metric-overview__trends>.overview-block{border:0;border-radius:0;background:transparent}
.metric-overview__trends>.overview-block+.overview-block{border-inline-start:1px solid var(--line)}
.metric-overview__stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.metric-overview__stats>div{display:flex;flex-direction:column;gap:4px}.metric-overview__stats span,.metric-overview__hint,.metric-overview__stats small,.metric-overview__attention-label{font-size:12px;color:var(--ink-3)}
.metric-overview__stats strong,.metric-overview__attention{font-size:26px;line-height:1.3;font-weight:600;color:var(--ink-1);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.metric-overview__stats em{font-size:12px;font-weight:400;font-style:normal}.metric-overview__stats .has-failures{color:var(--danger)}
.metric-overview__attention{display:block;margin:2px 0}.metric-overview__hint{margin:6px 0;line-height:1.5}.metric-overview__notice{font-size:12px;color:var(--warning);margin:8px 0 0}.metric-overview__coverage{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:11px;color:var(--ink-3)}.metric-overview__coverage>span:first-child{display:flex;align-items:center;gap:5px}
.metric-overview__phase{display:flex;align-items:center;gap:6px}.metric-overview__help{font-size:12px;color:var(--ink-3)}
.metric-overview__chart-empty{height:148px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;margin:0}
.metric-overview__issue-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:24px 8px;text-align:center;color:var(--ink-2)}.metric-overview__issue-empty p{margin:0;font-size:13px}.metric-overview__issue-empty small{font-size:12px;color:var(--ink-3)}
.metric-overview__categories{display:flex;gap:8px;flex-wrap:wrap}.metric-overview__categories button{background:transparent;border:0;padding:2px 0;min-height:24px;font-size:11px;color:var(--ink-2);cursor:pointer}.metric-overview__categories button[aria-pressed=true]{color:var(--accent);text-decoration:underline}
.metric-overview__failure-link{display:flex;align-items:center;gap:4px;align-self:flex-start;border:0;padding:0;background:transparent;color:var(--accent);font-size:12px;cursor:pointer}.metric-overview__failure-link:disabled{color:var(--ink-3);cursor:default}.metric-overview__failure-link:hover:not(:disabled){text-decoration:underline}
.metric-overview__rows,.metric-overview__volumes{list-style:none;margin:0;padding:0;max-height:224px;overflow:auto;min-height:0}.metric-overview__rows li+li{border-top:1px solid var(--line)}.metric-overview__rows button{border:0;background:transparent;display:flex;align-items:center;gap:8px;width:100%;padding:8px 0;text-align:start;color:var(--ink-1);cursor:pointer}.metric-overview__rows button:hover{background:var(--bg-hover)}.metric-overview__row-label{flex:1;min-width:0}.metric-overview__rows b{font-size:13px;font-weight:500;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.metric-overview__rows small{display:block;font-size:11px;color:var(--ink-3);margin-top:2px}.metric-overview__rows strong{font-size:13px;white-space:nowrap;font-variant-numeric:tabular-nums}.metric-overview__rank{width:16px;color:var(--ink-3);font-size:11px}
.metric-overview__empty{padding:18px 0;color:var(--ink-3);font-size:13px;text-align:center}.metric-overview__record-total{display:block;font-size:20px;margin:0 0 8px;color:var(--ink-1)}.metric-overview__volumes{display:grid;grid-template-columns:minmax(60px,1fr) minmax(32px,1fr) max-content;column-gap:8px}.metric-overview__volumes li{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:center;padding:6px 0;font-size:12px}.metric-overview__volumes li>span{overflow-wrap:anywhere}.metric-overview__volumes b{font-variant-numeric:tabular-nums;text-align:end;font-weight:500}.metric-overview__bar{height:5px;background:var(--bg-sunken);border-radius:3px;overflow:hidden}.metric-overview__bar i{display:block;height:100%;background:var(--accent);opacity:.55;border-radius:3px}
.metric-overview__matches{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.metric-overview__matches button{border:0;background:transparent;cursor:pointer;text-align:start;padding:8px;min-width:0}.metric-overview__matches button:hover{background:var(--bg-hover)}.metric-overview__matches span,.metric-overview__matches small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.metric-overview__matches small{font-size:12px;color:var(--ink-3);margin-top:4px}.metric-overview button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@container(max-width:900px){.metric-overview__columns--details{grid-template-columns:repeat(2,minmax(0,1fr))}.metric-overview__columns--details>:last-child{grid-column:1/-1}.metric-overview__matches{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container(max-width:660px){.metric-overview__summary,.metric-overview__columns{grid-template-columns:minmax(0,1fr)}.metric-overview__controls{justify-content:flex-start}.metric-overview__search{flex:1;width:auto;min-width:180px}.metric-overview__columns--details>:last-child{grid-column:auto}.metric-overview__trends>.overview-block+.overview-block{border-inline-start:0;border-top:1px solid var(--line)}}
@container(max-width:480px){.metric-overview__stats{grid-template-columns:minmax(0,1fr)}.metric-overview__matches{grid-template-columns:minmax(0,1fr)}.metric-overview__volumes{grid-template-columns:minmax(0,1fr) auto}.metric-overview__bar{display:none}}
</style>
