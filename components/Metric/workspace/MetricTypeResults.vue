<template>
  <section class="metric-type-results">
    <div class="metric-type-results__tools">
      <a-input-search v-model:value="keyword" class="metric-type-results__search" allow-clear :placeholder="t('searchMetrics')" :aria-label="t('searchMetrics')" @search="search" />
      <div class="metric-type-results__filters">
        <MetricTimeRange v-model:range="view.trends.range.value" v-model:custom-range="view.trends.customRange.value" compact hide-label :presets="['hour', 'day', 'week']" />
        <div class="metric-type-results__refresh"><MetricRefreshInterval v-if="feed.items.value.length" v-model:value="view.interval.value" /><a-button type="text" size="small" :aria-label="t('refresh')" :title="t('refresh')" :loading="feed.loading.value" @click="refresh"><AIcon type="ReloadOutlined" /></a-button></div>
      </div>
    </div>
    <div ref="viewport" class="metric-type-results__data">
      <MetricRequestFailure v-if="results.query.state.value.status==='error'" :description="results.query.state.value.message"><template #action><a-button type="link" size="small" @click="results.refresh">{{ t('retry') }}</a-button></template></MetricRequestFailure>
      <MetricCardsSkeleton v-if="initialLoading" />
      <div v-else class="metric-type-results__grid">
        <MetricCardShell v-for="group in groups" :key="group.key" :title="group.primary.config?.name || group.primary.template?.name || group.primary.title || (group.primary.unavailable ? t('noAccess') : group.primary.failed ? t('readFailed') : '')" :icon="metricConfigurationIcon(group.primary.template,group.primary.config)">
          <template #actions><MetricStar :featured="metricFeatured(group.primary.config)" /><a-button v-if="group.primary.config && !group.primary.unavailable && !group.primary.failed" type="text" size="small" :title="t('configurationSource')" :aria-label="t('configurationSource')" @click="emit('configuration',group.primary)"><AIcon type="BranchesOutlined" /></a-button></template>
          <a-button v-if="!group.primary.unavailable && !group.primary.failed" type="link" class="metric-type-results__object" @click="openObject(group.primary)"><AIcon type="EnvironmentOutlined" /><span>{{ group.primary.source || allText('object') }}</span><AIcon type="RightOutlined" /></a-button>
          <button :ref="element=>view.observe(group.primary,element)" type="button" class="metric-type-results__card" :aria-busy="!group.primary.failed && !group.primary.unavailable && !group.primary.output" :disabled="group.primary.failed || group.primary.unavailable || !group.primary.output" aria-haspopup="dialog" @click="view.selected.value=group.primary.links[0].reference">
            <span v-if="group.primary.failed || group.primary.unavailable">—<small>{{ t(group.primary.unavailable ? 'noAccess' : 'readFailed') }}</small></span>
            <MetricCardContent v-else-if="group.primary.config && group.primary.template && group.primary.output" workspace :context="view.sourceContext(group.primary)" :configuration="group.primary.config" :template="group.primary.template" :output="group.primary.output" :value="group.primary.value" :related-results="group.relatedResults" :result-facts="group.primary.resultFacts" :runtime="group.primary.runtime" :history="view.trends.entries.value[group.key]" />
            <MetricReadingSkeleton v-else />
          </button>
          <template v-if="group.secondary.length && group.primary.config?.state!=='disabled'" #footer><div class="metric-type-results__secondary"><button v-for="card in group.secondary" :key="card.key" type="button" :disabled="card.failed || card.unavailable" @click="view.selected.value=card.links[0].reference"><span>{{ card.title }}</span><MetricValueView :value="card.value" :template="card.template" :output="card.output" :unit="card.output?.unit" :current-source="!card.failed && !card.unavailable && card.config ? { context: view.sourceContext(card), configuration: card.config } : undefined" :settings="group.settings" hide-quality inline /></button></div></template>
        </MetricCardShell>
      </div>
      <CloudEmpty v-if="!feed.items.value.length && !feed.loading.value && !feed.error.value && !feed.hasMore.value" class="metric-type-results__empty" :search="appliedKeyword" :search-name="t('previewMetrics')" :heading="allText('noMetricsInScope')" :description="allText('noMetricsInScopeHint')" />
      <p v-if="!feed.items.value.length && !feed.loading.value && !feed.error.value && feed.hasMore.value" class="metric-type-results__hint">{{ allText('searchingMore') }}</p>
      <MetricStreamTail v-if="feed.items.value.length || feed.error.value || (!feed.loading.value && feed.hasMore.value)" :viewport="viewport" :state="{loading:feed.loading.value,hasMore:feed.hasMore.value,error:feed.error.value ? errorText(feed.error.value) : undefined,count:feed.items.value.length,blocked:results.query.state.value.status==='loading'}" @load-more="feed.loadMore" />
    </div>
    <JlDrawerShell :open="!!view.selected.value" :title="view.selectedCard.value?.config?.name || view.selectedCard.value?.template?.name || view.selectedCard.value?.title" :sub="view.selectedCard.value?.source" :width="860" @update:open="!$event && (view.selected.value=undefined)"><MetricResult v-if="view.selected.value" :key="JSON.stringify(view.selected.value)" :reference="view.selected.value" :latest="view.selectedLatest.value" :output="view.selectedCard.value?.output" :template="view.selectedCard.value?.template" :context="view.selectedCard.value && view.sourceContext(view.selectedCard.value)" /></JlDrawerShell>
  </section>
