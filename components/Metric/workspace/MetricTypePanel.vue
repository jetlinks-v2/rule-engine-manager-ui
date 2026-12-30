<template>
  <section class="metric-type-panel">
    <MetricPanelHeader inset><template #identity><slot name="object-heading" /><h3>{{ t('allMetrics',{type:work.typeLabel.value}) }}</h3></template></MetricPanelHeader>
    <a-alert v-if="sourceError" type="error" show-icon :message="common('sourcePickerUnavailable')" :description="sourceError" />
    <a-alert v-if="initialTemplate" type="info" show-icon :message="t('pendingTemplateHint')" />
    <MetricTypeResults ref="results" :type="provider.ownerType" :scope-key="scopeKey" :pick-source="binding?.pickSource" @open-object="emit('openObject',$event)" @configuration="inspectResult">
      <template v-if="context.editable" #toolbar-end>
        <a-button type="text" @click="configurationOpen=true"><AIcon type="SettingOutlined" />{{ t('manageConfigurations') }}</a-button>
        <a-button @click="batchOpen=true"><AIcon type="AppstoreAddOutlined" />{{ common('batchConfigure') }}</a-button>
        <a-dropdown :trigger="['click']" placement="bottomRight"><a-button type="primary"><AIcon type="PlusOutlined" />{{ common('add') }}<AIcon type="DownOutlined" /></a-button><template #overlay><a-menu class="metric-type-panel__create" @click="add(String($event.key))"><a-menu-item v-if="work.supportsType.value" key="type"><SelectOption icon="GlobalOutlined" :label="t('configureAll',{type:work.typeLabel.value})" :description="t('configuration.typeHint',{type:work.typeLabel.value})" /></a-menu-item><a-menu-item key="single"><SelectOption icon="EnvironmentOutlined" :label="t('configureOne',{type:work.typeLabel.value})" :description="t('chooseOneDescription',{type:work.typeLabel.value})" /></a-menu-item></a-menu></template></a-dropdown>
      </template>
    </MetricTypeResults>
    <JlDrawerShell :open="configurationOpen" :title="t('manageConfigurations')" :sub="t('allMetrics',{type:work.typeLabel.value})" :width="1080" @update:open="!$event && dismissConfigurations()">
    <MetricPanel v-if="configurationOpen" ref="panel" :key="queryVersion" class="is-fill metric-type-panel__configurations" :context="context" :api="api" :stream="{loading:feed.loading.value,hasMore:feed.hasMore.value,error:feed.error.value ? errorText(feed.error.value) : undefined}" :can-manage-configuration="canEdit" :configuration-context="configurationContext" :pick-source="binding?.pickSource" :initial-template="applyingTemplate" hide-identity hide-add @apply-started="applyStarted" @load-more="loadMore">
      <template #toolbar-start><a-input-search v-model:value="work.keyword.value" class="metric-panel__search" allow-clear :placeholder="common('searchMetrics')" :aria-label="common('searchMetrics')" @search="search" /></template>
      <template #card-context="{configuration}"><div class="metric-type-panel__scope"><AIcon :type="configuration.scope==='type' ? 'GlobalOutlined' : configuration.scope==='children' ? 'ClusterOutlined' : 'EnvironmentOutlined'" /><span :title="scopeLabel(configuration)">{{ scopeLabel(configuration) }}</span></div></template>
      <template #scope-content="{configuration}"><div class="metric-type-panel__range"><a-badge :status="configuration.state==='enabled' ? 'success' : 'default'" :text="t(configuration.state)" /><a-button type="link" size="small" @click="inspect(configuration)">{{ t('viewObjectResults') }}<AIcon type="RightOutlined" /></a-button></div></template>
      <template #card-actions="{configuration}"><a-menu-item v-if="!['children','type'].includes(configuration.scope || '')" key="configuration-source" @click="configurationDetail?.inspect(configuration,configurationContext(configuration))"><template #icon><AIcon type="BranchesOutlined" /></template>{{ common('configurationSource') }}</a-menu-item><a-menu-item v-else key="objects" @click="inspect(configuration)"><template #icon><AIcon type="UnorderedListOutlined" /></template>{{ t('viewObjectResults') }}</a-menu-item></template>
    </MetricPanel>
    </JlDrawerShell>
    <MetricObjectConfiguration ref="configurationDetail" :type-label="work.typeLabel.value" @changed="refreshAll" />
    <JlDrawerShell :open="batchOpen" :title="common('batchConfigure')" fullscreen hide-head @update:open="!$event && dismissBatch()"><MetricBatchWorkspace v-if="batchOpen" ref="batch" :context="batchContext" :provider="provider" @close="batchOpen=false;refreshAll()" @changed="refreshAll" /></JlDrawerShell>
    <JlDrawerShell :open="!!inspected" :title="inspected?.name || t('viewObjectResults')" :sub="inspected && scopeLabel(inspected)" :width="920" @update:open="!$event && closeMembers()">
      <MetricCollection v-if="inspected?.scope==='children'" :context="configurationContext(inspected)" :scope="{memberType:inspected.targetType,label:typeName(inspected.targetType),icon:provider.icon || 'AppstoreOutlined'}" :selection="{templateId:inspected.templateId}" />
      <section v-else-if="inspected" class="metric-type-panel__members">
        <a-input-search v-model:value="memberKeyword" allow-clear :placeholder="t('searchObjects',{type:typeName(inspected.targetType)})" @search="searchMembers" />
        <MetricRequestFailure v-if="memberError" :description="memberError"><template #action><a-button type="link" size="small" @click="loadMembers">{{ t('retry') }}</a-button></template></MetricRequestFailure>
        <a-table :data-source="members.data" :loading="memberLoading" :pagination="false" row-key="id" size="middle" :columns="memberColumns">
          <template #bodyCell="{column,record}"><a-button v-if="column.key==='name'" type="link" @click="emit('openObject',{ownerType:inspected.targetType,ownerId:record.id})">{{ record.name }}</a-button><span v-else>{{ statusLabel(record) }}</span></template>
          <template #emptyText><a-empty :description="t('noRows',{type:typeName(inspected.targetType)})" /></template>
        </a-table>
        <footer class="metric-type-panel__footer"><span>{{ members.total==null ? t('page',{page:memberPage+1}) : t('totalObjects',{count:members.total,type:typeName(inspected.targetType)}) }}</span><a-space><a-button size="small" :disabled="!memberPage || memberLoading" @click="turnMembers(false)">{{ t('previous') }}</a-button><a-button size="small" :disabled="!members.nextCursor || memberLoading" @click="turnMembers(true)">{{ t('next') }}</a-button></a-space></footer>
      </section>
    </JlDrawerShell>
    <component :is="binding.host" v-if="binding?.host" />
  </section>
