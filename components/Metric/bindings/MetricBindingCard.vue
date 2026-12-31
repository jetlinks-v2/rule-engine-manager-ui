<template>
  <MetricCardShell :title="card.title || t(card.unavailable ? 'unavailable' : card.failed ? 'failed' : 'title')" :icon="metricConfigurationIcon(card.template,card.config)">
    <template v-if="resultAction" #title-action>
      <MetricCardResultButton :action="resultAction" :output-name="card.title" button-type="link" />
    </template>
    <template #actions>
      <MetricStar :featured="metricFeatured(card.config)" />
      <a-dropdown v-if="removable.length || inherited.length" :trigger="['click']">
        <a-button type="text" size="small" :disabled="busy" :aria-label="t('actions')"><AIcon type="MoreOutlined" /></a-button>
        <template #overlay>
          <a-menu>
            <MetricBindingActions :links="[...removable,...inherited]" :context="context" :busy="busy" @remove="$emit('remove',$event)" @manage-location="$emit('manageLocation',$event)" />
          </a-menu>
        </template>
      </a-dropdown>
    </template>
    <div class="binding-card__result" @click="inspect($event)">
      <button type="button" class="binding-card__body" :aria-label="card.title || t('title')" :disabled="!canInspect" aria-haspopup="dialog" @click="inspect()" />
      <span v-if="card.failed || card.unavailable" class="binding-card__unavailable">—<small>{{ t(card.unavailable ? 'unavailable' : 'failed') }}</small></span>
      <MetricCardContent v-else-if="card.config && card.template && card.output" :workspace="workspace" :context="sourceContext" :configuration="card.config" :template="card.template" :output="card.output" :value="card.value" :result-facts="card.resultFacts" :device-detail="context.cardPresentation === 'device-detail'" :runtime="card.runtime" :history="history" />
      <MetricReadingSkeleton v-else-if="workspace" />
      <a-skeleton v-else active :title="false" :paragraph="{rows:3}" />
      <span v-if="!card.unavailable && !card.failed" class="binding-card__source">{{ t('from',{name:card.source || t('sourceObject')}) }}<AIcon type="RightOutlined" /></span>
    </div>
    <footer v-if="inherited.length || card.links.some(link=>link.pending)" class="binding-card__locations"><span v-for="link in inherited" :key="link.id">{{ t('addedBy',{name:card.locations[link.id] || t('childObject')}) }}<a-button v-if="managing" type="link" size="small" @click="openLocation(link)">{{ t('openLocation') }}</a-button></span><span v-if="card.links.some(link=>link.pending)"><AIcon type="SyncOutlined" /> {{ t('pending') }}</span></footer>
  </MetricCardShell>
</template>
<script setup lang="ts">
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import MetricReadingSkeleton from '../workspace/MetricReadingSkeleton.vue'
import MetricCardShell from '../MetricCardShell.vue'
import MetricCardContent from '../extensions/MetricCardContent.vue'
import MetricBindingActions from './MetricBindingActions.vue'
import MetricStar from '../MetricStar.vue'
import MetricCardResultButton from '../MetricCardResultButton.vue'
import { resolveMetricCardResultAction } from '../cardResultAction'
import {metricFeatured} from '../featured'
import {metricConfigurationIcon} from '../extensions/presentationSettings'
import type {MetricHistoryState} from '../useMetricTrends'
import {bindingMessages} from './messages'
import {bindingLocation,bindingSourceContext,type MetricBindingCard} from './useMetricBindingResults'
import type {MetricContext,MetricObjectBinding,MetricObjectBindingView,MetricWorkspaceSelection} from '../types'
const props=defineProps<{workspace?:boolean;card:MetricBindingCard;context:MetricContext;managing?:boolean;busy?:boolean;history?:MetricHistoryState}>()
const emit=defineEmits<{(event:'inspect',reference:MetricObjectBinding):void;(event:'remove',id:string):void;(event:'manageLocation',value:MetricWorkspaceSelection):void}>()
const {t,locale}=useI18n({useScope:'local',messages:bindingMessages})
const isLocal=(link:MetricObjectBindingView)=>{const location=bindingLocation(link);return location?.type===props.context.ownerType && location.id===props.context.ownerId}
const removable=computed(()=>props.context.editable ? props.card.links.filter(isLocal) : [])
const inherited=computed(()=>props.card.links.filter(link=>bindingLocation(link) && !isLocal(link)))
const sourceContext=computed(()=>bindingSourceContext(props.card))
const resultAction = computed(() => {
  const { card, context } = props
  const reference = card.links[0]?.reference
  if (!context.cardResultAction || !reference || !card.output || card.failed || card.unavailable) return
  return resolveMetricCardResultAction(context.cardResultAction, reference, card.output, card.template,
    card.config?.state === 'disabled' ? undefined : card.value, card.config?.name || card.title, String(locale.value),
    card.config && { config: card.config })
})
const canInspect = computed(() => !props.card.failed && !props.card.unavailable && !!props.card.output)
function inspect(event?: MouseEvent) {
  if (event && event.target instanceof Element && event.target.closest('button, a, [role="button"]')) return
  const reference = props.card.links[0]?.reference
  if (canInspect.value && reference) emit('inspect', reference)
}
function openLocation(link:MetricObjectBindingView){const location=bindingLocation(link);if(location)emit('manageLocation',{ownerType:location.type,ownerId:location.id})}
</script>
<style scoped>
.binding-card__result{position:relative;display:flex;flex:1;flex-direction:column;gap:8px;min-width:0;width:100%;padding:8px 16px 12px;text-align:left;color:var(--ink-1);cursor:pointer}
.binding-card__body{position:absolute;inset:0;width:100%;border:0;padding:0;background:transparent;pointer-events:none}
.binding-card__result:has(> :disabled){cursor:default}.binding-card__body:focus-visible{outline:2px solid var(--accent);outline-offset:-3px}
.binding-card__source{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--ink-3);font-size:12px}
.binding-card__unavailable{display:grid;gap:6px;font-size:24px}.binding-card__unavailable small{font-size:12px;color:var(--ink-3)}
.binding-card__locations{display:flex;flex-wrap:wrap;gap:4px 12px;padding:8px 16px;border-top:1px solid var(--line);font-size:12px;color:var(--ink-3)}
</style>
