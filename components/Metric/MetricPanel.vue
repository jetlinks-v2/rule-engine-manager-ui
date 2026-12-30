<template>
  <div class="metric-panel" :class="{ 'metric-panel--device-detail': context.cardPresentation === 'device-detail' }">
    <MetricPanelHeader v-if="!hideIdentity"><template #identity><slot name="object-heading"><span class="metric-panel__object-icon"><AIcon type="DashboardOutlined" /></span><h3 :title="context.label">{{ context.label || t('title') }}</h3></slot><slot name="object-actions" /></template></MetricPanelHeader>
    <div v-if="configurations.length || suppressEmpty || $slots['toolbar-start']" class="metric-panel__tools" :class="{'has-tools-start':!!$slots['toolbar-start'],'has-tools-end':!!$slots['toolbar-end'],'is-inline-toolbar':inlineToolbar}">
      <div v-if="inlineToolbar" class="metric-panel__filters">
        <slot name="toolbar-start"><div v-if="!hideAdd" class="metric-panel__section-title">{{ t('currentResults') }} <small>{{ t('metricCount', { count: configurations.length }) }}</small></div></slot>
        <MetricTimeRange v-model:range="trends.range.value" v-model:custom-range="trends.customRange.value" compact hide-label :presets="timeRangePresets" />
        <div class="metric-panel__updates">
          <MetricRefreshInterval v-if="configurations.length" v-model:value="refreshInterval" />
          <a-button type="text" size="small" :aria-label="t('refresh')" :title="t('refresh')" :loading="loading" @click="refreshAll"><AIcon type="ReloadOutlined" /></a-button>
        </div>
      </div>
      <slot v-else name="toolbar-start"><div v-if="!hideAdd" class="metric-panel__section-title">{{ t('currentResults') }} <small>{{ t('metricCount', { count: configurations.length }) }}</small></div></slot>
      <div v-if="!inlineToolbar" class="metric-panel__time">
        <MetricTimeRange v-model:range="trends.range.value" v-model:custom-range="trends.customRange.value" :hide-label="!!$slots['toolbar-start']" :compact="!!$slots['toolbar-start']" />
        <div class="metric-panel__updates">
          <MetricRefreshInterval v-if="configurations.length" v-model:value="refreshInterval" />
          <a-button type="text" size="small" :aria-label="t('refresh')" :title="t('refresh')" :loading="loading" @click="refreshAll"><AIcon type="ReloadOutlined" /></a-button>
        </div>
        <a-button v-if="context.editable && !hideAdd" type="primary" size="small" @click="openEditor()"><AIcon type="PlusOutlined" /> {{ t('add') }}</a-button>
      </div>
      <div v-if="$slots['toolbar-end']" class="metric-panel__toolbar-end"><slot name="toolbar-end" /></div>
    </div>
    <div ref="viewport" class="metric-panel__data">
    <MetricRequestFailure v-if="actionError" :message="t('actionFailed')" :description="actionError" />
    <template v-if="loading && !configurations.length">
      <MetricCardsSkeleton v-if="inlineToolbar" />
      <a-skeleton v-else active :paragraph="{rows:4}" />
    </template>
    <template v-else>
      <template v-if="!configurations.length && !error && !suppressEmpty"><slot name="empty">
        <a-empty class="metric-panel__empty" :image="hideAdd ? Empty.PRESENTED_IMAGE_SIMPLE : undefined" :description="t('noMetrics')">
          <a-button v-if="context.editable && !hideAdd" type="primary" @click="openEditor()">{{ t('add') }}</a-button>
        </a-empty>
      </slot></template>
      <div v-else class="metric-panel__grid">
        <MetricCardShell v-for="card in matchingCards" :key="card.reference.configId" :title="configName(card.config)"
          :icon="metricConfigurationIcon(templates[card.reference.configId], card.config)" class="metric-panel__group" :data-metric-config="card.config.id" :aria-busy="busyId===card.config.id"
          :class="{ 'is-dragging':drag.moving.value===card.config.id,
            'is-order-before':drag.destination.value?.id===card.config.id && !drag.destination.value?.after,
            'is-order-after':drag.destination.value?.id===card.config.id && drag.destination.value?.after,
            'is-order-horizontal':drag.destination.value?.id===card.config.id && drag.destination.value?.horizontal,
            'is-selected': reference?.configId === card.reference.configId, 'is-stopped': card.config.state === 'disabled',
            'is-boolean': typeof outputs[card.reference.configId]?.[card.reference.outputId]?.value === 'boolean' || card.output.valueType === 'boolean' }">
        <template #drag><button v-if="canOrder(card.config)" type="button" class="metric-order-handle" :class="{'is-saving':busyId===card.config.id && busyAction==='order'}" :aria-label="t('dragMetric')" :title="t('dragMetric')" :aria-busy="busyId===card.config.id && busyAction==='order'" :disabled="!!busyId" @pointerdown="drag.start(card.config,$event)" @pointermove="drag.move" @pointerup="drag.finish" @pointercancel="drag.cancel" @lostpointercapture="drag.cancel" @keydown.up.prevent="moveCard(card.config,-1)" @keydown.down.prevent="moveCard(card.config,1)"><AIcon :type="busyId===card.config.id && busyAction==='order' ? 'LoadingOutlined' : 'HolderOutlined'" :spin="busyId===card.config.id && busyAction==='order'" /></button></template>
        <template #actions>
          <a-button v-if="!scopeDefinition(card.config) && canRetryCard(card.reference.configId)" type="text" size="small" :loading="cardRetrying(card.reference.configId)" :title="t('retry')" :aria-label="t('retry')" @click="retryReading(card.reference.configId)">
            <template #icon><AIcon type="SyncOutlined" /></template>
          </a-button>
          <TemplateFormulaDisplay v-if="cardFormulas[card.reference.configId] && !scopeDefinition(card.config)" :template="templates[card.reference.configId]" :rule="cardFormulas[card.reference.configId].rule" :expression="cardFormulas[card.reference.configId].expression" summary>
            <template #trigger><a-button type="text" size="small" class="metric-panel__formula" :aria-label="t('formula')" :title="t('formula')">ƒx</a-button></template>
          </TemplateFormulaDisplay>
          <span v-if="context.scope !== 'type' && !canManage(card.config) && ['children','type'].includes(card.config.scope || '')" class="metric-panel__inherited" :title="t('scopeManaged')"><AIcon type="LinkOutlined" />{{ t('inherited') }}</span>
          <MetricStar :featured="metricFeatured(card.config)" :editable="canFeature(card.config)" :busy="busyId===card.config.id && busyAction==='featured'" :disabled="!!busyId" @toggle="setFeatured(card.config)" />
          <MetricConfigActions v-if="canManage(card.config) || $slots['card-actions']" class="metric-panel__actions" :configuration="card.config" :editable="canManage(card.config)" :busy="busyId===card.config.id && busyAction==='config'" :disabled="!!busyId" @edit="openEditor(card.config)" @toggle="toggleConfig(card.config)" @remove="confirmRemove(card.config)">
            <template #extra>
              <slot name="card-actions" :configuration="card.config" :template="templates[card.reference.configId]" />
            </template>
          </MetricConfigActions>
        </template>
        <slot name="card-context" :configuration="card.config" />
        <slot v-if="scopeDefinition(card.config)" name="scope-content" :configuration="card.config" :template="templates[card.reference.configId]"><MetricScopeSummary :ref="element => setScopeElement(card.reference.configId, element)" :state="scopeOverview.state(card.config)" @refresh="scopeOverview.refresh" @inspect="emit('inspectScope', { memberType:card.config.targetType || context.inheritance?.targetType || '', templateId:card.config.templateId, group:$event })" /></slot>
        <div v-else-if="!templates[card.reference.configId]" class="metric-panel__placeholder" aria-busy="true">
          <MetricReadingSkeleton v-if="inlineToolbar" />
          <a-skeleton v-else active :title="false" :paragraph="{ rows: 3 }" />
        </div>
        <div v-else class="metric-panel__primary" :class="{ 'is-stopped': card.config.state === 'disabled' }" @click="inspectCard(card.reference, $event)">
          <button type="button"
            :ref="element => setPrimaryElement(card.reference, element)"
            class="metric-panel__card"
            :aria-label="configName(card.config)"
            :disabled="cardReadBlocked(card.reference.configId)"
            :aria-pressed="reference?.configId === card.reference.configId && reference?.outputId === card.reference.outputId"
            aria-haspopup="dialog" @click="inspectCard(card.reference)" />
          <div v-if="cardReadBlocked(card.reference.configId)" class="metric-panel__unavailable">
            <strong>—</strong><a-tag>{{ t(error || latestErrors[card.reference.configId] ? 'readFailed' : 'noAccess') }}</a-tag>
            <small v-if="latestErrors[card.reference.configId]">{{ latestErrors[card.reference.configId] }}</small>
          </div>
          <MetricCardContent v-else :workspace="inlineToolbar" :context="configurationContext ? configurationContext(card.config) : context" :configuration="card.config" :template="templates[card.reference.configId]" :output="card.output" :device-detail="context.cardPresentation === 'device-detail'" :value="outputs[card.reference.configId]?.[card.reference.outputId]" :runtime="runtimes[card.reference.configId]" :related-results="outputs[card.reference.configId]" :result-facts="metricResultFacts(templates[card.reference.configId], outputs[card.reference.configId])">
            <template #result-action><MetricCardResultButton :action="resultAction(card.reference)" :output-name="metricOutputName(card.output, templates[card.reference.configId])" /></template>
          </MetricCardContent>
        </div>
        <template v-if="templates[card.reference.configId] && !scopeDefinition(card.config)" #footer>
        <div class="metric-panel__secondary-outputs" :class="{ 'is-link': card.config.state === 'disabled' || !card.secondary.length }">
          <div v-for="secondary in card.config.state === 'disabled' ? [] : card.secondary" :key="secondary.reference.outputId" class="metric-panel__secondary-cell"
            :class="{ 'is-score':secondary.output.metricKind === 'score' || secondary.output.options?.readAggregation?.semantic === 'score' }" @click="inspectCard(secondary.reference, $event)">
            <button type="button" class="metric-panel__secondary"
              :aria-label="metricOutputName(secondary.output, templates[card.reference.configId]) || t('unnamedOutput')"
              :ref="element => setCardElement(secondary.reference, element)"
              :disabled="cardReadBlocked(card.reference.configId)"
              :aria-pressed="reference?.configId === secondary.reference.configId && reference?.outputId === secondary.reference.outputId"
              aria-haspopup="dialog" @click="inspectCard(secondary.reference)" />
            <MetricOutputLabel :label="metricOutputName(secondary.output, templates[card.reference.configId]) || t('unnamedOutput')" :hint="secondaryReadings.get(secondary.reference.configId)?.get(secondary.reference.outputId)?.hint" />
            <span v-if="cardReadBlocked(card.reference.configId)">— <a-tag>{{ t(error || latestErrors[card.reference.configId] ? 'readFailed' : 'noAccess') }}</a-tag></span>
            <MetricValueView v-else :value="outputs[card.reference.configId]?.[secondary.reference.outputId]" :card-detail="secondaryReadings.get(secondary.reference.configId)?.get(secondary.reference.outputId)?.detail" :card-detail-color="secondaryReadings.get(secondary.reference.configId)?.get(secondary.reference.outputId)?.detailColor" :result-facts="metricResultFacts(templates[card.reference.configId], outputs[card.reference.configId])" :template="templates[card.reference.configId]" :output="secondary.output" :unit="secondary.output.unit" :current-source="{ context: configurationContext ? configurationContext(card.config) : context, configuration: card.config }" :settings="card.settings" :disabled="card.config.state === 'disabled'" hide-quality inline>
              <template #result-action><MetricCardResultButton :action="resultAction(secondary.reference)" :output-name="metricOutputName(secondary.output, templates[card.reference.configId])" /></template>
            </MetricValueView>
          </div>
          <button v-if="card.config.state === 'disabled' || !card.secondary.length" type="button" class="metric-panel__details" :disabled="inaccessibleIds.includes(card.reference.configId) || !!error || !!latestErrors[card.reference.configId]" @click="select(card.reference.configId, card.reference.outputId)">{{ t(tracksStateIntervals(templates[card.reference.configId], card.reference.outputId) ? 'viewRecords' : 'viewTrend') }}<AIcon type="RightOutlined" /></button>
        </div>
        </template>
        </MetricCardShell>
        <MetricRequestFailure v-for="config in matchingConfigurations.filter(item => item.id && itemErrors[item.id])" :key="config.id" class="metric-panel__failure"
          show-status :message="configName(config) + ' · ' + t('missingTemplate')" :description="itemErrors[config.id!]">
          <template v-if="canManage(config)" #action><a-space><a-button size="small" :aria-label="t('edit')" :title="t('edit')" @click="openEditor(config)"><AIcon type="EditOutlined" /></a-button><a-button danger size="small" :loading="busyId === config.id" @click="confirmRemove(config)">{{ t('deleteMetric') }}</a-button></a-space></template>
        </MetricRequestFailure>
      </div>
    </template>
    <slot :references="visibleReferences" :matched-count="matchingConfigurations.length" :loading="loading" />
    <MetricStreamTail v-if="stream && configurations.length" :viewport="viewport" :state="{...stream,count:configurations.length,blocked:loading || !!error}" @load-more="emit('loadMore')" />
    </div>
    <JlDrawerShell :open="editorOpen || !!reference" :title="editorOpen ? (editing ? t('edit') : t('add')) : selected && configName(selected) || t('unnamedOutput')"
      :sub="editorOpen ? undefined : selected && configName(selected)" :width="860" :fullscreen="editorOpen" :hide-head="editorOpen" :class="{ 'metric-panel__editor-shell':editorOpen, 'metric-panel__detail-shell':!editorOpen }" :icon="editorOpen ? 'SettingOutlined' : 'LineChartOutlined'" @update:open="!$event && requestDismiss()" @after-open-change="restoreCardFocus">
      <template #head><div class="metric-panel__drawer-title"><b>{{ editorOpen ? (editing ? t('edit') : t('add')) : selected && configName(selected) || t('unnamedOutput') }}</b><a-button v-if="!editorOpen && selected && canManage(selected)" type="text" size="small" :aria-label="t('edit')" :title="t('edit')" @click="openEditor(selected)"><AIcon type="EditOutlined" /></a-button></div><p v-if="!editorOpen" class="metric-panel__drawer-subtitle">{{ resultContext.label }}</p></template>
      <template v-if="!editorOpen && reference" #head-extra>
        <a-space>
          <a-button v-if="selected && canManage(selected) && selected.state === 'enabled' && runtimes[selectedId]?.state === 'failed'" size="small" :loading="busyId === selected.id" @click="setEnabled(selected, true)">{{ t('retryLoad') }}</a-button>
          <a-button v-if="error || latestErrors[selectedId]" size="small" @click="refreshAll">{{ t('retry') }}</a-button>
          <a-button v-if="detailLinkLabel" type="text" size="small" @click="openDetailLink">{{ detailLinkLabel }}</a-button>
          <MetricConfigActions v-if="selected && canManage(selected)" :configuration="selected" :busy="busyId===selected.id && busyAction==='config'" :disabled="!!busyId" @edit="openEditor(selected)" @toggle="toggleConfig(selected)" @remove="confirmRemove(selected)" />
        </a-space>
      </template>
      <MetricConfigEditor v-if="editorOpen" ref="configEditor" :context="editorContext" :configuration="editing" :initial-template="!editing ? applyingTemplate : undefined" :pick-source="pickSource" @saved="saved" @cancel="closeDrawer" />
      <template v-else-if="reference">
        <MetricResult :key="metricResultKey(selected, reference.outputId)" :reference="reference" :latest="selectedLatest" :output="selectedOutput" :context="resultContext" :template="templates[selectedId]" @select-output="select(reference.configId, $event)" @edit-source="editSource" />
      </template>
    </JlDrawerShell>
  </div>
