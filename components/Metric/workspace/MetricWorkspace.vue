<template>
  <FullPage flex transparent-background :padding="0" class="metric-workspace">
    <a-alert v-if="resources.issues.length" type="error" show-icon :message="t('moduleAssemblyFailed')" />
    <MetricRequestFailure v-if="discoveryError" :message="t('objectTypesFailed')" :description="discoveryError"><template #action><a-button type="link" size="small" @click="reloadDimensions">{{ t('retry') }}</a-button></template></MetricRequestFailure>
    <a-alert v-if="unavailable" type="warning" show-icon :message="t('dimensionUnavailable')" />
    <MetricRequestFailure v-if="creationError" :message="creationError" />
    <template v-if="!discoveryError">
      <MetricWorkspaceNavigation :loading="discoveryLoading" :dimensions="resources.dimensions" :selection="selection" @overview="chooseOverview" @dimension="chooseDimension" />
      <MetricOverview v-if="!selection" :discovering="discoveryLoading" :dimensions="resources.dimensions" :scope-key="scopeKey" :query="overviewQuery" @query="emit('update:overviewQuery',$event)" @object="value=>emit('navigate',value,undefined)" @open="(value,reference)=>emit('navigate',value,reference)" @template="emit('template',$event)" @configuration="emit('configuration',$event.configuration)" />
      <ResponsiveSplitter v-else ref="splitter" class="metric-workspace__columns" :aria-busy="discoveryLoading" :inert="discoveryLoading || undefined" :default-size="280" :gutter="0" :min="200" :max="360" :end-min="420" collapse-on-drag :panel-title="t('selectObject')">
        <template #start="{compact}"><section ref="navigation" class="metric-workspace__navigation"><div class="metric-workspace__objects">
          <div v-if="discoveryLoading" class="metric-workspace__directory-loading" aria-hidden="true">
            <SkeletonText width="100%" :height="32" />
            <SkeletonText v-for="width in [64, 48, 72, 56, 60, 44]" :key="width" :width="width + '%'" />
          </div>
          <component :is="dimension.provider.navigator" v-else-if="dimension" :key="JSON.stringify([scopeKey,dimension.moduleId,dimension.provider.ownerType])" :selected-id="selection?.ownerId || undefined" @select="selectObject">
            <template #actions><PanelCollapseButton v-if="!compact" :collapsed="false" :aria-controls="splitter?.startId" @toggle="splitter?.toggle()" /></template>
            <template #after-search><button type="button" class="metric-workspace__all" :aria-pressed="!selection?.ownerId" @click="selectObject()"><AIcon type="AppstoreOutlined" class="metric-workspace__all-icon" /><span class="metric-workspace__all-label">{{ t('allObjects', { type: currentTypeLabel }) }}</span><AIcon v-if="!selection?.ownerId" type="CheckOutlined" /></button><a-alert v-if="createForType===selection?.ownerType" type="info" show-icon closable :message="t('metricCreation.chooseOneHint',{type:currentTypeLabel})" @close="createForType=undefined" /></template>
          </component>
        </div></section></template>
        <template #end="{collapsed,toggle,startId,compact}"><main ref="results" class="metric-workspace__results" tabindex="-1">
          <div v-if="discoveryLoading || (selection.ownerId && dimension && !context)" class="metric-workspace__results-loading" aria-busy="true">
            <div class="metric-workspace__heading-loading">
              <PanelCollapseButton v-if="!discoveryLoading && (compact || collapsed)" :collapsed="collapsed" :aria-controls="startId" :label="t('selectObject')" @toggle="toggle" />
              <SkeletonText :width="148" :height="20" />
            </div>
            <div class="metric-workspace__tools-loading">
              <SkeletonText width="min(100%, 280px)" :height="32" />
              <SkeletonText :width="160" :height="28" />
            </div>
            <MetricCardsSkeleton />
          </div>
          <MetricTypePanel v-else-if="!selection?.ownerId && dimension" ref="typePanel" :key="JSON.stringify([scopeKey,dimension.provider.ownerType])" :types="objectTypes || []" :provider="dimension.provider" :providers="resources.dimensions.map(item=>item.provider)" :editable="editable" :scope-key="scopeKey" :initial-template="initialTemplate" @apply-started="emit('applyStarted')" @choose-object="chooseCreationObject" @open-object="openMetricObject">
            <template #object-heading><PanelCollapseButton v-if="compact || collapsed" :collapsed="collapsed" :aria-controls="startId" :label="t('selectObject')" @toggle="toggle" /></template>
          </MetricTypePanel>
          <MetricWorkspaceScope v-else-if="context && dimension" ref="resultScope" :key="JSON.stringify([scopeKey,dimension.moduleId,context.ownerType,context.ownerId])" :provider="dimension.provider" :context="context" :initial-reference="initialReference" :initial-template="committedSelection ? initialTemplate : undefined" :detail-link-label="businessRoute ? t('openBusiness') : undefined" @apply-started="emit('applyStarted')" @open-object="openMetricObject" @open-detail-link="(reference:MetricReference)=>businessRoute && emit('toBusiness',businessRoute,reference)">
            <template #object-heading><div class="metric-workspace__object-heading"><PanelCollapseButton v-if="compact || collapsed" :collapsed="collapsed" :aria-controls="startId" :label="t('selectObject')" @toggle="toggle" /><AIcon :type="dimension.provider.icon || 'AppstoreOutlined'" class="metric-workspace__object-icon" /><h3 :title="context.label">{{ context.label }}</h3></div></template>
            <template #object-actions><a-button v-if="businessRoute" type="text" size="small" :aria-label="t('openBusiness')" :title="t('openBusiness')" @click="emit('toBusiness',businessRoute,undefined)"><AIcon type="ExportOutlined" /></a-button></template>
          </MetricWorkspaceScope>
          <template v-else><header class="metric-workspace__view-head"><PanelCollapseButton v-if="compact || collapsed" :collapsed="collapsed" :aria-controls="startId" :label="t('selectObject')" @toggle="toggle" /></header><a-empty :description="resources.dimensions.length ? t('chooseMetricObject') : t('noDimensions')" /></template>
        </main></template>
      </ResponsiveSplitter>
    </template>
  </FullPage>
