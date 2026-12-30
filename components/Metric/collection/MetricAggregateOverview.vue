<template>
  <section class="aggregate-overview">
    <header class="aggregate-overview__tools" :class="{'has-tools-start':$slots['toolbar-start']}">
      <div class="aggregate-overview__filters">
        <slot name="toolbar-start" />
        <div class="aggregate-overview__field" role="group" :aria-label="t('summaryObjects')">
          <a-select v-if="scopes.length>1" :value="aggregateScopeKey(scope)" :aria-label="t('summaryObjects')" option-label-prop="label" :bordered="false" size="small" :dropdown-match-select-width="false" @change="$emit('scope',String($event))">
            <a-select-option v-for="item in scopes" :key="aggregateScopeKey(item)" :value="aggregateScopeKey(item)" :label="item.label"><SelectOption :label="item.label" :icon="item.icon" :description="t(item.kind==='linked' ? 'addedScopeOptionHint' : 'memberScopeOptionHint')" /></a-select-option>
            <template #suffixIcon><AIcon type="DownOutlined" /></template>
          </a-select>
          <strong v-else><AIcon :type="scope.icon" />{{ scope.label }}</strong>
          <a-dropdown v-if="scope.kind==='members' && scope.tree" :trigger="['click']"><a-button type="text" size="small"><AIcon type="BranchesOutlined" />{{ depthLabel(descendants) }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu :selected-keys="[String(descendants)]" @click="descendants=$event.key==='true'"><a-menu-item v-for="value in [false,true]" :key="String(value)"><SelectOption :label="depthLabel(value)" icon="BranchesOutlined" /></a-menu-item></a-menu></template></a-dropdown>
        </div>
        <div class="aggregate-overview__field"><MetricCollectionPicker :groups="choices" :value="selectedTemplates" templates @change="selectTemplates" @open="refreshDirectory" /></div>
      </div>
      <div class="aggregate-overview__period"><MetricTimeRange v-model:range="range" v-model:custom-range="customRange" compact hide-label extended :presets="['hour', 'day', 'week']" /><a-tooltip :title="t('refresh')"><a-button type="text" size="small" shape="circle" :loading="loading" :aria-label="t('refresh')" @click="refresh()"><AIcon type="ReloadOutlined" /></a-button></a-tooltip><a-tooltip :title="[t(scope.kind==='linked' ? 'addedScopeHint' : 'memberScopeHint'),t('aggregateHistoryHint')].join(' ')"><a-button type="text" size="small" shape="circle" :aria-label="t('summaryRules')"><AIcon type="QuestionCircleOutlined" /></a-button></a-tooltip></div>
    </header>
    <div class="aggregate-overview__data">
    <div v-if="result" class="aggregate-overview__note"><span>{{ t('bucketInterval',{interval:bucketInterval}) }}</span><time>{{ error ? t('previousResults')+' · ' : '' }}{{ t('refreshed',{time:new Date(result.readTime).toLocaleTimeString(String(locale))}) }}</time></div>
    <MetricRequestFailure v-if="error" :message="t('overviewFailed')" :description="error"><template #action><a-button type="link" size="small" @click="refresh()">{{ t('retry') }}</a-button></template></MetricRequestFailure>
    <a-skeleton v-if="loading && !result" active :paragraph="{rows:5}" />
    <template v-else>
      <a-empty v-if="emptyReason && !error" class="aggregate-overview__empty" :image="simpleImage" :description="t(emptyReason)">
        <a-button v-if="emptyReason==='aggregateNoMatch'" @click="selectTemplates()">{{ t('resetAll') }}</a-button>
        <a-button v-else-if="canViewCurrent" @click="openCurrent()">{{ t('viewCurrent') }}</a-button>
        <a-button v-else @click="$emit('metrics')">{{ t(scope.kind==='linked' ? 'viewAddedMetrics' : 'backMetrics') }}</a-button>
      </a-empty>
      <ResponsiveGrid v-else-if="result" min="min(100%,340px)" :gap="16">
        <div v-for="card in cards" :key="card.id" :ref="element=>observe(card.id,element as Element | null)">
          <MetricAggregateCard :groups="card.groups" :variant-label="card.variant" :hide-members="!canViewCurrent" :preference-key="cardPreferenceKey(card.id)" :bounds="[result!.from,result!.to]" :interval="result!.interval" :visible="isVisible(card.id)" @members="openCurrent(card.groups[0].templateId)" />
        </div>
      </ResponsiveGrid>
    </template>
    </div>
  </section>
</template>
<script setup lang="ts">
import MetricRequestFailure from '../MetricRequestFailure.vue'
import {computed,toRef} from 'vue'
import {Empty} from 'ant-design-vue'
import {useI18n} from 'vue-i18n'
import ResponsiveGrid from '@jetlinks-web-core/components/ResponsiveGrid/index.vue'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import MetricTimeRange from '../MetricTimeRange.vue'
import MetricAggregateCard from './MetricAggregateCard.vue'
import MetricCollectionPicker from './MetricCollectionPicker.vue'
import {useMetricAggregate} from './useMetricAggregate'
import {aggregateCards,aggregateScopeKey} from './aggregatePresentation'
import {collectionMessages} from './messages'
import type {MetricContext} from '../types'
import type {MetricAggregateScope,MetricCollectionSelection} from './types'
const props=defineProps<{context:MetricContext;scope:MetricAggregateScope;scopes:MetricAggregateScope[]}>()
const emit=defineEmits<{(event:'members',selection:MetricCollectionSelection):void;(event:'scope',key:string):void;(event:'metrics'):void}>()
const {t,locale}=useI18n({useScope:'local',messages:collectionMessages})
const simpleImage=Empty.PRESENTED_IMAGE_SIMPLE
const {result,directory,selectedTemplates,selectTemplates,error,loading,range,customRange,descendants,refresh,refreshDirectory,observe,isVisible}=useMetricAggregate(toRef(props,'context'),toRef(props,'scope'))
const bucketInterval=computed(()=>{
  const interval=result.value?.interval || 0
  return interval>=86400000 ? t('bucketDays',{count:interval/86400000}) : interval>=3600000 ? t('bucketHours',{count:interval/3600000}) : t('bucketMinutes',{count:interval/60000})
})
const depthLabel=(value:boolean)=>t(props.scope.memberType===props.context.ownerType ? value ? 'allChildren' : 'directChildren' : value ? 'descendants' : 'direct')
const choices=computed(()=>directory.value || [])
const cards=computed(()=>{
  const cards=aggregateCards((result.value?.groups || [])
    .filter(group=>!selectedTemplates.value || selectedTemplates.value.includes(group.templateId)))
  return cards.map(card=>{const group=card.groups[0],variants=cards.filter(item=>item.groups[0].templateId===group.templateId)
    return {...card,variant:variants.length>1 ? t('cardVariant',{index:variants.indexOf(card)+1}) : undefined}
  })
})
const hasRecordedResults=computed(()=>cards.value.some(card=>card.groups.some(group=>!group.availability)))
const canViewCurrent=computed(()=>props.scope.kind==='members' && !!result.value?.groups.length)
const emptyReason=computed(()=>{
  if(!result.value)return undefined
  if(hasRecordedResults.value)return undefined
  if(!cards.value.length){
    if(selectedTemplates.value)return 'aggregateNoMatch'
    return result.value.availability==='unsupported' ? 'aggregateUnsupported' : 'aggregateEmpty'
  }
  const groups=cards.value.flatMap(card=>card.groups)
  if(groups.every(group=>group.availability==='unsupported'))return 'aggregateUnsupported'
  if(groups.every(group=>!!group.availability))return 'aggregateEmpty'
  return undefined
})
function openCurrent(templateId?:string){emit('members',{templateId,descendants:props.scope.tree ? descendants.value : false})}
const cardPreferenceKey=(id:string)=>props.context.preferenceScope ? 'metric-aggregate-card:'+JSON.stringify([props.context.preferenceScope,props.context.ownerType,props.context.ownerId,aggregateScopeKey(props.scope),id]) : undefined
</script>
<style scoped>
.aggregate-overview__data{display:grid;align-content:start;gap:var(--space-4,16px);min-width:0}
.aggregate-overview.is-fill{display:flex;flex:1;flex-direction:column;min-height:0;overflow:hidden;padding:0;gap:0}
.aggregate-overview.is-fill>header{flex:none;padding:12px 16px;border-bottom:1px solid var(--line)}
.aggregate-overview.is-fill>.aggregate-overview__data{flex:1;min-height:0;overflow:auto;scrollbar-gutter:stable;padding:16px}

.aggregate-overview{padding:16px;min-width:0}
.aggregate-overview__tools{display:flex;align-items:center;flex-wrap:wrap;gap:8px 16px}
.aggregate-overview__filters{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;min-width:0;max-width:100%}
.aggregate-overview__field{display:flex;align-items:center;flex-wrap:wrap;gap:8px;min-width:0;max-width:100%;font-size:12px}
.aggregate-overview__field>span{color:var(--ink-3);flex:none}.aggregate-overview__field>strong{display:flex;align-items:center;gap:6px;font-weight:500}
.aggregate-overview__field :deep(.ant-select){min-width:72px;max-width:100%}.aggregate-overview__field :deep(.ant-btn){color:var(--ink-2)}
.aggregate-overview__period{display:flex;align-items:center;flex-wrap:wrap;gap:4px;min-width:0;max-width:100%}.aggregate-overview__period>.ant-btn{flex:none}
.aggregate-overview__tools.has-tools-start .aggregate-overview__period{margin-inline-start:auto}
.aggregate-overview__note{display:flex;justify-content:space-between;font-size:11px;color:var(--ink-3);margin:8px 0 12px;gap:8px}
.aggregate-overview__note time{white-space:nowrap}
.aggregate-overview__empty{padding:40px 0}
@media(max-width:600px){.aggregate-overview__period{margin-left:0}}
</style>
