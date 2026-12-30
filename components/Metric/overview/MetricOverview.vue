<template>
  <section class="metric-overview" :inert="discovering || undefined" :aria-busy="discovering || loading">
    <header class="metric-overview__heading">
      <div class="metric-overview__identity"><h2>{{ t('overviewHeading') }}</h2><slot name="navigation" /></div>
      <div class="metric-overview__controls">
        <a-input-search v-model:value="searchText" class="metric-overview__search" allow-clear :placeholder="t('overviewSearch')" :aria-label="t('overviewSearchLabel')" @search="patch({keyword:searchText.trim()})" />
        <a-dropdown :trigger="['click']"><a-button type="text"><AIcon type="AppstoreOutlined" />{{ typeLabels[query.ownerType] || t('overviewAllTypes') }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu :selected-keys="[query.ownerType]" style="max-height:50vh;overflow:auto" @click="patch({ownerType:String($event.key)})"><a-menu-item key=""><SelectOption :label="t('overviewAllTypes')" /></a-menu-item><a-menu-item v-for="dimension in dimensions" :key="dimension.provider.ownerType"><SelectOption :label="typeLabels[dimension.provider.ownerType]" /></a-menu-item></a-menu></template></a-dropdown>
        <a-button type="text" :aria-label="t('overviewRefresh')" :loading="loading" @click="refresh"><AIcon type="ReloadOutlined" /></a-button>
      </div>
    </header>
    <div class="metric-overview__scroll">
      <OverviewBlock v-if="query.keyword" :title="t('overviewSearchLabel')" :loading="discovering || search.loading">
        <template #loading>
          <div class="metric-overview__matches">
            <SkeletonText v-for="index in 3" :key="index" width="60%" :height="32" />
          </div>
        </template>
        <p class="metric-overview__hint">{{ t('searchHint') }}</p><MetricRequestFailure v-if="search.error" :description="search.error" />
        <div class="metric-overview__matches">
          <button v-for="object in search.data?.objects" :key="objectKey(object.ownerType,object.ownerId)" type="button" @click="emit('object',object)"><span>{{ object.label }}</span><small>{{ typeLabels[object.ownerType] }} · {{ object.ownerId }}</small></button>
          <button v-for="item in search.data?.configurations" :key="item.configuration.id" type="button" @click="openConfiguration(item)"><span>{{ item.configuration.name || item.templateName || t('configuration') }}</span><small>{{ t('configuration') }}</small></button>
          <button v-for="template in search.data?.templates" :key="template.id" type="button" @click="emit('template',template)"><span>{{ template.name }}</span><small>{{ t('template') }}</small></button>
        </div>
        <p v-if="!search.error && !search.data?.objects.length && !search.data?.templates.length && !search.data?.configurations.length" class="metric-overview__empty">{{ t('overviewSearchEmpty') }}</p>
      </OverviewBlock>
      <a-empty v-if="!discovering && (!dimensions.length || unavailable)" :description="t(unavailable?'overviewScopeUnavailable':'overviewNoObjectTypes')" />
      <template v-else>
        <div class="metric-overview__summary">
          <OverviewBlock :loading="summaryLoading" inline-loading :error="current.error" @retry="retryBlock('current')">
            <div class="metric-overview__status-summary">
              <button type="button" :disabled="summaryLoading" :aria-pressed="issueFilter==='all'" :title="t('configurationCountHint')" @click="issueFilter='all'">
                <span class="metric-overview__attention-label">{{ t('attention') }} <a-tooltip v-if="current.data && !current.data.complete" :title="t('currentUnknownHint')"><AIcon type="InfoCircleOutlined" :aria-label="t('currentUnknownHint')" /></a-tooltip></span>
                <strong class="metric-overview__attention">
                  <SkeletonText v-if="summaryLoading" :width="44" :height="24" />
                  <template v-else>{{ observableCount(current.data?.rows.find(row=>row.state==='*')?.configurations,current.data?.complete,locale) }}</template>
                </strong>
              </button>
              <div class="metric-overview__categories">
                <button v-for="state in issueStates" :key="state" :data-state="state" :title="t('targetCountHint')" type="button" :disabled="summaryLoading" :aria-pressed="issueFilter===state" @click="issueFilter=issueFilter===state?'all':state">
                  <span class="metric-overview__state">{{ t(state) }}</span>
                  <b>
                    <SkeletonText v-if="summaryLoading" :width="36" :height="24" />
                    <template v-else>{{ observableCount(current.data?.rows.find(row=>row.state===state)?.targets || (current.data?'0':undefined),current.data?.complete,locale) }}</template>
                  </b>
                </button>
              </div>
            </div>
          </OverviewBlock>
        </div>
        <p v-if="current.data && !current.data.complete" class="metric-overview__coverage">{{ t('currentPartial') }}</p>
        <div class="metric-overview__columns metric-overview__columns--details">
          <OverviewBlock :preview-size="previewSize" :title="t('issues')" :loading="discovering || issues.loading" :error="issues.error" @retry="retryBlock('issues')">
            <template #title>{{ t('issues') }} <a-tooltip :title="t('currentHint')"><AIcon type="InfoCircleOutlined" class="metric-overview__help" :aria-label="t('currentHint')" /></a-tooltip></template>
            <template #actions><a-dropdown :trigger="['click']"><a-button type="text" size="small">{{ t(issueFilter) }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu :selected-keys="[issueFilter]" @click="issueFilter=String($event.key)"><a-menu-item v-for="state in ['all',...issueStates]" :key="state"><SelectOption :label="t(state)" /></a-menu-item></a-menu></template></a-dropdown></template>
            <OverviewRows v-if="visibleIssues.length" v-slot="{ row, close }" :title="t('issues')" :rows="visibleIssues" :preview-size="previewSize">
              <button class="metric-overview__item" type="button" @click="close(); row.state==='failed'?openFailures(row):openTarget(row,issues.data?.labels)">
                <span class="metric-overview__row-label">
                  <b>{{ metricName(row,issues.data?.labels) }}</b>
                  <small>{{ targetName(row) }} · {{ typeLabels[row.objectType||''] }}</small>
                  <small v-if="row.state==='waiting' && row.reason">{{ t(row.reason) }}<template v-if="row.waitingSince"> · {{ t('issueFirstSeen',{time:time(row.waitingSince)}) }}</template></small>
                </span>
                <span class="metric-overview__tag" :data-state="row.state">{{ t(row.state) }}</span>
              </button>
            </OverviewRows>
            <div v-else-if="issues.data" class="metric-overview__issue-empty" role="status">
              <p>{{ t(issueEmptyMessage(issues.data.complete,issueFilter)) }}</p>
              <template v-if="!issues.data.complete"><small>{{ t('currentUnknownHint') }}</small><a-button type="text" size="small" @click="retryBlock('issues')">{{ t('refreshCurrent') }}</a-button></template>
            </div>
            <p v-if="visibleIssues.length && issues.data && !issues.data.complete" class="metric-overview__notice">{{ t('currentPartial') }}</p>
          </OverviewBlock>
          <OverviewBlock :preview-size="previewSize" :title="t('hotspots')" :loading="discovering || ranking.loading" :error="ranking.error" @retry="loadRanking">
            <template #title>{{ t('hotspots') }} <a-tooltip :title="t('hotspotsHint')"><AIcon type="InfoCircleOutlined" :aria-label="t('hotspotsHint')" /></a-tooltip></template>
            <template #actions><a-flex align="center" wrap="wrap" :gap="4">
              <a-dropdown v-if="rankBy==='latency'" :trigger="['click']"><a-button type="text" size="small">{{ t(query.phase) }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu :selected-keys="[query.phase]" @click="patch({phase:$event.key as RuntimePhase})"><a-menu-item v-for="phase in ['evaluation','computation']" :key="phase"><SelectOption :label="t(phase)" /></a-menu-item></a-menu></template></a-dropdown>
              <a-dropdown :trigger="['click']"><a-button type="text" size="small">{{ t(rankBy+'Rank') }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu :selected-keys="[rankBy]" @click="rankBy=$event.key as Ranking"><a-menu-item v-for="rank in ['failures','latency','executions']" :key="rank"><SelectOption :label="t(rank+'Rank')" /></a-menu-item></a-menu></template></a-dropdown>
            </a-flex></template>
            <OverviewRows v-if="rankedRows.length" v-slot="{ row, index, close }" :title="t('hotspots')" :rows="rankedRows" :preview-size="previewSize">
              <button class="metric-overview__item" type="button" @click="close(); rankBy==='failures'?openFailures(row):openTarget(row,ranking.data?.labels)"><span class="metric-overview__rank">{{ index+1 }}</span>
                <span class="metric-overview__row-label">
                  <b>{{ metricName(row,ranking.data?.labels) }}</b>
                  <small>{{ targetName(row) }} · {{ typeLabels[row.objectType||''] }}</small>
                </span>
                <strong>{{ rankBy==='latency'?latencyMs(row.meanNanos,locale)+' ms':rankBy==='executions'?frequency(row.ratePerSecond):count(row.failed) }}</strong>
              </button>
            </OverviewRows>
            <p v-else class="metric-overview__empty">{{ t(ranking.data && !ranking.data.complete?'currentUnknown':rankBy==='failures'?'noFailures':rankBy==='latency'?'noMeasuredLatency':'noSamples') }}</p>
            <p v-if="rankedRows.length && ranking.data && !ranking.data.complete" class="metric-overview__notice">{{ t('currentPartial') }}</p>
          </OverviewBlock>
          <OverviewBlock :title="t('records')" :loading="discovering || records.loading" :error="records.error" @retry="loadRecords()">
            <template #title>{{ t('records') }} <a-tooltip :title="t('recordHint')"><AIcon type="InfoCircleOutlined" class="metric-overview__help" :aria-label="t('recordHint')" /></a-tooltip></template>
            <template #actions>
              <a-dropdown :trigger="['click']">
                <a-button type="text" size="small">{{ t(retained?'retained':query.window) }}<AIcon type="DownOutlined" /></a-button>
                <template #overlay><a-menu :selected-keys="[retained?'all':query.window]" @click="selectRecordWindow(String($event.key))">
                  <a-menu-item v-for="window in windows" :key="window"><SelectOption :label="t(window)" /></a-menu-item>
                  <a-menu-item key="all"><SelectOption :label="t('retained')" :description="t('retainedHint')" /></a-menu-item>
                </a-menu></template>
              </a-dropdown>
              <a-dropdown :trigger="['click']"><a-button type="text" size="small">{{ t(recordGroup) }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu :selected-keys="[recordGroup]" @click="recordGroup=$event.key as RecordGroup"><a-menu-item v-for="group in recordGroups" :key="group"><SelectOption :label="t(group)" /></a-menu-item></a-menu></template></a-dropdown>
              <a-button v-if="records.loading" type="text" size="small" :title="t('cancel')" :aria-label="t('cancel')" @click="cancelRecords"><AIcon type="CloseOutlined" /></a-button>
            </template>
            <template #loading>
              <strong class="metric-overview__record-total"><SkeletonText :width="132" :height="26" /></strong>
              <ul class="metric-overview__volumes" aria-hidden="true">
                <li v-for="width in [90, 66, 40, 28]" :key="width">
                  <SkeletonText width="38%" :height="12" />
                  <SkeletonText class="metric-overview__bar" :width="width + '%'" :height="8" />
                  <SkeletonText :width="60" :height="12" />
                </li>
              </ul>
              <footer class="metric-overview__groups"><SkeletonText :width="84" :height="12" /></footer>
            </template>
            <p v-if="retained" class="metric-overview__hint">{{ t('retainedHint') }}</p>
            <strong v-if="records.data" class="metric-overview__record-total">{{ t('recordsTotal',{count:count(records.data?.total)}) }}</strong>
            <ul v-if="records.data?.groups.length" class="metric-overview__volumes"><li v-for="(row,index) in records.data.groups" :key="index"><span>{{ recordName(row) }}</span><div class="metric-overview__bar"><i :style="{width:recordWidth(row.records)}" /></div><b>{{ count(row.records) }}</b></li></ul>
            <p v-else-if="records.data" class="metric-overview__empty">{{ t('noRecords') }}</p><p v-if="records.data && !records.data.complete" class="metric-overview__notice">{{ t('truncated') }}</p>
            <footer v-if="records.data" class="metric-overview__groups">{{ t('groupCount', { count: records.data.groups.length }) }}</footer>
            <a-button v-else type="link" @click="loadRecords()">{{ t('retry') }}</a-button>
          </OverviewBlock>
        </div>
        <small v-if="latestRead" class="metric-overview__read">{{ t('lastRead') }} {{ time(latestRead) }}</small>
      </template>
    </div>
    <MetricFailures :selection="failureSelection" :dimensions="dimensions" :scope-key="scopeKey" @close="failureSelection=undefined" @locate="locateFailure" />
  </section>
</template>
<script setup lang="ts">
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import MetricRequestFailure from '../MetricRequestFailure.vue'
import {computed,ref,toRef,watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {RegisteredMetricDimension} from '../extensions/registry'
import type {MetricObjectSelection,MetricReference,MetricTemplateEntity,MetricWorkspaceSelection} from '../types'
import type {OverviewQuery,OverviewItem,RuntimeIssue,RuntimeRow,RecordRow,HistoryWindow,RuntimePhase,Ranking,RecordGroup,RuntimeLabel,FailureSelection,FailureRow} from './api'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import {overviewMessages} from './messages'
import {runtimeMessages} from './runtimeMessages'
import {metricMessages} from '../messages'
import {useMetricOverview} from './useMetricOverview'
import {formatCount,latencyMs,objectKey,recordLabel,observableCount,issueEmptyMessage} from './presentation'
import OverviewRows from './OverviewRows.vue'
import OverviewBlock from './OverviewBlock.vue'
import MetricFailures from './MetricFailures.vue'
const props=defineProps<{discovering?:boolean;dimensions:RegisteredMetricDimension[];scopeKey:string;query:OverviewQuery}>()
const emit=defineEmits<{(event:'configuration',value:OverviewItem):void;(event:'query',value:OverviewQuery):void;(event:'object',value:MetricWorkspaceSelection & Partial<MetricObjectSelection>):void;(event:'open',value:MetricWorkspaceSelection,reference:MetricReference):void;(event:'template',value:MetricTemplateEntity):void}>()
const {t,locale}=useI18n({useScope:'local',messages:{zh:{...metricMessages.zh,...overviewMessages.zh,...runtimeMessages.zh},en:{...metricMessages.en,...overviewMessages.en,...runtimeMessages.en},ja:{...metricMessages.ja,...overviewMessages.ja,...runtimeMessages.ja}}})
const {current,issues,ranking,records,search,rankBy,recordGroup,retained,names,refresh,loadRanking,loadRecords,cancelRecords,retryBlock,loading,unavailable}=useMetricOverview(toRef(props,'dimensions'),toRef(props,'scopeKey'),toRef(props,'query'))
const summaryLoading = computed(() => props.discovering || current.value.loading)
const previewSize = 5
const windows=['1h','24h','7d','31d'] as const,issueStates=['failed','waiting','expired'],recordGroups=['objectType','template','output','valueType']
const latestRead = computed(() => Math.max(current.value.data?.readTime || 0, ranking.value.data?.readTime || 0, records.value.data?.readTime || 0))
const issueFilter=ref('all'),searchText=ref(props.query.keyword)
const failureSelection=ref<FailureSelection>()
watch([()=>props.scopeKey,()=>props.query.ownerType],()=>{failureSelection.value=undefined})
watch(()=>props.query.keyword,value=>{searchText.value=value})
const typeLabels=computed(()=>Object.fromEntries(props.dimensions.map(item=>[item.provider.ownerType,typeof item.provider.label==='function'?item.provider.label():item.provider.label])))
const visibleIssues=computed(()=>issues.value.data?.rows.filter(row=>issueFilter.value==='all' || row.state===issueFilter.value) || [])
const rankedRows=computed(()=>ranking.value.data?.rows.filter(row=>rankBy.value==='failures'?BigInt(row.failed)>0n:rankBy.value==='latency'?row.meanNanos!=null:row.ratePerSecond!=null) || [])
function frequency(value?:number|null){return value==null?'—':new Intl.NumberFormat(locale.value,{maximumFractionDigits:2}).format(value)+' /s'}
function patch(value:Partial<OverviewQuery>){emit('query',{...props.query,...value})}
function count(value:string|null|undefined){return formatCount(value,locale.value)}
function time(value:number){return new Date(value).toLocaleString(locale.value)}
function targetName(row:RuntimeIssue|RuntimeRow){return row.objectType && row.objectId?names.value[objectKey(row.objectType,row.objectId)] || row.objectId:t('unknown')}
function metricName(row:RuntimeIssue|RuntimeRow,labels?:Record<string,RuntimeLabel>){const label=labels?.[row.ruleId||''];return label?.name || label?.texts.name?.[locale.value] || label?.texts.name?.[locale.value.split('-')[0]] || label?.templateName || t('unknown')}
function openFailures(row:RuntimeIssue|RuntimeRow){
  failureSelection.value={scope:{types:props.dimensions.map(item=>item.provider.ownerType).filter(type=>!props.query.ownerType || type===props.query.ownerType),
    phase:props.query.phase,objectType:row.objectType,objectId:row.objectId},ruleId:row.ruleId}
}
function selectRecordWindow(value:string){
  if(value==='all'){loadRecords(true);return}
  if(value===props.query.window)loadRecords(false)
  else patch({window:value as HistoryWindow})
}
function locateFailure(row:FailureRow,label?:RuntimeLabel){failureSelection.value=undefined;openTarget(row,label?{[row.ruleId]:label}:undefined)}
function openTarget(row:RuntimeIssue|RuntimeRow|FailureRow,labels?:Record<string,RuntimeLabel>){if(!row.objectType || !row.objectId)return;const owner={ownerType:row.objectType,ownerId:row.objectId},label=labels?.[row.ruleId||''];if(label?.outputId)emit('open',owner,{configId:label.configId,outputId:label.outputId});else emit('object',owner)}
function openConfiguration(item:OverviewItem){if(item.configuration.scope==='type'){emit('configuration',item);return}const owner={ownerType:item.configuration.ownerType,ownerId:item.configuration.ownerId};if(item.outputs[0])emit('open',owner,{configId:item.configuration.id,outputId:item.outputs[0].metricId});else emit('object',owner)}
function recordName(row:RecordRow){return recordLabel(row,typeLabels.value,locale.value)}
function recordWidth(value: string) {
  const max = largestGroup.value
  return max ? String(Number(BigInt(value) * 10000n / max) / 100) + '%' : '0%'
}
const largestGroup = computed(() => records.value.data?.groups.reduce((current,row)=>BigInt(row.records)>current?BigInt(row.records):current,0n) || 0n)
</script>
<style scoped lang="less">
.metric-overview {
  --metric-list-row: 68px;
  box-sizing: border-box;
  height: 100%;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-5) 0;
  container-type: inline-size;
  font-variant-numeric: tabular-nums;
}
.metric-overview__heading, .metric-overview__identity, .metric-overview__controls {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.metric-overview__heading { justify-content: space-between; }
h2 { font-size: var(--fs-20); font-weight: 600; color: var(--text-color); margin: 0; }
.metric-overview__controls { gap: var(--space-1); min-width: 0; justify-content: flex-end; }
.metric-overview__search { width: clamp(180px, 24cqw, 280px); margin-inline-end: var(--space-2); }
.metric-overview__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding-bottom: var(--space-4);
  > * { flex-shrink: 0; }
}
.metric-overview__columns--details, .metric-overview__matches {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}
.metric-overview__columns--details > .overview-block { min-height: calc(5 * var(--metric-list-row) + 110px); }
.metric-overview__summary > .overview-block { padding: var(--space-3) 0; }
.metric-overview__status-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  button {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    gap: var(--space-1);
    min-height: 74px;
    padding: 0 var(--space-5);
    background: transparent;
    border: 0;
    color: var(--text-color-secondary);
    font-size: var(--fs-14);
    cursor: pointer;
    &:disabled { cursor: default; }
    &:enabled:hover { background: var(--bg-subtle); }
    &[aria-pressed=true]:enabled::after {
      content: '';
      position: absolute;
      inset: auto var(--space-5) calc(-1 * var(--space-3));
      height: 2px;
      background: var(--primary-color);
    }
  }
  strong, b {
    display: flex;
    align-items: center;
    min-height: 38px;
    font-size: var(--fs-28);
    line-height: 1.3;
    font-weight: 600;
    color: var(--text-color);
    overflow-wrap: anywhere;
    max-width: 100%;
  }
}
.metric-overview__categories { display: contents; }
.metric-overview__categories button { border-inline-start: 1px solid var(--line); }
[data-state] { --tone: var(--text-color-secondary); --tint: var(--bg-control); }
[data-state=failed] { --tone: var(--error); --tint: var(--error-bg); }
[data-state=waiting] { --tone: var(--warning); --tint: var(--warning-bg); }
.metric-overview__state {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  &::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--tone); }
}
.metric-overview__tag {
  color: var(--tone);
  background: var(--tint);
  font-size: var(--fs-12);
  padding: 2px var(--space-2);
  border-radius: var(--r-1);
  white-space: nowrap;
}
.metric-overview__help, .metric-overview__read, .metric-overview__hint, .metric-overview__coverage {
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  margin: 0;
}
.metric-overview__notice { font-size: var(--fs-12); color: var(--warning); margin: var(--space-2) 0 0; }
.metric-overview__issue-empty, .metric-overview__empty {
  display: grid;
  place-content: center;
  gap: var(--space-2);
  text-align: center;
  color: var(--text-color-secondary);
  padding: var(--space-6) var(--space-2);
  margin: auto;
  p { margin: 0; }
}
.metric-overview__item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: calc(var(--metric-list-row, 68px) - 1px);
  padding: var(--space-2) 0;
  border: 0;
  background: transparent;
  text-align: start;
  color: var(--text-color);
  cursor: pointer;
  &:hover { background: var(--bg-subtle); }
  strong { font-weight: 500; white-space: nowrap; }
}
.metric-overview__row-label {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  b { font-size: var(--fs-14); font-weight: 500; }
  small { display: block; font-size: var(--fs-13); color: var(--text-color-secondary); margin-top: 2px; }
}
.metric-overview__rank { color: var(--text-color-secondary); min-width: 16px; }
.metric-overview__record-total, .metric-overview__volumes li { min-height: var(--metric-list-row); }
.metric-overview__record-total {
  display: flex;
  align-items: center;
  border-top: 1px solid var(--line);
  font-size: var(--fs-24);
  color: var(--text-color);
  overflow-wrap: anywhere;
}
.metric-overview__volumes {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: calc(4 * var(--metric-list-row));
  overflow: auto;
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, max-content);
    align-content: center;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--fs-14);
    overflow-wrap: anywhere;
    padding-block: var(--space-2);
  }
  b { text-align: end; font-weight: 500; }
}
.metric-overview__bar {
  grid-column: 1 / -1;
  grid-row: 2;
  height: 8px;
  background: var(--bg-control);
  border-radius: var(--r-1);
  overflow: hidden;
  i { display: block; height: 100%; background: var(--color-link); opacity: .65; border-radius: inherit; }
}
.metric-overview__groups {
  display: flex;
  align-items: center;
  min-height: 40px;
  border-top: 1px solid var(--line);
  margin-top: auto;
  font-size: var(--fs-13);
  color: var(--text-color-secondary);
}
.metric-overview__matches {
  gap: var(--space-2);
  button { border: 0; background: transparent; cursor: pointer; text-align: start; padding: var(--space-2); min-width: 0; }
  button:hover { background: var(--bg-hover); }
  span, small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  small { font-size: var(--fs-12); color: var(--text-color-secondary); margin-top: var(--space-1); }
}
.metric-overview button:focus-visible, .metric-overview__item:focus-visible { outline: 2px solid var(--color-link); outline-offset: -2px; }
@container (max-width: 1000px) {
  .metric-overview__columns--details, .metric-overview__matches { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .metric-overview__columns--details > :last-child { grid-column: 1 / -1; }
}
@container (max-width: 750px) {
  .metric-overview__status-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: var(--space-5); }
  .metric-overview__categories button:nth-child(2) { border-inline-start: 0; }
}
@container (max-width: 660px) {
  .metric-overview__columns--details, .metric-overview__matches { grid-template-columns: minmax(0, 1fr); }
  .metric-overview__controls { justify-content: flex-start; }
  .metric-overview__search { flex: 1; width: auto; min-width: 180px; }
}
</style>