</template>
<script setup lang="ts">
import MetricRequestFailure from '../MetricRequestFailure.vue'
import { computed, defineAsyncComponent, nextTick, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import MetricPanel from '../MetricPanel.vue'
import MetricPanelHeader from '../MetricPanelHeader.vue'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import MetricCollection from '../collection/MetricCollection.vue'
import MetricObjectConfiguration from '../configuration/MetricObjectConfiguration.vue'
import { metricMessages } from '../messages'
import { configurationMessages } from '../configuration/messages'
import { typePanelMessages } from './typePanelMessages'
import { useMetricTypePanel } from './useMetricTypePanel'
import MetricTypeResults from './MetricTypeResults.vue'
import type { MetricResultCard } from '../useMetricResultCards'
import { errorText } from '../service'
import type { MetricConfig, MetricDimensionProvider, MetricWorkspaceSelection, MetricTemplateReference } from '../types'
import type { MetricObjectType } from '../readApi'
import type { ConfigurationRow } from '../configuration/api'
const MetricBatchWorkspace=defineAsyncComponent(()=>import('../batch/MetricBatchWorkspace.vue'))
const props=defineProps<{types:MetricObjectType[];provider:MetricDimensionProvider;providers:MetricDimensionProvider[];editable:boolean;scopeKey:string;initialTemplate?:MetricTemplateReference}>()
const emit=defineEmits<{openObject:[value:MetricWorkspaceSelection];applyStarted:[];chooseObject:[]}>()
const composer=useI18n({useScope:'local',messages:typePanelMessages})
for(const [language,messages] of Object.entries(metricMessages))composer.mergeLocaleMessage(language,{metric:messages})
for(const [language,messages] of Object.entries(configurationMessages))composer.mergeLocaleMessage(language,{configuration:messages})
const {t}=composer
const common=(key:string,values:Record<string,unknown>={})=>t(`metric.${key}`,values)
const {work,feed,keyword,api,context,batchContext,canEdit,configurationContext,binding,sourceError,inspected,members,memberLoading,memberError,memberPage,memberKeyword,inspect,closeMembers,loadMembers,searchMembers,turnMembers}=useMetricTypePanel(toRef(props,'types'),toRef(props,'provider'),toRef(props,'providers'),toRef(props,'editable'),toRef(props,'scopeKey'))
const panel=ref<InstanceType<typeof MetricPanel>>(),batch=ref<InstanceType<typeof MetricBatchWorkspace>>(),batchOpen=ref(false)
const configurationDetail=ref<InstanceType<typeof MetricObjectConfiguration>>()
const results=ref<InstanceType<typeof MetricTypeResults>>(),configurationOpen=ref(false)
const queryVersion=ref(0)
const applyingTemplate=ref<MetricTemplateReference>()
const typeName=(type:string)=>{const item=props.types.find(item=>item.id===type);return item?.i18nName || item?.name || type}
const scopeLabel=(config:MetricConfig)=>config.scope==='type' ? t('allType',{type:typeName(config.targetType)}) : config.scope==='children' ? t('childrenOf',{name:work.ownerName(config),type:typeName(config.targetType)}) : work.ownerName(config)
const memberColumns=computed(()=>[{key:'name',title:t('object'),dataIndex:'name'},{key:'status',title:t('configurationStatus')}])
const statusLabel=(row:{cells?:ConfigurationRow["cells"]})=>t(row.cells?.[0]?.restricted ? 'configuration.restricted' : `configuration.${row.cells?.[0]?.status || 'missing'}`)
async function add(scope:string){if(scope==='type' && work.supportsType.value){configurationOpen.value=true;await nextTick();if(props.initialTemplate)applyingTemplate.value={...props.initialTemplate};else panel.value?.create()}else if(scope==='single')emit('chooseObject')}
function inspectResult(card:MetricResultCard){const target=card.links[0].reference;if(card.config && target)void configurationDetail.value?.inspect(card.config,{ownerType:target.targetType,ownerId:target.targetId,targetType:target.targetType,targetId:target.targetId,label:card.source,editable:props.editable && (props.provider.canEdit?.({ownerId:target.targetId,label:card.source || ''}) ?? true),preferenceScope:props.scopeKey})}
function refreshAll(){void panel.value?.refresh();void results.value?.refresh()}
async function dismissConfigurations(){if(panel.value && !await panel.value.canLeave())return;configurationOpen.value=false;applyingTemplate.value=undefined;void results.value?.refresh()}
function applyStarted(){applyingTemplate.value=undefined;emit('applyStarted')}
async function search(){if(!await panel.value?.canLeave())return;keyword.value=work.keyword.value.trim();queryVersion.value++}
async function loadMore(){if(await feed.append())await panel.value?.refresh()}
async function dismissBatch(){if(await batch.value?.canLeave()){batchOpen.value=false;refreshAll()}}
defineExpose({async canLeave(){if(batchOpen.value && !await batch.value?.canLeave())return false;if(!await configurationDetail.value?.canLeave())return false;if(panel.value && !await panel.value.canLeave())return false;batchOpen.value=false;configurationOpen.value=false;closeMembers();return true}})
</script>
<style scoped>
.metric-type-panel{display:flex;flex:1;flex-direction:column;min-height:0;overflow:hidden;background:var(--bg-panel)}
.metric-type-panel__create{max-width:min(360px,calc(100vw - 32px))}
.metric-type-panel__configurations{min-height:60vh}
.metric-type-panel__scope{display:flex;align-items:center;gap:6px;padding:0 16px 8px;color:var(--ink-3);font-size:12px}.metric-type-panel__scope span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.metric-type-panel__range{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;padding:8px 16px;border-top:1px solid var(--line);font-size:12px}.metric-type-panel__range>.ant-btn{height:auto;padding:0;white-space:normal;text-align:left}
.metric-type-panel__footer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 20px;border-top:1px solid var(--line);color:var(--ink-3);font-size:12px}.metric-type-panel__members{display:flex;flex-direction:column;gap:16px;min-width:0}.metric-type-panel__members .ant-btn-link{padding:0;height:auto;max-width:100%;white-space:normal;text-align:left;overflow-wrap:anywhere}
</style>