</template>
<script setup lang="ts">
import MetricReadingSkeleton from './MetricReadingSkeleton.vue'
import MetricCardsSkeleton from './MetricCardsSkeleton.vue'
import MetricRequestFailure from '../MetricRequestFailure.vue'
import {computed,provide,ref,toRef} from 'vue'
import {useI18n} from 'vue-i18n'
import CloudEmpty from '@jetlinks-web-core/components/CloudEmpty/index.vue'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import MetricCardShell from '../MetricCardShell.vue'
import MetricCardContent from '../extensions/MetricCardContent.vue'
import MetricValueView from '../MetricValue.vue'
import MetricStar from '../MetricStar.vue'
import MetricTimeRange from '../MetricTimeRange.vue'
import MetricRefreshInterval from '../MetricRefreshInterval.vue'
import MetricStreamTail from '../MetricStreamTail.vue'
import MetricResult from '../MetricResult.vue'
import {metricMessages} from '../messages'
import {typePanelMessages} from './typePanelMessages'
import {metricFeatured} from '../featured'
import {metricConfigurationIcon,presentationSettings,primaryMetricOutput,summaryMetricOutputs} from '../extensions/presentationSettings'
import {errorText,outputId} from '../service'
import {metricCardHistoryKey,metricCardRelatedResults,useMetricResultCards,type MetricResultCard} from '../useMetricResultCards'
import {useMetricResultView} from '../useMetricResultView'
import {useMetricTypeResults} from './useMetricTypeResults'
import type {MetricSourcePicker,MetricWorkspaceSelection} from '../types'
import {metricSourcePickerKey} from '../useMetricSourceTemplate'
const props=defineProps<{type:string;scopeKey:string;pickSource?:MetricSourcePicker}>()
provide(metricSourcePickerKey,toRef(props,'pickSource'))
const emit=defineEmits<{openObject:[value:MetricWorkspaceSelection];configuration:[card:MetricResultCard]}>()
const {t,locale}=useI18n({useScope:'local',messages:metricMessages})
const allText=(key:string)=>{const language=String(locale.value) as keyof typeof typePanelMessages;return (typePanelMessages[language] || typePanelMessages.en)[key as keyof typeof typePanelMessages.en]}
const keyword=ref(''),appliedKeyword=ref(''),viewport=ref<HTMLElement>()
const feed=useMetricTypeResults(toRef(props,'type'),appliedKeyword,toRef(props,'scopeKey'))
const results=useMetricResultCards(feed.items,computed(()=>String(locale.value)))
const view=useMetricResultView(results.cards,results.receiveResult,locale)
const groups=computed(()=>{
  const grouped=new Map<string,MetricResultCard[]>()
  for(const card of results.cards.value){const key=metricCardHistoryKey(card.links[0]);grouped.set(key,[...(grouped.get(key)||[]),card])}
  return [...grouped].map(([key,cards])=>{
    const first=cards[0],template=first.template,config=first.config
    const primary=template ? cards.find(card=>card.output?.metricId===outputId(primaryMetricOutput(template,config))) || first : first
    const secondary=template ? summaryMetricOutputs(template,config).flatMap(output=>cards.filter(card=>card!==primary && card.output?.metricId===outputId(output))) : []
    return {key,primary,secondary,relatedResults:metricCardRelatedResults(cards),settings:presentationSettings(template,config)}
  })
})
const initialLoading = computed(() => !groups.value.length && (
  !feed.items.value.length ? feed.loading.value : results.query.state.value.status === 'loading'
))
function search(){const next=keyword.value.trim();if(next===appliedKeyword.value)void refresh();else appliedKeyword.value=next}
async function refresh(){await feed.refresh();view.trends.refresh()}
function openObject(card:MetricResultCard){const reference=card.links[0].reference;if(reference)emit('openObject',{ownerType:reference.targetType,ownerId:reference.targetId})}
defineExpose({refresh})
</script>
<style scoped>
.metric-type-results{display:flex;flex:1;flex-direction:column;min-height:0;overflow:hidden;container-type:inline-size;container-name:metric-results}
.metric-type-results__tools,.metric-type-results__filters,.metric-type-results__refresh{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.metric-type-results__tools{gap:8px 16px;padding:12px 16px;border-bottom:1px solid var(--line);min-width:0}
.metric-type-results__search{flex:1 1 160px;max-width:280px;min-width:min(160px,100%)}
.metric-type-results__filters{min-width:0;max-width:100%;margin-inline-start:auto}
/* Keep the filter order when the result pane narrows inside a split view. */
@container metric-results (max-width:820px){
  .metric-type-results__tools{--metric-time-range-full-display:none;--metric-time-range-short-display:inline}
  .metric-type-results__search{flex-basis:100%;max-width:none}
}

.metric-type-results__data{flex:1;min-height:0;overflow:auto;scrollbar-gutter:stable;padding:16px;display:grid;align-content:start;gap:16px}.metric-type-results__grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch;gap:12px}
.metric-type-results__object.ant-btn{display:flex;align-items:center;gap:var(--space-1);height:auto;margin:0 var(--space-4) var(--space-2);padding:0;max-width:calc(100% - 32px);color:var(--ink-3);font-size:12px}.metric-type-results__object span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.metric-type-results__card{display:flex;flex-direction:column;width:100%;padding:var(--space-2) var(--space-4) var(--space-3);border:0;background:transparent;text-align:left;font:inherit;color:var(--ink-1);cursor:pointer;min-width:0}.metric-type-results__card:disabled{cursor:default}.metric-type-results__card:focus-visible,.metric-type-results__secondary button:focus-visible{outline:2px solid var(--accent);outline-offset:-3px}.metric-type-results__card>span{display:grid;gap:var(--space-2);font-size:24px}.metric-type-results__card small,.metric-type-results__hint{font-size:12px;color:var(--ink-3)}
.metric-type-results__secondary{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,120px),1fr));gap:12px 20px;padding:12px 16px;border-top:1px solid var(--line)}.metric-type-results__secondary button{display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;min-width:0;gap:4px;border:0;background:transparent;padding:0;text-align:left;font:inherit;font-size:12px;color:var(--ink-2);cursor:pointer}.metric-type-results__secondary button>span:first-child{min-width:0;max-width:100%;overflow-wrap:anywhere;color:var(--ink-3);line-height:1.5}.metric-type-results__secondary :deep(.metric-value--inline){justify-content:flex-start;gap:4px 8px;line-height:1.5}
@container metric-results (max-width:640px){.metric-type-results__grid{grid-template-columns:minmax(0,1fr)}}
@container metric-results (min-width:1300px){.metric-type-results__grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
</style>