</template>
<script setup lang="ts">
import MetricRequestFailure from './MetricRequestFailure.vue'
import { computed, nextTick, provide, ref, toRef, watch, type ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { Empty, Modal } from 'ant-design-vue'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import MetricRefreshInterval from './MetricRefreshInterval.vue'
import MetricConfigEditor from './MetricConfigEditor.vue'
import MetricResult from './MetricResult.vue'
import MetricCardResultButton from './MetricCardResultButton.vue'
import MetricOutputLabel from './MetricOutputLabel.vue'
import { resolveMetricCardResultAction } from './cardResultAction'
import MetricTimeRange from './MetricTimeRange.vue'
import MetricPanelHeader from './MetricPanelHeader.vue'
import MetricReadingSkeleton from './workspace/MetricReadingSkeleton.vue'
import MetricCardsSkeleton from './workspace/MetricCardsSkeleton.vue'
import MetricStreamTail from './MetricStreamTail.vue'
import MetricConfigActions from './MetricConfigActions.vue'
import MetricCardContent from './extensions/MetricCardContent.vue'
import MetricCardShell from './MetricCardShell.vue'
import MetricStar from './MetricStar.vue'
import {metricFeatured,moveMetric} from './featured'
import {useMetricCardDrag} from './useMetricCardDrag'
import TemplateFormulaDisplay from './template/formula/TemplateFormulaDisplay.vue'
import { ruleExpression, type TemplateRule } from './template/designer'
import MetricScopeSummary from './collection/MetricScopeSummary.vue'
import { useMetricScopeOverview } from './collection/useMetricScopeOverview'
import MetricValueView from './MetricValue.vue'
import { metricCardReading, metricResultFacts } from './resultSummary'
import { useMetricPanel } from './useMetricPanel'
import { metricApi } from './api'
import { useMetricReadNotification } from './useMetricReadNotification'
import { metricHistoryKey, metricTrendTarget, useMetricTrends } from './useMetricTrends'
import { tracksStateIntervals } from './stateIntervals'
import { metricConfigurationIcon } from './extensions/presentationSettings'
import { metricCalculatorsKey, metricAggregationsKey } from './calculatorContext'
import { metricSourcePickerKey } from './useMetricSourceTemplate'
import { useMetricCalculators, useMetricAggregations } from './useMetricCalculators'
import { metricResultKey, metricDataTarget } from './service'
import { metricOutputName, matchesMetricSearch } from './presentation'
import { localizedTemplate } from './template/text'
import { metricMessages } from './messages'
import { configurationMessages } from './configuration/messages'
import { useTypeActivation } from './configuration/useTypeActivation'
import type { MetricApi, MetricAlarmReference, MetricTemplateReference, MetricConfig, MetricContext, MetricReference, MetricSourcePicker } from './types'
const props = defineProps<{ context: MetricContext; keyword?:string; api?:MetricApi; stream?:{loading:boolean;hasMore:boolean;error?:string}; canManageConfiguration?:(config:MetricConfig)=>boolean; configurationContext?:(config:MetricConfig)=>MetricContext; pickSource?: MetricSourcePicker; initialReference?: MetricReference; initialTemplate?:MetricTemplateReference; detailLinkLabel?: string; hideIdentity?: boolean; hideAdd?:boolean; suppressEmpty?:boolean; linkedReadError?:string; inlineToolbar?:boolean; timeRangePresets?:('hour'|'day'|'week'|'month'|'year')[] }>()
const emit = defineEmits<{ (event:'loadMore'):void; (event:'applyStarted'):void; (event:'refresh'):void; (event: 'openDetailLink', reference: MetricAlarmReference): void; (event:'inspectScope', selection:{memberType:string;templateId:string;group?:string}):void }>()
const configEditor = ref<InstanceType<typeof MetricConfigEditor>>()
async function requestDismiss() { if (!editorOpen.value || await configEditor.value?.canLeave()) dismissDrawer() }
const composer = useI18n({ useScope: 'local', messages: metricMessages })
const { t, locale } = composer
for(const [language,messages] of Object.entries(configurationMessages))composer.mergeLocaleMessage(language,{typeConfiguration:messages})
const confirmTypeActivation=useTypeActivation((key,values)=>t(`typeConfiguration.${key}`,values || {}))
provide(metricCalculatorsKey, useMetricCalculators(locale))
provide(metricAggregationsKey, useMetricAggregations(locale))
provide(metricSourcePickerKey, toRef(props,'pickSource'))
const { configurations, templates: rawTemplates, outputs, runtimes, selectedLatest, itemErrors, inaccessibleIds, latestErrors, actionError, loading, error, busyId, busyAction, retryingCards, selectedId, selected,
  selectedOutput, reference, cardGroups, select, editorOpen, editing, openEditor, closeDrawer, dismissDrawer, takeFocusReference, saved, refresh, refreshQueued, retryCard, resetPresentationOrder, setEnabled, remove, canManage, canFeature, canOrder, orderGroup, setFeatured, reorder, refreshInterval, receiveResult } = useMetricPanel(toRef(props, 'context'), props.api, toRef(props, 'initialReference'),props.canManageConfiguration)
useMetricReadNotification(() => props.context, () => error.value || props.linkedReadError || (reference.value ? latestErrors.value[selectedId.value] : undefined), () => t('readFailed'))
const viewport=ref<HTMLElement>()
const editorContext=computed(()=>editing.value && props.configurationContext ? props.configurationContext(editing.value) : props.context)
const resultContext=computed(()=>selected.value && props.configurationContext ? props.configurationContext(selected.value) : props.context)
const drag=useMetricCardDrag(configurations,toRef(props,'context'),orderGroup,canOrder,reorder,busyId)
function moveCard(config:MetricConfig,direction:number){
  if(!canOrder(config))return
  const ids=orderGroup(config).map(item=>item.id!),index=ids.indexOf(config.id!),target=ids[index+direction]
  if(target)void reorder(config,moveMetric(ids,config.id!,target,direction>0))
}
const templates = computed(() => Object.fromEntries(Object.entries(rawTemplates.value).map(([id, template]) => [id, localizedTemplate(template, String(locale.value))])))
// 公式仅在独立标题入口展示，主结果按钮保持单一点击目标；投影仍由模板共用组件负责。
const cardFormulas = computed(() => Object.fromEntries(cardGroups.value.flatMap(card => {
  const rule = templates.value[card.reference.configId]?.definitions.find(rule => rule.id === card.output.metricId) as TemplateRule | undefined
  const expression = rule && ruleExpression(rule)
  return rule && (expression || rule.expressionTree) ? [[card.reference.configId, { rule, expression: expression || '' }]] : []
})))
const applyingTemplate = ref<MetricTemplateReference>()
watch(()=>props.initialTemplate,value=>{
  if (!value || !props.context.editable) return
  applyingTemplate.value = {...value}; openEditor(); emit('applyStarted')
},{immediate:true})
watch(editorOpen,open=>{if (!open) applyingTemplate.value=undefined})
const trendTargets = computed(() => error.value ? [] : configurations.value.flatMap(config => {
  const id = config.id, template = id ? rawTemplates.value[id] : undefined
  if (!id || !template || scopeDefinition(config)) return []
  return [metricTrendTarget(config, template, props.context)]
}))
function scopeDefinition(config: MetricConfig) { return props.context.scope==='type' ? ['children','type'].includes(config.scope || '') : config.scope === 'children' && config.ownerType === props.context.ownerType && config.ownerId === props.context.ownerId }
const secondaryReadings = computed(() => new Map(cardGroups.value.map(card => {
  const id = card.reference.configId
  const template = templates.value[id]
  const samples = outputs.value[id]
  const facts = metricResultFacts(template, samples)
  return [id, new Map(card.secondary.map(({ reference, output }) => [reference.outputId,
    metricCardReading(output, samples?.[reference.outputId], facts, template, samples, String(locale.value), t),
  ] as const))] as const
})))
const resultActions = computed(() => {
  const resolve = props.context.cardResultAction
  return new Map(!resolve || error.value ? [] : cardGroups.value.flatMap(card => {
    const id = card.reference.configId
    const template = templates.value[id]
    const target = metricDataTarget(card.config, props.context)
    if (!template || !target || scopeDefinition(card.config) || inaccessibleIds.value.includes(id) || latestErrors.value[id]) return []
    const samples = card.config.state === 'disabled' ? undefined : outputs.value[id]
    const visible = card.config.state === 'disabled' ? [card] : [card, ...card.secondary]
    return [[id, new Map(visible.map(({ reference, output }) => [reference.outputId,
      resolveMetricCardResultAction(resolve, { ...reference, ...target }, output, template,
        samples?.[reference.outputId], configName(card.config), String(locale.value), { config: card.config, samples }),
    ] as const))] as const]
  }))
})
function resultAction(reference: MetricReference) {
  return resultActions.value.get(reference.configId)?.get(reference.outputId)
}
function cardReadBlocked(id: string) {
  return !!error.value || inaccessibleIds.value.includes(id) || !!latestErrors.value[id]
}
function inspectCard(reference: MetricReference, event?: MouseEvent) {
  // Reading clicks open detail without intercepting embedded buttons or links.
  if (event && event.target instanceof Element && event.target.closest('button, a, [role="button"]')) return
  if (!cardReadBlocked(reference.configId)) select(reference.configId, reference.outputId)
}
const scopeConfigs = computed(() => props.context.scope==='type' ? [] : configurations.value.filter(scopeDefinition))
const visibleReferences=computed(()=>cardGroups.value.flatMap(card=>scopeDefinition(card.config) ? [] : [card.reference,...card.secondary.map(item=>item.reference)]
  .map(reference=>({...reference,...metricDataTarget(card.config,props.context)}))))
const scopeOverview = useMetricScopeOverview(toRef(props, 'context'), scopeConfigs)
function setScopeElement(id:string, element:Element | ComponentPublicInstance | null) {
  const root=element && ('$el' in element ? element.$el : element)
  scopeOverview.observe(id,root instanceof Element ? root : null)
}
async function editSource(inputId:string) {
  if (!selected.value || !canManage(selected.value)) return
  openEditor(selected.value)
  await nextTick()
  configEditor.value?.locate(inputId)
}
const trends = useMetricTrends(trendTargets, reference, props.api, undefined, { interval: refreshInterval, onFrame: receiveResult })
const streamingResults = (props.api || metricApi).watchResults
function cardRetrying(id: string) {
  const state = trends.entries.value[id]
  return !!retryingCards.value[id] || !!(streamingResults && state?.retrying && state.loading)
}
function canRetryCard(id: string) {
  return !error.value && !inaccessibleIds.value.includes(id)
    && (cardRetrying(id) || !!latestErrors.value[id] || !!(streamingResults && trends.entries.value[id]?.error))
}
function retryReading(id: string) {
  if (!canRetryCard(id) || cardRetrying(id)) return
  if (latestErrors.value[id]) void retryCard(id)
  else trends.retry(id)
}
provide(metricHistoryKey, { ...trends, configurations, refreshLatest: refresh })
async function refreshAll() { resetPresentationOrder(); await refreshQueued(); trends.refresh(); void scopeOverview.refresh(); emit('refresh') }
const cardElements = new Map<string, HTMLButtonElement>()
function setPrimaryElement(reference: MetricReference, element: Element | ComponentPublicInstance | null) {
  setCardElement(reference, element)
  trends.observe(reference.configId, element instanceof HTMLButtonElement ? element : null)
}
function setCardElement(reference: MetricReference, element: Element | ComponentPublicInstance | null) {
  const key = JSON.stringify([reference.configId, reference.outputId])
  if (element instanceof HTMLButtonElement) cardElements.set(key, element)
  else cardElements.delete(key)
}
/** Shell 将该事件透传到 Ant Drawer；退场结束后回焦，保留概览原滚动位置。 */
function restoreCardFocus(open: boolean) {
  if (open) return
  const target = takeFocusReference()
  const primary = cardGroups.value.find(card => card.reference.configId === target?.configId)
  const element = target && (cardElements.get(JSON.stringify([target.configId, target.outputId]))
    || primary && cardElements.get(JSON.stringify([primary.reference.configId, primary.reference.outputId])))
  if (element?.isConnected && !element.disabled) element.focus({ preventScroll: true })
}
const configName = (config: MetricConfig) => config.name || templates.value[config.id || '']?.name || t('unnamedConfiguration')
const matches=(config:MetricConfig)=>matchesMetricSearch(props.keyword,configName(config),templates.value[config.id || '']?.name)
const matchingConfigurations=computed(()=>configurations.value.filter(matches))
const matchingCards=computed(()=>cardGroups.value.filter(card=>matches(card.config)))
function confirmDisable(config: MetricConfig) {
  Modal.confirm({ title: t('confirmDisable'), content: config.scope !== 'children' ? t('disableInheritanceHint') : undefined, okText: t('disable'), cancelText: t('cancel'), onOk: () => setEnabled(config, false) })
}
async function toggleConfig(config: MetricConfig) {
  if(config.state==='enabled'){confirmDisable(config);return}
  try{if(await confirmTypeActivation(config,true))await setEnabled(config,true)}catch{actionError.value=t('readFailed')}
}
function confirmRemove(config: MetricConfig) {
  Modal.confirm({ title: t('confirmDeleteMetric'), content: config.scope !== 'children' ? t('deleteInheritanceHint') : undefined, okText: t('deleteMetric'), cancelText: t('cancel'), okButtonProps: { danger: true }, onOk: async () => { if (!await remove(config)) throw new Error(t('deleteFailed')) } })
}
function openDetailLink() {
  if (props.detailLinkLabel && reference.value) emit('openDetailLink', { ...reference.value, ownerType: props.context.ownerType, ownerId: props.context.ownerId })
}
defineExpose({create:()=>openEditor(),refresh:refreshAll,async canLeave(){if(editorOpen.value && !await configEditor.value?.canLeave())return false;dismissDrawer();return true}})
</script>
<style scoped>
.metric-panel__data{display:grid;align-content:start;gap:var(--space-4,16px);min-width:0}
.metric-panel.is-fill{display:flex;flex:1;flex-direction:column;min-height:0;overflow:hidden;gap:0}
.metric-panel.is-fill>.metric-panel__tools{flex:none;padding:12px 16px;border-bottom:1px solid var(--line)}
.metric-panel.is-fill>.metric-panel__data{flex:1;min-height:0;overflow:auto;scrollbar-gutter:stable;padding:16px}

.metric-panel { display:grid; gap:var(--space-4,16px); min-width:0; container:metric-panel / inline-size }
.metric-panel__empty{margin:var(--space-8,32px) 0}
.metric-panel__editor-shell :deep(.drawer-body) { display:flex; flex-direction:column; overflow:hidden; padding:0 }
.metric-panel__detail-shell :deep(.drawer-head) { padding:8px 12px; gap:10px }
.metric-panel__detail-shell :deep(.head-icon) { width:32px; height:32px; border-radius:8px }
.metric-panel__detail-shell :deep(.drawer-body) { padding:10px 12px; gap:8px }
.metric-panel__object-icon { display:grid; place-items:center; width:40px; height:40px; border-radius:var(--r-3,8px); color:var(--accent); background:var(--accent-soft); font-size:22px }
.metric-panel__tools,.metric-panel__time,.metric-panel__filters,.metric-panel__toolbar-end { display:flex; align-items:center; justify-content:space-between; gap:var(--space-2,8px); flex-wrap:wrap }
.metric-panel__updates { display:inline-flex; align-items:center; gap:var(--space-1,4px) }
.metric-panel__updates :deep(.ant-btn-sm) { height:32px }
.metric-panel__time :deep(.metric-time-range__choices) { height:32px }
.metric-panel__time :deep(.metric-time-range__choices button) { height:28px }
.metric-panel__tools.has-tools-start{gap:8px 16px}.metric-panel__tools.has-tools-start .metric-panel__time{margin-left:auto}.metric-panel__filters{flex:1;min-width:0;justify-content:flex-start}.metric-panel__tools.is-inline-toolbar{flex-wrap:wrap;gap:8px 16px}.metric-panel__tools.is-inline-toolbar .metric-panel__filters{flex:0 1 auto;gap:8px 16px;overflow:visible}.metric-panel__tools.is-inline-toolbar .metric-panel__filters :deep(.metric-time-range){flex:none}.metric-panel__tools.is-inline-toolbar .metric-panel__updates{flex:none}.metric-panel__tools.is-inline-toolbar .metric-panel__toolbar-end{margin-left:auto;flex:none;gap:8px}
.metric-panel__tools :deep(.metric-panel__search){flex:1 1 200px;max-width:280px;min-width:160px}
.metric-panel__section-title { font-weight:600; font-size:var(--fs-14,14px) }
.metric-panel__section-title small { color:var(--ink-2); font-size:var(--fs-12,12px); font-weight:400; margin-left:8px }
.metric-panel__grid { display:grid; grid-template-columns:var(--metric-card-columns,repeat(2,minmax(0,1fr))); align-items:stretch; gap:var(--space-3,12px) }
.metric-panel__grid>.metric-panel__group { height:auto }
.metric-panel__group { min-width:0 }
.metric-panel__group.is-dragging{opacity:.45;border-style:dashed}.metric-panel__group.is-order-before{box-shadow:0 -3px 0 var(--accent)}.metric-panel__group.is-order-after{box-shadow:0 3px 0 var(--accent)}
.metric-panel__group.is-order-before.is-order-horizontal{box-shadow:-3px 0 0 var(--accent)}.metric-panel__group.is-order-after.is-order-horizontal{box-shadow:3px 0 0 var(--accent)}
.metric-panel__placeholder { min-height:150px }
.metric-panel__group:hover,.metric-panel__group.is-selected { border-color:var(--accent) }
.metric-panel__group.is-stopped { background:var(--bg-sunken) }
.metric-panel__inherited { margin-left:auto; display:inline-flex; align-items:center; gap:4px; font-size:11px; color:var(--ink-3); white-space:nowrap }
.metric-panel__edit { color:var(--ink-2); flex-shrink:0 }
.metric-panel__formula { color:var(--ink-2); font:italic 14px Georgia,serif; flex:none }
.metric-panel__actions { margin-left:auto; flex-shrink:0 }
.metric-panel__drawer-title { display:flex; align-items:center; gap:6px; line-height:22px }
.metric-panel__drawer-subtitle { margin:0; font-size:12px; line-height:18px; color:var(--ink-3) }
.metric-panel__primary,.metric-panel__placeholder { position:relative; display:flex; flex:1; flex-direction:column; align-items:stretch; text-align:left; gap:var(--space-1,4px); width:100%; min-width:0; padding:8px var(--space-4,16px) var(--space-3,12px); color:var(--ink-1) }
.metric-panel__primary { cursor:pointer }
.metric-panel__primary.is-stopped { background:var(--bg-sunken); color:var(--ink-2) }
.metric-panel__primary > .metric-panel__card,.metric-panel__secondary { position:absolute; inset:0; width:100%; border:0; padding:0; background:transparent; pointer-events:none }
.metric-panel__card:focus-visible,.metric-panel__secondary:focus-visible { outline:2px solid var(--accent); outline-offset:2px }
.metric-panel__primary:has(> :disabled),.metric-panel__secondary-cell:has(> :disabled) { cursor:default }
.metric-panel__secondary-outputs { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,120px),1fr)); align-content:start; flex:none; gap:12px 20px; padding:12px var(--space-4,16px); border-top:1px solid var(--line) }
.metric-panel__secondary-outputs.is-link { padding-block:6px }
.metric-panel__details { grid-column:1/-1; display:flex; justify-content:space-between; align-items:center; border:0; background:transparent; padding:0; color:var(--ink-3); font:inherit; font-size:var(--fs-12,12px); cursor:pointer }
.metric-panel__details:hover { color:var(--accent) }
.metric-panel__details:focus-visible { outline:2px solid var(--accent); outline-offset:2px }
.metric-panel__details:disabled { cursor:default }
.metric-panel__secondary-cell { position:relative; display:flex; flex-direction:column; align-items:flex-start; justify-content:flex-start; gap:4px; min-width:0; color:var(--ink-2); text-align:left; font-size:var(--fs-12,12px); cursor:pointer }
.metric-panel__secondary-cell > span { min-width:0; max-width:100%; overflow-wrap:anywhere; color:var(--ink-3); line-height:1.5 }
.metric-panel__secondary-cell :deep(.metric-value) { min-width:0; max-width:100% }
.metric-panel__secondary-cell :deep(.metric-value__main strong) { white-space:normal; overflow-wrap:anywhere }
.metric-panel__secondary-cell :deep(.metric-value--inline) { justify-content:flex-start; gap:4px 8px; line-height:1.5 }
.metric-panel__secondary-cell :deep(.metric-value__main) { align-items:center; gap:6px; min-height:22px }
.metric-panel__secondary-cell :deep(.metric-value__main:has(> .has-state-color):has(> .metric-result-action)) { flex-wrap:nowrap }
.metric-panel__secondary-cell.is-score :deep(.metric-value__main strong) { color:var(--ink-1); font-size:18px; line-height:20px }
.metric-panel__unavailable { display:flex; flex-direction:column; align-items:flex-start; gap:var(--space-2,8px) }
.metric-panel__unavailable strong { font-size:var(--fs-24,24px) }
.metric-panel__failure { grid-column:1/-1 }
.metric-panel--device-detail .metric-panel__secondary-cell :deep(.metric-value__main strong) { font-variant-numeric:tabular-nums }
@media (hover:hover) {
  .metric-panel--device-detail .metric-panel__secondary-cell:not(:has(> :disabled)):hover > .metric-output-label { color:var(--accent) }
}
@container metric-panel (min-width:1080px) { .metric-panel--device-detail .metric-panel__data { --metric-card-columns:repeat(3,minmax(0,1fr)) } }
@container metric-panel (min-width:1300px) { .metric-panel__data { --metric-card-columns:repeat(3,minmax(0,1fr)) } }
@container metric-panel (max-width:640px) {
  .metric-panel__tools.is-inline-toolbar { --metric-time-range-full-display:none; --metric-time-range-short-display:inline }
  .metric-panel__data { --metric-card-columns:minmax(0,1fr) }
  .metric-panel__tools.has-tools-end :deep(.metric-panel__search) { flex-basis:100px;min-width:100px }
  .metric-panel__tools.has-tools-end .metric-panel__time { max-width:100% }
}
</style>
