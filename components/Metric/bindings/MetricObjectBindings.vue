<template>
  <section class="metric-bindings">
    <MetricRequestFailure v-if="state.mutationError.value" :message="t(state.pendingAdd.value ? 'addFailed' : 'failed')" :description="state.mutationError.value"><template v-if="state.pendingAdd.value" #action><a-button :loading="state.busy.value" @click="state.retryAdd">{{ t('retryAdd') }}</a-button><a-button :disabled="state.busy.value" @click="state.cancelAdd">{{ t('cancel') }}</a-button></template></MetricRequestFailure>
    <template v-if="initialLoading">
      <a-skeleton v-if="!workspace" active :paragraph="{rows:3}" />
      <MetricCardsSkeleton v-else-if="!search?.loading || search.hasResults" :count="search?.hasResults ? 2 : 6" />
    </template>
    <div v-else class="metric-bindings__grid"><MetricBindingCard :workspace="workspace" v-for="card in visibleCards" :key="card.key" :ref="element=>observe(card,element)" :card="card" :context="context" :history="trends.entries.value[bindingHistoryKey(card.links[0])]" :busy="state.busy.value" :managing="managing" @inspect="selected=$event" @remove="state.remove" @manage-location="$emit('manageLocation',$event)" /></div>
    <a-empty v-if="search?.keyword.trim() && !search.loading && !search.hasResults && !visibleCards.length && !error && state.page.state.value.status!=='loading' && results.query.state.value.status!=='loading'" :description="t('noMatchingMetrics')" />
    <a-button v-if="state.page.data.value?.nextCursor" :loading="state.page.state.value.status==='loading'" @click="state.refresh(state.page.data.value!.nextCursor)">{{ t('more') }}</a-button>
    <JlDrawerShell :open="!!selected" :title="selectedCard?.title || t('detail')" :width="860" @update:open="!$event && (selected=undefined)"><MetricResult v-if="selected" :key="JSON.stringify(selected)" :reference="{configId:selected.configId,outputId:selected.outputId,targetType:selected.targetType,targetId:selected.targetId}" :latest="selectedLatest" :output="selectedCard?.output" :template="selectedCard?.template" :context="selectedCard && bindingSourceContext(selectedCard)" /></JlDrawerShell>
  </section>
</template>
<script setup lang="ts">
import MetricCardsSkeleton from '../workspace/MetricCardsSkeleton.vue'
import MetricRequestFailure from '../MetricRequestFailure.vue'
import {computed,watch} from 'vue'
import {useI18n} from 'vue-i18n'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import MetricResult from '../MetricResult.vue'
import MetricBindingCard from './MetricBindingCard.vue'
import {bindingMessages} from './messages'
import {matchesMetricSearch} from '../presentation'
import {bindingHistoryKey,bindingSourceContext,useMetricBindingResults} from './useMetricBindingResults'
import {useMetricResultView} from '../useMetricResultView'
import type {useMetricBindings} from './useMetricBindings'
import type {MetricContext,MetricReference,MetricWorkspaceSelection} from '../types'
const props=defineProps<{workspace?:boolean;context:MetricContext;state:ReturnType<typeof useMetricBindings>;managing?:boolean;exclude?:MetricReference[];search?:{keyword:string;hasResults:boolean;loading?:boolean}}>()
defineEmits<{(event:'manageLocation',value:MetricWorkspaceSelection):void}>()
const {t,locale}=useI18n({useScope:'local',messages:bindingMessages})
const results=useMetricBindingResults(computed(()=>props.state.page.data.value?.items || []),computed(()=>String(locale.value)))
// 静默复核沿用原列表时，常规来源监听不会触发。只有加载失败的卡片需要补读。
watch(()=>props.state.page.data.value,(page,previous)=>{
  if(page && page.items===previous?.items)results.retryFailed()
})
// 外部来源不能借用宿主对象按configId索引的快照；详情按原对象授权读取。
// 重复关联由原卡片的关联来源菜单维护，结果始终只呈现一次。
const visibleCards=computed(()=>{const excluded=new Set(props.exclude?.map(ref=>JSON.stringify([ref.configId,ref.outputId,ref.targetType,ref.targetId])));return results.cards.value.filter(card=>!excluded.has(card.key) && matchesMetricSearch(props.search?.keyword,card.title,card.template?.name,card.output?.label))})
const initialLoading = computed(() =>
  (props.state.page.state.value.status === 'loading' && !props.state.page.data.value) ||
  (results.query.state.value.status === 'loading' && !results.query.data.value)
)
const {selected,selectedCard,selectedLatest,trends,observe}=useMetricResultView(visibleCards,results.receiveResult,locale)
const error=computed(()=>props.state.mutationError.value || props.state.readError.value)
function refresh(){void props.state.refresh()}
watch(()=>[props.context.ownerType,props.context.ownerId],()=>{selected.value=undefined})
defineExpose({refresh})
</script>
<style scoped>
.metric-bindings{display:grid;gap:var(--space-3,12px);min-width:0}
.metric-bindings__grid{display:grid;grid-template-columns:var(--metric-card-columns,repeat(2,minmax(0,1fr)));gap:var(--space-3,12px)}
</style>