</template>
<script setup lang="ts">
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import MetricCardsSkeleton from './MetricCardsSkeleton.vue'
import MetricRequestFailure from '../MetricRequestFailure.vue'
import { computed, ref, toRef, onActivated, nextTick, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'
import { onBeforeRouteLeave,onBeforeRouteUpdate } from 'vue-router'
import { ResponsiveSplitter,PanelCollapseButton } from '@jetlinks-web-core/components'
import { metricMessages } from '../messages'
import { typePanelMessages } from './typePanelMessages'
import type { MetricObjectSelection,MetricReference,MetricTemplateReference,MetricSelectionOrigin,MetricWorkspaceSelection,MetricTemplateEntity } from '../types'
import { useMetricWorkspace } from './useMetricWorkspace'
import MetricWorkspaceScope from './MetricWorkspaceScope.vue'
import MetricTypePanel from './MetricTypePanel.vue'
import MetricWorkspaceNavigation from './MetricWorkspaceNavigation.vue'
import MetricOverview from '../overview/MetricOverview.vue'
import type { OverviewQuery } from '../overview/api'
import { metricNavigationKey } from '../location'
const props=withDefaults(defineProps<{scopeKey:string;selection?:MetricWorkspaceSelection;initialReference?:MetricReference;initialTemplate?:MetricTemplateReference;editable?:boolean;overviewQuery?:OverviewQuery}>(),{editable:false,overviewQuery:()=>({window:'24h',phase:'evaluation',keyword:'',ownerType:''})})
const emit=defineEmits<{configuration:[value:{id?:string;targetType:string}];applyStarted:[];'update:overviewQuery':[value:OverviewQuery];navigate:[value:MetricWorkspaceSelection,reference:MetricReference|undefined];template:[value:MetricTemplateEntity];'update:selection':[value:MetricWorkspaceSelection|undefined];toBusiness:[route:RouteLocationRaw,reference:MetricReference|undefined]}>()
const composer=useI18n({useScope:'local',messages:metricMessages})
for(const [language,messages] of Object.entries(typePanelMessages))composer.mergeLocaleMessage(language,{allObjects:messages.allType,metricCreation:messages})
const {t}=composer
const resultScope=ref<InstanceType<typeof MetricWorkspaceScope>>(),typePanel=ref<InstanceType<typeof MetricTypePanel>>()
const createForType=ref<string>(),creationError=ref('')
const creationTarget=ref<MetricWorkspaceSelection>()
async function canLeave(){return selection.value?.ownerId ? await resultScope.value?.canLeave() ?? true : await typePanel.value?.canLeave() ?? true}
async function chooseDimension(type:string){if(await canLeave()){createForType.value=undefined;creationError.value='';selectDimension(type)}}
async function chooseOverview(){if(await canLeave()){createForType.value=undefined;creationError.value='';selectOverview()}}
const splitter=ref<InstanceType<typeof ResponsiveSplitter>>(),results=ref<HTMLElement>()
const navigation=ref<HTMLElement>()
let memory:Storage|undefined
try{memory=typeof window==='undefined' ? undefined : window.localStorage}catch{ /* Browser preferences may be disabled. */ }
const {resources,objectTypes,selection,dimension,confirmed,context,unavailable,discoveryLoading,discoveryError,reloadDimensions,chooseOverview:selectOverview,chooseDimension:selectDimension,confirmObject,restoreSelection}=useMetricWorkspace(toRef(props,'scopeKey'),toRef(props,'selection'),toRef(props,'editable'),value=>emit('update:selection',value),memory)
const currentTypeLabel=computed(()=>{const label=dimension.value?.provider.label;return typeof label==='function' ? label() : label || selection.value?.ownerType || ''})
const committedSelection=computed(()=>!!context.value && props.selection?.ownerType===context.value.ownerType && props.selection?.ownerId===context.value.ownerId)
watch([toRef(props,'scopeKey'),()=>selection.value?.ownerType],()=>{createForType.value=undefined;creationTarget.value=undefined;creationError.value=''})
watch(()=>props.selection,value=>{
  if(value?.ownerId)createForType.value=undefined
  if(creationTarget.value && (value?.ownerType!==creationTarget.value.ownerType || value?.ownerId!==creationTarget.value.ownerId))creationTarget.value=undefined
})
// 等路由提交且导航确认授权后再编辑，避免离开检查关闭刚打开的草稿。
watch([committedSelection,context,creationTarget],async()=>{
  const target=creationTarget.value
  if(!target || !committedSelection.value || target.ownerType!==context.value?.ownerType || target.ownerId!==context.value?.ownerId)return
  await nextTick()
  if(creationTarget.value!==target || !committedSelection.value)return
  creationTarget.value=undefined
  if(context.value?.editable)await resultScope.value?.create()
  else creationError.value=t('noPermissions')
},{flush:'post'})
async function chooseCreationObject(){
  if(!props.editable || !selection.value || !await canLeave())return
  createForType.value=selection.value.ownerType;creationError.value=''
  if(splitter.value?.collapsed)splitter.value.toggle()
  await nextTick();navigation.value?.querySelector?.('input')?.focus({preventScroll:true})
}
onActivated(restoreSelection)
onBeforeRouteLeave(canLeave)
onBeforeRouteUpdate((to,from)=>metricNavigationKey(to.query)===metricNavigationKey(from.query) || canLeave())
const businessRoute=computed(()=>confirmed.value && dimension.value?.provider.toBusiness?.(confirmed.value))
async function selectObject(object?:MetricObjectSelection,origin?:MetricSelectionOrigin){
  if(object?.ownerId!==selection.value?.ownerId && !await canLeave())return
  const create=!!object && origin!=='validation' && !!createForType.value && createForType.value===selection.value?.ownerType
  if(create || !object && origin!=='validation')createForType.value=undefined
  if(origin!=='validation')creationTarget.value=create && !props.initialTemplate ? {ownerType:selection.value!.ownerType,ownerId:object!.ownerId} : undefined
  confirmObject(object)
  if(origin!=='validation')splitter.value?.close(results.value)
}
/** 来源导航重新确认目标，名称不会为不可见对象授予读取权限。 */
async function openMetricObject(value:MetricWorkspaceSelection){
  if(value.ownerType==='metricConfig' && context.value){emit('configuration',{id:value.ownerId,targetType:context.value.targetType || context.value.ownerType});return}
  if(!resources.value.dimensions.some(item=>item.provider.ownerType===value.ownerType) || !await canLeave())return
  emit('navigate',value,undefined)
}
</script>
<style scoped lang="less">
.metric-workspace__directory-loading,
.metric-workspace__results-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  overflow: hidden;
}
.metric-workspace__results-loading {
  container-type: inline-size;
  padding-block: var(--space-3);
  gap: var(--space-4);
  flex: 1;

  > * {
    margin-inline: var(--space-4);
  }
}
.metric-workspace__heading-loading {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 32px;
}
.metric-workspace__tools-loading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-4);
  justify-content: space-between;
  flex: none;
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--line);
}
@container (max-width: 820px) {
  .metric-workspace__tools-loading > :first-child {
    flex-basis: 100%;
  }
}

