<template>
  <section class="metric-bindings">
    <a-alert v-if="error" type="error" show-icon :message="t(state.pendingAdd.value ? 'addFailed' : 'failed')" :description="error"><template #action><template v-if="state.pendingAdd.value"><a-button :loading="state.busy.value" @click="state.retryAdd">{{ t('retryAdd') }}</a-button><a-button :disabled="state.busy.value" @click="state.cancelAdd">{{ t('cancel') }}</a-button></template><a-button v-else @click="refresh">{{ t('retry') }}</a-button></template></a-alert>
    <a-skeleton v-if="state.page.state.value.status==='loading' && !state.page.data.value || results.query.state.value.status==='loading' && !results.query.data.value" active :paragraph="{rows:3}" />
    <div v-else class="metric-bindings__grid"><MetricBindingCard v-for="card in visibleCards" :key="card.key" :ref="element=>observe(card,element)" :card="card" :context="context" :history="trends.entries.value[bindingHistoryKey(card.links[0])]" :busy="state.busy.value" :managing="managing" @inspect="selected=$event" @remove="state.remove" @manage-location="$emit('manageLocation',$event)" /></div>
    <a-empty v-if="search?.keyword.trim() && !search.loading && !search.hasResults && !visibleCards.length && !error && state.page.state.value.status!=='loading' && results.query.state.value.status!=='loading'" :description="t('noMatchingMetrics')" />
    <a-button v-if="state.page.data.value?.nextCursor" :loading="state.page.state.value.status==='loading'" @click="state.refresh(state.page.data.value!.nextCursor)">{{ t('more') }}</a-button>
    <JlDrawerShell :open="!!selected" :title="selectedCard?.title || t('detail')" :width="860" @update:open="!$event && (selected=undefined)"><MetricResult v-if="selected" :key="JSON.stringify(selected)" :reference="{configId:selected.configId,outputId:selected.outputId,targetType:selected.targetType,targetId:selected.targetId}" :latest="selectedLatest" :output="selectedCard?.output" :template="selectedCard?.template" :context="selectedCard && bindingSourceContext(selectedCard)" /></JlDrawerShell>
  </section>
</template>
<script setup lang="ts">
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
const props=defineProps<{context:MetricContext;state:ReturnType<typeof useMetricBindings>;managing?:boolean;exclude?:MetricReference[];search?:{keyword:string;hasResults:boolean;loading?:boolean}}>()
defineEmits<{(event:'manageLocation',value:MetricWorkspaceSelection):void}>()
const {t,locale}=useI18n({useScope:'local',messages:bindingMessages})
const results=useMetricBindingResults(computed(()=>props.state.page.data.value?.items || []),computed(()=>String(locale.value)))
// 外部来源不能借用宿主对象按configId索引的快照；详情按原对象授权读取。
// 重复关联由原卡片的关联来源菜单维护，结果始终只呈现一次。
const visibleCards=computed(()=>{const excluded=new Set(props.exclude?.map(ref=>JSON.stringify([ref.configId,ref.outputId,ref.targetType,ref.targetId])));return results.cards.value.filter(card=>!excluded.has(card.key) && matchesMetricSearch(props.search?.keyword,card.title,card.template?.name,card.output?.label))})
const {selected,selectedCard,selectedLatest,trends,observe}=useMetricResultView(visibleCards,results.receiveResult,locale)
const error=computed(()=>props.state.mutationError.value || (props.state.page.state.value.status==='error' ? props.state.page.state.value.message : ''))
function refresh(){void props.state.refresh()}
watch(()=>[props.context.ownerType,props.context.ownerId],()=>{selected.value=undefined})
defineExpose({refresh})
</script>
<style scoped>
.metric-bindings{display:grid;gap:12px;min-width:0}
.metric-bindings__grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
@container metric-panel (max-width:580px){.metric-bindings__grid{grid-template-columns:minmax(0,1fr)}}
</style>
