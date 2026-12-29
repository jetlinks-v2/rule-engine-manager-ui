<template>
  <section class="metric-source-fields" :class="{'metric-source-fields--inline':inline}">
    <header v-if="inline && !state.statistics.active.value"><b>{{ t(state.request.value?.purpose === 'declaration' ? 'referenceTitle' : 'sourceTitle') }}</b><a-button type="text" size="small" @click="state.cancel"><AIcon type="ArrowLeftOutlined" />{{ t('back') }}</a-button></header>
    <p v-if="state.request.value?.purpose === 'declaration'" class="source-note">{{ t('referenceHelp') }}</p>
    <template v-if="state.request.value">
      <div v-if="!state.statistics.active.value && state.request.value.purpose !== 'reference' && (state.request.value.context.scope !== 'children' || currentNavigation || state.relation.value)" class="source-related">
        <MetricRelationPath :root="state.targetType.value" :value="state.relation.value" :references="currentNavigation"
          :target="state.recipeActive.value ? state.defaultRecipe.value?.objectType : undefined" @change="state.selectRelation" />
      </div>
      <component :is="state.canChangeObject.value ? 'button' : 'div'" v-if="!state.relation.value && !state.needsTarget.value && !state.statistics.active.value && !state.choosingObject.value" class="source-object" :type="state.canChangeObject.value ? 'button' : undefined" @click="state.changeObject">
        <AIcon :type="objectIcon" /><span class="source-object__copy"><b>{{ state.object.value.name || t('chooseObject') }}</b><small>{{ state.request.value.context.scope === 'type' && state.currentMember.value ? t('relativeTypeHint',{type:state.request.value.context.label}) : state.currentMember.value ? t('currentDeviceHint') : state.canChangeObject.value ? `${objectTypeLabel} · ${t('changeObject')}` : t('boundObjectHint',{type:objectTypeLabel}) }}</small></span><AIcon v-if="state.canChangeObject.value" type="SwapOutlined" />
      </component>
      <a-button v-if="state.recipeActive.value && state.choosingObject.value" type="link" size="small" @click="state.browseSources.value=true">{{ t('chooseOtherSource') }}</a-button>
      <template v-if="state.choosingObject.value">
        <div class="source-object-query">
          <a-select :value="state.objectType.value" :aria-label="t('businessSubject')" option-label-prop="title" :dropdown-match-select-width="false" @change="state.changeObjectType(String($event))">
            <a-select-option v-for="option in objectTypes" :key="option.value" :value="option.value" :title="option.label"><SelectOption :label="option.label" :icon="option.icon" :description="option.description" /></a-select-option>
          </a-select>
        </div>
        <MetricRequestFailure v-if="state.objectTypesError.value" :message="t('objectTypesFailed')"><template #action><a-button type="link" size="small" @click="state.loadObjectTypes">{{ t('retry') }}</a-button></template></MetricRequestFailure>
        <div v-if="state.objectType.value === 'device'" class="source-scope"><a-button v-for="value in [true,false]" :key="String(value)" type="text" size="small" :class="{active:state.scoped.value === value}" @click="state.scoped.value = value">{{ t(value ? 'scope' : 'all') }}</a-button></div>
        <ObjectNavigator class="source-object-directory" :type="state.objectType.value" :value="state.objectId.value ? {type:state.objectType.value,id:state.objectId.value} : undefined" :source="state.objectSource.value" @select="state.selectObject($event.id,$event.name)">
          <template #actions><a-button v-if="(state.request.value.context.ownerId || state.request.value.context.scope === 'type') && (!state.recipeActive.value || state.defaultRecipe.value?.objectType === state.request.value.context.ownerType)" type="text" size="small" @click="state.useOwner">{{ t('scope') }}</a-button></template>
        </ObjectNavigator>
      </template>
      <MetricMemberStatistics v-else-if="state.statistics.active.value" class="source-statistics" :state="state.statistics" :scope-label="state.object.value.name" :include-children="state.includeChildren.value" />
      <template v-else>
        <p v-if="state.request.value.purpose==='reference'" class="source-note">{{ t('existingMetricHelp') }}</p>
        <a-button v-if="!state.relation.value && !state.recipeActive.value && state.request.value.purpose!=='reference' && state.suggestedSources.value.length" type="link" size="small" @click="state.showAllSources.value = !state.showAllSources.value">{{ t(state.showAllSources.value ? 'suggestedSources' : 'allSources') }}</a-button>
        <p v-if="!state.relation.value && !state.needsTarget.value && state.request.value.purpose !== 'declaration' && state.request.value.purpose !== 'reference'" class="source-note">{{ t(state.historyInput.value ? 'readingHistory' : 'readingCurrent') }}</p>
        <MetricRequestFailure v-if="state.propertyError.value" :message="t('failed')"><template #action><a-button type="link" size="small" @click="state.loadObject">{{ t('retry') }}</a-button></template></MetricRequestFailure>
        <MetricRequestFailure v-if="state.builtinError.value" :message="t('builtinFailed')"><template #action><a-button type="link" size="small" @click="state.loadBuiltins">{{ t('retry') }}</a-button></template></MetricRequestFailure>
        <MetricRequestFailure v-if="state.business.failed.value" :message="t('businessFailed')"><template #action><a-button type="link" size="small" @click="state.business.load">{{ t('retry') }}</a-button></template></MetricRequestFailure>
        <MetricRequestFailure v-if="state.metricSources.error.value" :message="t('metricsFailed')"><template #action><a-button type="link" size="small" @click="state.metricSources.load">{{ t('retry') }}</a-button></template></MetricRequestFailure>
        <div v-if="catalogLoading" class="source-note" role="status"><a-spin size="small" /> {{ t('sourceLoading') }}</div>
        <section v-if="state.recipeActive.value || singleSource" class="source-recipe">
          <span v-if="state.relation.value && !state.needsTarget.value" class="source-recipe__label">{{ t('readData') }}</span>
          <p v-if="state.method.value && (!state.method.value.valueType || state.selectedField.value)"><b>{{ state.selected.value?.name }}</b><span v-if="state.selectedField.value?.label"> / {{ state.selectedField.value.label }}</span></p>
          <button v-else-if="singleSource" type="button" class="source-object" @click="selectNode([singleSource.key])">
            <span class="source-object__copy">{{ singleSource.title }}</span><AIcon type="RightOutlined" />
          </button>
          <p v-else-if="!catalogLoading && !state.needsTarget.value" class="source-note">{{ t('defaultSourceUnavailable') }}</p>
          <a-button v-if="!singleSource && !catalogLoading" type="link" size="small" @click="state.browseSources.value=true">{{ t('chooseOtherSource') }}</a-button>
        </section>
        <NavigationTree v-else class="source-catalog" :tree-data="tree" searchable :search-placeholder="t(state.request.value.purpose==='reference' ? 'searchMetric' : 'searchData')" :search-label="t(state.request.value.purpose==='reference' ? 'searchMetric' : 'searchData')" :default-expand-depth="2" :selected-keys="selectedTreeKeys" :get-search-text="treeSearchText" @select="selectNode">
          <template #title="node">
            <SourceItemRow v-if="node.item && !node.fieldPath.length" :item="node.item" :unit="displayUnit(node.unit || node.item.methods[0].unit)" :capability="state.request.value.purpose!=='declaration' ? capabilityText(node) : undefined" :selected="selectedTreeKeys.includes(node.key)" :recommended="state.isRecommended(node.item)" :declaration="state.request.value.purpose==='declaration'" :reference="state.request.value.purpose==='reference'" />
            <a-tooltip v-else :title="node.title || t('ungrouped')" :trigger="['hover','focus']" :mouse-enter-delay="0.1"><span class="source-field-title"><span>{{ sourceNameWithoutUnit(node.title || t('ungrouped'), displayUnit(node.unit)) }}</span><small v-if="node.unit">{{ displayUnit(node.unit) }}</small></span></a-tooltip>
          </template>
          <template #empty><a-empty v-if="!catalogLoading" :description="t(state.request.value.purpose==='reference' ? 'noExistingMetrics' : 'noData')" :image-style="{height:'36px'}" /></template>
        </NavigationTree>
        <a-alert v-if="state.category.value === 'unsupported'" type="info" show-icon :message="t('unsupported')" />
        <div v-if="(state.request.value.purpose !== 'declaration' || state.method.value?.valueType?.type === 'object' || !!state.method.value?.command?.inputs?.length) && state.selected.value && state.method.value" class="source-selection" :class="{'source-selection--compact':singleSource}">
          <b v-if="!state.recipeActive.value && !singleSource">{{ state.selected.value.name }}</b>
          <a-radio-group v-if="state.selected.value.methods.length > 1" :value="state.methodKey.value" size="small" @change="state.selectMethod(state.selected.value!.methods.find(method=>method.key === $event.target.value)!)"><a-radio-button v-for="method in state.selected.value.methods" :key="method.key" :value="method.key">{{ t(method.kind === 'businessEvent' ? 'readOnReport' : 'readOnQuery') }}</a-radio-button></a-radio-group>
          <p v-if="selectedDescription" class="source-note">{{ selectedDescription }}</p>
          <p v-if="state.issue(state.method.value)" class="source-note" role="status">{{ t(state.issue(state.method.value)!) }}</p>
          <BusinessSourceOptions v-if="state.method.value.kind === 'businessEvent' || state.method.value.kind === 'businessQuery'" :state="state.business" />
          <a-checkbox v-if="state.builtins.value.find(item=>item.id === state.method.value?.id)?.supportsChildren" v-model:checked="state.includeChildren.value">{{ t('includeChildren') }}</a-checkbox>
          <p v-if="state.request.value.input.unit && state.method.value.unit && state.request.value.input.unit !== state.method.value.unit" class="source-note">{{ t('unitHint') }}</p>
        </div>
        <footer v-if="inline && state.requiresConfirmation.value"><a-button type="primary" :disabled="!state.canConfirm.value" @click="state.confirm">{{ t('confirm') }}</a-button></footer>
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useValueUnits } from '@jetlinks-web-core/hooks/useValueUnit'
import MetricRequestFailure from '../MetricRequestFailure.vue'
import { useI18n } from 'vue-i18n'
import ObjectNavigator from '@jetlinks-web-core/components/ObjectNavigator'
import NavigationTree from '@jetlinks-web-core/components/NavigationTree'
import { metricSourceFields, metricSourceMatchesInput } from '../sourceSchema'
import MetricRelationPath from './sources/MetricRelationPath.vue'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import { metricHostMessages } from './messages'
import type { MetricSourcePickerState } from './useMetricSourcePicker'
import { sourceTree, sourceTreeSelectedKey, sourceTreeSearchText, sourceMethodDescription, type SourceTreeNode } from './sources/catalog'
import MetricMemberStatistics from './MetricMemberStatistics.vue'
import BusinessSourceOptions from './sources/BusinessSourceOptions.vue'
import SourceItemRow from './sources/SourceItemRow.vue'
import { sourceNameWithoutUnit } from './sources/catalog'
const props = defineProps<{state:MetricSourcePickerState;inline?:boolean}>()
const currentNavigation = computed(()=>!props.state.historyInput.value && props.state.request.value?.scheduled !== false && props.state.request.value?.purpose !== 'declaration')
const {t}=useI18n({useScope:'local',messages:metricHostMessages})
const units=useValueUnits()
const displayUnit=(unit:unknown)=>{ if(typeof unit!=='string')return ''; void units.load(); return units.format(unit) }
const objectIcons:Record<string,string>={device:'DesktopOutlined',product:'AppstoreOutlined',member:'ClusterOutlined',space:'EnvironmentOutlined',deviceGroup:'FolderOutlined'}
const objectTypes = computed(()=>{
  const options=new Map(['device','product'].map(id=>[id,{value:id,label:t(id),icon:objectIcons[id],description:t(`${id}SourceHint`)}]))
  for (const type of props.state.objectTypes.value) options.set(type.id,{value:type.id,label:type.name,icon:type.icon || objectIcons[type.id] || 'DeploymentUnitOutlined',description:options.get(type.id)?.description || type.description || t('sourceObjectHint')})
  if(props.state.recipeActive.value){
    const type=props.state.defaultRecipe.value!.objectType
    return [options.get(type) || {value:type,label:type,icon:'DeploymentUnitOutlined',description:t('sourceObjectHint')}]
  }
  return [...options.values()]
})
const objectTypeLabel = computed(()=>objectTypes.value.find(item=>item.value === props.state.objectType.value)?.label || props.state.objectType.value)
const objectIcon = computed(()=>objectTypes.value.find(item=>item.value === props.state.objectType.value)?.icon || objectIcons[props.state.objectType.value] || 'DeploymentUnitOutlined')
const selectedDescription=computed(()=>sourceMethodDescription(props.state.method.value))
const catalogLoading=computed(()=>props.state.propertyLoading.value || props.state.builtinLoading.value || props.state.business.loading.value || props.state.metricSources.loading.value)
const tree=computed(()=>sourceTree(props.state.groups.value,schema=>props.state.request.value?.purpose==='declaration' || !!props.state.request.value && metricSourceMatchesInput(props.state.request.value.input,{valueType:schema})))
const selectedTreeKeys=computed(()=>{
  const key=sourceTreeSelectedKey(tree.value,props.state.selectedKey.value,props.state.valuePath.value)
  return key ? [key] : []
})
// 只折叠关联目录里唯一可选的完整数据项。字段树和多项选择保持原有导航。
const singleSource=computed(()=>{
  if(!props.state.relation.value || catalogLoading.value || tree.value.length!==1)return
  const root=tree.value[0]
  const node=root.item ? root : root.children?.length===1 ? root.children[0] : undefined
  if(node?.selectable && !node.children?.length && (!props.state.method.value || selectedTreeKeys.value.includes(node.key)))return node
})
const treeSearchText=sourceTreeSearchText
function capabilityText(node:SourceTreeNode) {
  return [...new Set(node.item?.methods.flatMap(method=>method.capabilities))].map(value=>t(`capability_${value}`)).join(' · ')
}
function selectNode(keys:(string | number)[]) {
  function find(nodes:SourceTreeNode[]):SourceTreeNode | undefined {
    for(const node of nodes){if(node.key===keys[0])return node;const child=node.children && find(node.children);if(child)return child}
  }
  const node=find(tree.value)
  if(!node?.selectable || !node.item)return
  const available=node.item.methods.filter(method=>!props.state.issue(method) && (!method.valueType ? !node.fieldPath?.length
    : metricSourceFields(method.valueType).some(field=>JSON.stringify(field.path)===JSON.stringify(node.fieldPath || [])
      && (props.state.request.value?.purpose==='declaration' || !!props.state.request.value && metricSourceMatchesInput(props.state.request.value.input,field)))))
  const method=available.find(method=>method.key===props.state.methodKey.value) || available[0]
  if(method)props.state.chooseMethod(method,node.fieldPath)
}
</script>
<style scoped>
.metric-source-fields { display:flex; flex-direction:column; gap:10px; min-width:0; color:var(--ink-2); font-size:12px }
.metric-source-fields header { display:flex; align-items:center; justify-content:space-between; gap:8px }
.source-object { display:flex; align-items:center; gap:8px; width:100%; min-width:0; padding:8px 10px; border:1px solid var(--line); border-radius:var(--r-2,6px); background:var(--bg-sunken); color:inherit; text-align:left; cursor:pointer }
.source-object__copy { flex:1; min-width:0 }.source-object b,.source-object small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.source-object:not(button) { cursor:default }.source-object b { font-size:13px; font-weight:500 }
.source-object small,.source-note { color:var(--ink-3); line-height:1.5 }.source-note { margin:0 }
.source-related,.source-object-query,.source-scope { display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0 }
.source-scope .active { color:var(--accent) }.source-object-query :deep(.ant-select) { min-width:132px }
.source-recipe { display:flex; align-items:center; flex-wrap:wrap; gap:4px; justify-content:space-between }
.source-recipe__label { flex-basis:100%; font-weight:500 }
.source-recipe p { margin:0; min-width:0; overflow-wrap:anywhere }
.source-recipe__label+p { font-size:14px; color:var(--ink-1) }
.source-recipe .source-object { font-size:14px; text-align:start }
.source-recipe .source-object__copy { overflow-wrap:anywhere }
.source-recipe .ant-btn-link { padding:0; height:auto; font-size:inherit }
.source-catalog,.source-object-directory { min-height:160px; height:360px; flex:1 }
.source-catalog :deep(.navigation-tree__main) { min-width:0 }.source-catalog :deep(.navigation-tree__label) { display:block; flex:1; width:100%; min-width:0 }
.metric-source-fields--inline { height:100%; min-height:0; overflow:auto }.metric-source-fields--inline>* { flex:none }
.metric-source-fields--inline>.source-catalog,.metric-source-fields--inline>.source-object-directory,.metric-source-fields--inline>.source-statistics { flex:1; min-height:0; height:auto }
.metric-source-fields--inline>.source-statistics { overflow:auto }
.source-selection { display:grid; gap:8px; border-top:1px solid var(--line); padding-top:10px; min-width:0 }.source-selection>b { font-weight:500 }
.source-selection--compact { border:0; padding-top:0 }
.source-field-title { display:flex; align-items:center; gap:8px; min-width:0; width:100%; overflow:hidden; white-space:nowrap }.source-field-title > span { min-width:0; overflow:hidden; text-overflow:ellipsis }.source-field-title > small { flex:none; max-width:8rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--ink-3); font-size:12px }
footer { display:flex; justify-content:flex-end }
</style>