.metric-workspace {
  --metric-workspace-card-height: 248px;
}
.metric-workspace__results :deep(.metric-type-results__grid > .metric-card-shell),
.metric-workspace__results :deep(.metric-bindings__grid > .metric-card-shell),
.metric-workspace__results :deep(.metric-panel.is-fill > .metric-panel__data > .metric-panel__grid > .metric-card-shell) {
  min-height: var(--metric-workspace-card-height);
  background: var(--bg);
  align-self: stretch;
}
.metric-workspace__results :deep(.metric-card-shell__icon) {
  width: 32px;
  height: 32px;
  background: var(--color-link-soft);
  color: var(--color-link);
}
.metric-workspace__results :deep(.metric-panel-header.is-inset) { min-height: 48px; }
.metric-workspace__results :deep(.metric-panel__tools.is-inline-toolbar .metric-panel__filters) { flex: 1; }
.metric-workspace__results :deep(.metric-panel__tools.is-inline-toolbar .metric-panel__search) { margin-inline-end: auto; }
.metric-workspace{display:flex;flex:1 1 auto;flex-direction:column;min-width:0;min-height:0;overflow:hidden;box-sizing:border-box;border-radius:inherit}
.metric-workspace__columns{flex:1;min-height:0}.metric-workspace__results{display:flex;flex-direction:column;height:100%;min-height:0;min-width:0;overflow:hidden}
.metric-workspace__object-heading{display:flex;align-items:center;gap:8px;min-width:0;max-width:100%}.metric-workspace__object-heading h3{margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:16px;font-weight:600;color:var(--ink-1)}.metric-workspace__object-heading :deep(.ant-btn),.metric-workspace__object-icon{flex:none;color:var(--ink-3)}
.metric-workspace>:deep(.metric-overview){flex:1;height:auto}.metric-workspace__navigation{display:flex;flex-direction:column;height:100%;min-height:0}.metric-workspace__objects{flex:1;min-height:0;overflow:hidden;padding:12px 16px 16px}.metric-workspace__objects>:deep(*){height:100%}
.metric-workspace__objects :deep(.object-navigator-content .stream-list__viewport){scrollbar-gutter:auto}
.metric-workspace__all {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  width: 100%;
  min-height: 2.5rem;
  text-align: left;
  border: 0;
  border-radius: var(--r-2, 6px);
  padding: 0 8px;
  background: transparent;
  color: var(--ink-2);
  font: inherit;
  font-size: var(--fs-13, 13px);
  font-weight: 500;
  line-height: 1.35;
  cursor: pointer;
}
.metric-workspace__all-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  flex: none;
}
.metric-workspace__all-label {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}.metric-workspace__all:hover{background:var(--bg-hover)}.metric-workspace__all[aria-pressed='true']{color:var(--accent);background:var(--accent-soft)}.metric-workspace__all:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.metric-workspace__view-head{padding:16px 20px}.metric-workspace__results>.ant-empty{flex:1;padding-block:32px}
</style>
