<template>
  <div class="metric-template-manager">
    <header class="metric-template-manager__head">
      <ConditionFilter v-if="entities.length" v-model="directory.terms.value" :fields="directory.fields.value" :common-fields="['keyword']" :placeholder="t('searchTemplates')" class="metric-template-manager__search" />
      <a-space :size="8" class="metric-template-manager__main-actions">
        <a-button type="text" size="small" :aria-label="t('refresh')" :title="t('refresh')" :loading="loading || categoriesLoading || startersLoading" @click="refresh"><AIcon type="ReloadOutlined" /></a-button>
        <TemplateCreateMenu v-if="editable" @blank="requestOpen()" @example="startCreating('examples')" @copy="startCreating('templates')" />
      </a-space>
    </header>
    <MetricRequestFailure v-if="error && !draft" :message="t('readFailed')" :description="error" />
    <MetricRequestFailure v-if="categoryError && !draft" :message="t('categoryLoadFailed')" :description="categoryError"><template #action><a-button size="small" :loading="categoriesLoading" @click="loadCategories">{{ t('retry') }}</a-button></template></MetricRequestFailure>
    <MetricRequestFailure v-if="catalogError" :message="t('starterCatalogFailed')" :description="catalogError"><template #action><a-button size="small" :loading="startersLoading" @click="loadStarters">{{ t('retry') }}</a-button></template></MetricRequestFailure>
    <nav v-if="entities.length" class="metric-template-manager__categories" :aria-label="t('templateCategory')">
      <button type="button" :aria-pressed="directory.category.value === undefined" @click="directory.selectCategory()">{{ t('allCategories') }}<small>{{ entities.length }}</small></button>
      <button v-for="group in catalog" :key="group.id" type="button" :aria-pressed="directory.category.value === group.id" @click="directory.selectCategory(group.id)">{{ group.label }}<small>{{ group.items.length }}</small></button>
    </nav>
    <div class="metric-template-manager__gallery">
      <a-spin :spinning="loading">
        <template v-if="entities.length">
          <TemplateCatalog v-if="directory.visible.value.length" :groups="directory.visible.value" flat @select="selectCard">
            <template v-if="editable" #actions="{ entity }"><TemplateActions :entity="entity" card :disabled="actionsBlocked" @edit="requestOpen(entity)" @new-version="startNewVersion(entity)" @availability="setAvailable($event, entity.id)" @remove="requestDelete(entity)" /></template>
          </TemplateCatalog>
          <a-empty v-else :description="t('noMatchingTemplates')"><a-button @click="directory.clear">{{ t('clearFilters') }}</a-button></a-empty>
        </template>
        <section v-else-if="!loading && !error" class="metric-template-manager__empty">
          <template v-if="editable && allStarters.length">
            <h3>{{ t('startWithScenario') }}</h3>
            <TemplateCatalog :groups="starterGroups" @select="selectCard" />
          </template>
          <a-empty v-else :description="t('emptyTemplates')"><a-button v-if="editable" type="primary" @click="requestOpen()">{{ t('newTemplate') }}</a-button></a-empty>
        </section>
      </a-spin>
    </div>
    <a-drawer class="metric-template-editor-drawer" :open="!!draft" width="100%" placement="right" :closable="false" :mask-closable="false" :keyboard="false" :destroy-on-close="true"
      :header-style="{ display:'none' }" :body-style="{ padding:0, overflow:'hidden' }" @close="requestClose">
      <main v-if="draft" class="metric-template-manager__detail" :class="{ 'is-publication':tab === 'publication' }">
        <header class="metric-template-manager__editor-head">
          <TemplateIdentity v-model:template="draft" :disabled="!canEditIdentity || updates.applying.value" :published="selected?.released" :revision="selected?.revision" :pending="!!selected?.draft" />
          <span v-if="reference" class="metric-template-manager__reference" :title="t('independentReference')"><AIcon :type="reference.builtin ? 'ExperimentOutlined' : 'CopyOutlined'" /><span>{{ t('referencedFrom', {name:referenceName,version:reference.version}) }}<template v-if="reference.revision"> · {{ t('referenceRevision', {revision:reference.revision}) }}</template></span></span>
          <span v-if="hasChanges" class="metric-template-manager__dirty" role="status">{{ t('unsavedChanges') }}</span>
          <a-button v-if="canCreateMetric" :type="tab === 'design' && canPublish ? 'default' : 'primary'" :disabled="hasChanges || actionsBlocked" @click="createMetric"><AIcon type="LinkOutlined" />{{ t('applyToObject') }}</a-button>
          <a-button v-if="editable && tab === 'design'" class="metric-template-manager__simulate" :loading="simulating" :disabled="editing || trial.invalid || saving || updates.applying.value" @click="runSimulation"><AIcon type="PlayCircleOutlined" />{{ t('simulate') }}</a-button>
          <a-button type="text" class="metric-template-manager__close" :aria-label="t('close')" :title="t('close')" :disabled="saving || updates.applying.value" @click="requestClose"><AIcon type="CloseOutlined" /></a-button>
        </header>
        <MetricRequestFailure v-if="error" :message="t('templateOperationFailed')" :description="error" />
        <a-tabs :active-key="tab" @update:active-key="changeTab">
          <template #rightExtra>
            <div v-if="tab === 'design'" class="metric-template-manager__editor-tools">
              <a-select v-if="mode === 'full'" :value="format" size="small" :aria-label="t('configurationFormat')" :disabled="saving" :options="formats" :dropdown-match-select-width="false" @update:value="(value: unknown) => switchFormat(value as ConfigurationFormat)"><template #option="option"><SelectOption :label="option.label" :icon="option.icon" :description="option.description" /></template></a-select>
              <a-button type="text" size="small" :data-mode="mode === 'form' ? 'full' : 'form'" :aria-label="t(mode === 'form' ? 'fullMode' : 'visualMode')" :disabled="editing || saving || simulating || updates.applying.value" @click="switchMode(mode === 'form' ? 'full' : 'form')">
                <AIcon :type="mode === 'form' ? 'CodeOutlined' : 'ArrowLeftOutlined'" />{{ t(mode === 'form' ? 'fullMode' : 'visualMode') }}
              </a-button>
            </div>
          </template>
          <a-tab-pane key="design" :tab="t('design')" :disabled="editing || simulating || updates.applying.value" />
          <a-tab-pane key="publication" :tab="t('release')" :disabled="editing || saving || simulating">
            <TemplatePublication :template="displayTemplate!" :entity="selected" :editable="editable" :pending="hasChanges || !!selected?.draft" :saving="saving || publishing" :updates="updates">
              <TemplateActions v-if="editable && selected?.released" :entity="selected" :disabled="actionsBlocked" @new-version="newVersion" @availability="setAvailable" @remove="requestDelete()" />
            </TemplatePublication>
          </a-tab-pane>
        </a-tabs>
        <div v-show="tab !== 'publication'" class="metric-template-manager__workspace">
          <MetricRequestFailure v-if="calculatorError && tab === 'design'" :message="t('algorithmCatalogFailed')" :description="calculatorError"><template #action><a-button type="link" size="small" @click="loadCalculators">{{ t('retry') }}</a-button></template></MetricRequestFailure>
          <MetricRequestFailure v-if="aggregationError && tab === 'design'" :message="t('aggregationCatalogFailed')" :description="aggregationError"><template #action><a-button type="link" size="small" @click="loadAggregations">{{ t('retry') }}</a-button></template></MetricRequestFailure>
          <TemplateDesigner v-show="mode === 'form'" :key="selected?.id || draft.id" v-model:template="draft" :initial-input="initialInput" :disabled="locked" :trial="editable ? trial : undefined" :simulation-error="simulationError" :published="selected?.released" :calculators="calculators" :categories="catalogCategories" :categories-loading="categoriesLoading" :category-error="categoryError" :pick-source="pickSource" :source-context="sourceContext" @vue:mounted="initialInput = false" @reload-categories="loadCategories" @editing="editing = $event">
            <template #sampleTools><a-checkbox v-model:checked="keepExample" :disabled="locked || simulating" :title="t('saveExampleHint')">{{ t('saveExample') }}</a-checkbox></template>
            <template #advancedTools><a-select :value="format" :disabled="simulating || saving" :options="formats" :dropdown-match-select-width="false" @update:value="(value: unknown) => switchFormat(value as ConfigurationFormat)"><template #option="option"><SelectOption :label="option.label" :icon="option.icon" :description="option.description" /></template></a-select></template>
          </TemplateDesigner>
          <MonacoEditor v-if="mode === 'full' && tab === 'design'" v-model="fullText" :language="format" :read-only="locked" theme="vs" class="metric-template-manager__full-code" :options="editorOptions" />
        </div>
        <StickyActionBar v-if="!readOnly" class="metric-template-manager__actions">
          <template #hint><a-button :disabled="locked" @click="requestClose">{{ t('cancel') }}</a-button></template>
          <a-popconfirm v-if="selected?.draft" :title="t('discardRevisionConfirm')" :ok-text="t('discardRevision')" :cancel-text="t('cancel')" @confirm="discardDraft">
            <a-button type="text" :disabled="editing || saving || updates.applying.value">{{ t('discardRevision') }}</a-button>
          </a-popconfirm>
          <a-popconfirm v-if="selected?.id && !selected.released" :title="t('confirmDeleteDraft')" :ok-text="t('deleteDraft')" :cancel-text="t('cancel')" @confirm="removeDraft()">
            <a-button type="text" danger :loading="saving" :disabled="editing || updates.applying.value">{{ t('deleteDraft') }}</a-button>
          </a-popconfirm>
          <a-button :type="canPublish ? 'default' : 'primary'" :loading="saving && !publishing" :disabled="actionsBlocked" @click="save">{{ t('save') }}</a-button>
          <a-button v-if="canPublish" type="primary" :loading="publishing" :disabled="actionsBlocked" @click="publish"><AIcon type="CloudUploadOutlined" />{{ t('saveAndPublishTemplate') }}</a-button>
        </StickyActionBar>
      </main>
    </a-drawer>
    <JlDrawerShell :open="choosingStarter" :title="t(referenceKind === 'examples' ? 'createFromTemplateExample' : 'copyPublishedTemplate')" :sub="t(referenceKind === 'examples' ? 'templateExampleCreateHint' : 'independentReference')" icon="AppstoreOutlined" :width="760" @update:open="choosingStarter = $event">
      <ConditionFilter v-model="references.terms.value" :fields="references.fields.value.filter(field => field.dataIndex !== 'released')" :common-fields="['name']" :placeholder="t('searchTemplates')" />
      <a-spin :spinning="referenceKind === 'examples' ? startersLoading : loading">
        <a-empty v-if="referenceKind === 'templates' && error" :description="t('readFailed')"><a-button @click="load">{{ t('retry') }}</a-button></a-empty>
        <a-empty v-else-if="referenceKind === 'examples' && catalogError && !references.visible.value.length" :description="t('starterCatalogFailed')"><a-button @click="loadStarters">{{ t('retry') }}</a-button></a-empty>
        <TemplateCatalog v-else-if="references.visible.value.length" :groups="references.visible.value" reference @select="selectReference" />
        <a-empty v-else-if="referenceKind === 'examples' ? !startersLoading && !catalogError : !loading" :description="t(referenceCatalog.length ? 'noMatchingTemplates' : referenceKind === 'examples' ? 'noTemplateExamples' : 'noPublishedReferences')"><a-button v-if="referenceCatalog.length" @click="references.clear">{{ t('clearFilters') }}</a-button></a-empty>
      </a-spin>
    </JlDrawerShell>
  </div>
</template>
<script setup lang="ts">
import MetricRequestFailure from '../MetricRequestFailure.vue'
import { computed, onMounted, provide, ref, toRef, watch } from 'vue'
import { Modal } from 'ant-design-vue'
import { metricErrorDescription, notifyMetricError } from '../metricErrorNotification'
import { useI18n } from 'vue-i18n'
import TemplateIdentity from './TemplateIdentity.vue'
import TemplatePublication from './TemplatePublication.vue'
import { useTemplateUpdates } from './useTemplateUpdates'
import { localizedTemplate } from './text'
import { i18nText } from '@jetlinks-web-core/components/I18n/text'
import { templateAuthoring, templateReferenceStarter } from './templateAuthoring'
import { mergeTemplateStarters, starterCategories, starterCatalog, templateCatalog, type TemplateCatalogItem } from './templateCatalog'
import { useTemplateCatalog } from './useTemplateCatalog'
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter/index'
import StickyActionBar from '@jetlinks-web-core/components/StickyActionBar/index.vue'
import MonacoEditor from '@jetlinks-web-core/components/MonacoEditor/monacoEditor.vue'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import TemplateDesigner from './TemplateDesigner.vue'
import { useTemplateSimulation } from './useTemplateSimulation'
import TemplateCatalog from './TemplateCatalog.vue'
import TemplateActions from './TemplateActions.vue'
import TemplateCreateMenu from './TemplateCreateMenu.vue'
import { metricMessages } from '../messages'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import { useMetricTemplates } from './useMetricTemplates'
import { metricAggregationsKey } from '../calculatorContext'
import { useTemplateLeaveGuard } from './useTemplateLeaveGuard'
import type { ConfigurationFormat } from './configurationText'
import type { MetricContext, MetricSourcePicker, MetricTemplateEntity, MetricTemplateStarter, MetricTemplateReference } from '../types'
const props = withDefaults(defineProps<{ editable?: boolean; starters?: MetricTemplateStarter[]; pickSource?:MetricSourcePicker; sourceContext?:MetricContext; applyTemplate?:(template:MetricTemplateReference)=>void; initialTemplateId?:string }>(), { editable: false, starters: () => [] })
const { t: globalText } = useI18n({ useScope:'global' })
const { t, locale } = useI18n({ useScope: 'local', messages: metricMessages })
const { discoveredStarters, startersLoading, starterError, loadStarters, categories, categoriesLoading, categoryError, loadCategories, calculators, calculatorError, loadCalculators, aggregations, aggregationError, loadAggregations, entities, selected, draft, mode, format, fullText, simulationText, keepExample,
  simulationResults, simulationResponse, error, simulationError, loading, saving, simulating, readOnly, hasChanges, load, open, close,
  switchMode, switchFormat, save, release, newVersion, setAvailable, removeDraft, removePublishedVersion, discardDraft, simulate, invalidateSimulation } = useMetricTemplates(toRef(props, 'editable'), undefined, t, description => {
    notifyMetricError('', metricErrorDescription(description, () => globalText('comm.api.timeout')))
  })
provide(metricAggregationsKey,aggregations)
const tab = ref('design')
watch([()=>props.initialTemplateId,entities,loading],([id,items,busy])=>{
  if(!id || busy || selected.value?.id===id)return
  const entity=items.find(item=>item.id===id)
  if(entity)requestOpen(entity)
  else error.value=t('overviewTemplateMissing')
})
const editing = ref(false)
const updates = useTemplateUpdates(selected, toRef(props, 'editable'))
const trial = useTemplateSimulation({ template:draft, text:simulationText, format, results:simulationResults, response:simulationResponse, loading:simulating, invalidate:invalidateSimulation,
  execution:{ run:simulate, enabled:() => props.editable && !editing.value && !saving.value && !updates.applying.value,
    autoEnabled:() => !!draft.value && tab.value === 'design' && mode.value === 'form' } })
watch(editing, value => { if (value) invalidateSimulation() }, { flush:'sync' })
const choosingStarter = ref(false)
const initialInput = ref(false)
const mergedStarters = computed(() => mergeTemplateStarters(discoveredStarters.value,props.starters))
const allStarters = computed(() => mergedStarters.value.items)
const catalogError = computed(() => starterError.value || (mergedStarters.value.conflicts.length ? t('starterCatalogConflict',{items:mergedStarters.value.conflicts.join(', ')}) : ''))
const catalogCategories = computed(() => starterCategories(categories.value,allStarters.value,String(locale.value)))
const catalog = computed(() => templateCatalog(entities.value, catalogCategories.value, String(locale.value), t('otherCategory')))
const directory = useTemplateCatalog(catalog, t)
const starterGroups = computed(() => starterCatalog(allStarters.value, String(locale.value), catalogCategories.value, t('otherCategory')))
const referenceKind = ref<'templates' | 'examples'>('templates')
const referenceCatalog = computed(() => referenceKind.value === 'examples' ? starterGroups.value : templateCatalog(entities.value.filter(entity => entity.released && entity.available),catalogCategories.value,String(locale.value),t('otherCategory')))
const references = useTemplateCatalog(referenceCatalog,t)
const reference = computed(() => draft.value && templateAuthoring(draft.value).reference)
const referenceName = computed(() => reference.value ? i18nText(reference.value.name,reference.value.nameI18n,String(locale.value)) : '')
watch(locale, () => { loadCategories(); loadCalculators(); loadAggregations() })
const publishing = ref(false)
const actionsBlocked = computed(() => editing.value || saving.value || publishing.value || simulating.value || updates.applying.value)
const canPublish = computed(() => !readOnly.value && (!selected.value?.released || hasChanges.value || !!selected.value.draft))
const canCreateMetric = computed(() => !!(props.applyTemplate && selected.value?.released && selected.value.available))
const locked = computed(() => readOnly.value || saving.value || publishing.value || updates.applying.value)
const canEditIdentity = computed(() => !locked.value && !editing.value && mode.value === 'form')
const displayTemplate = computed(() => draft.value ? localizedTemplate(draft.value, String(locale.value)) : undefined)
watch(tab, value => { if (value === 'publication') updates.load() })
function requestDelete(entity = selected.value) {
  if (!entity?.id || readOnly.value || actionsBlocked.value) return
  const template = localizedTemplate(entity.template, String(locale.value))
  const action = entity.released ? 'deleteTemplateVersion' : 'deleteDraft'
  Modal.confirm({
    title: t(action),
    content: entity.released ? t('confirmDeleteTemplateVersion', { name:template.name, version:template.version }) : t('confirmDeleteDraft'),
    okText: t(action), cancelText: t('cancel'), okButtonProps: { danger: true },
    async onOk() {
      if (readOnly.value || actionsBlocked.value) return
      const current = selected.value?.id === entity.id
      if (await (entity.released ? removePublishedVersion(entity.id) : removeDraft(entity.id)) && current) tab.value = 'design'
    },
  })
}
async function publish() {
  if (actionsBlocked.value || !canPublish.value) return
  publishing.value = true
  try {
    // 发布失败可能已保存草稿，只在发布成功后切换到发布页。
    if (await release()) {
      if (tab.value === 'publication') void updates.load()
      else tab.value = 'publication'
    }
  } finally { publishing.value = false }
}
function createMetric() {
  if (canCreateMetric.value && selected.value && !hasChanges.value && !actionsBlocked.value) props.applyTemplate?.(selected.value.template)
}
const formats = computed(() => [{ value:'yaml', label:'YAML', icon:'CodeOutlined', description:t('yamlFormatHint') }, { value:'json', label:'JSON', icon:'CodeOutlined', description:t('jsonFormatHint') }])
const editorOptions = { minimap: { enabled: false }, wordWrap: 'on', automaticLayout: true }
const canLeave = useTemplateLeaveGuard(computed(() => hasChanges.value || editing.value), computed(() => saving.value || publishing.value || updates.applying.value), () => new Promise(resolve => {
  Modal.confirm({ title: t('discardEdits'), okText: t('discardChanges'), cancelText: t('keepEditing'),
    onOk: () => resolve(true), onCancel: () => resolve(false), afterClose: () => resolve(false) })
}))
function startCreating(kind: 'templates' | 'examples') {
  if (!props.editable || actionsBlocked.value) return
  referenceKind.value = kind
  references.clear()
  choosingStarter.value = true
}
function selectCard(item: TemplateCatalogItem) { return item.kind === 'template' ? requestOpen(item.entity) : requestOpen(undefined, item.starter) }
function selectReference(item:TemplateCatalogItem) { return requestOpen(undefined,item.kind === 'template' ? templateReferenceStarter(item.entity) : item.starter) }
async function requestClose() {
  if (!await canLeave()) return
  close(); editing.value = false; tab.value = 'design'
}
async function requestOpen(entity?: MetricTemplateEntity, starter?: MetricTemplateStarter) {
  if (actionsBlocked.value || !await canLeave()) return false
  // 初始选择只消费一次，身份编辑或保存后的重建不能再次视为默认新输入。
  initialInput.value = !entity && !starter && props.editable
  open(entity, starter); trial.reset(); choosingStarter.value = false; tab.value = 'design'
  return true
}
async function startNewVersion(entity: MetricTemplateEntity) {
  if (entity.released && props.editable && await requestOpen(entity)) newVersion()
}
function runSimulation() {
  if (!props.editable || editing.value || trial.invalid || saving.value || simulating.value || updates.applying.value) return
  if (mode.value === 'full') { switchMode('form'); if (mode.value === 'full') return }
  return trial.run()
}
function changeTab(value: string | number) {
  if (value !== 'design' && value !== 'publication') return
  if (actionsBlocked.value) return
  if (value !== 'design' && mode.value === 'full') { switchMode('form'); if (mode.value === 'full') return }
  tab.value = String(value)
}
function refresh() { load(); loadCategories(); loadStarters() }
onMounted(() => { refresh(); loadCalculators(); loadAggregations() })
</script>
<style scoped>
/* 首页滚动容器常驻；抽屉编辑、关闭不重建卡片或改变滚动位置。 */
.metric-template-manager { display:flex; flex-direction:column; flex:1; min-height:0; min-width:0; gap:var(--space-3,12px); contain:size }
.metric-template-manager__head { display:flex; align-items:center; justify-content:space-between; gap:var(--space-3,12px); flex:none; min-height:32px }
.metric-template-manager__search { flex:1; min-width:0 }
.metric-template-manager__main-actions { flex:none; margin-inline-start:auto }
.metric-template-manager__categories { display:flex; flex-wrap:wrap; flex:none; gap:var(--space-2,8px); padding-bottom:var(--space-3,12px); border-bottom:1px solid var(--line) }
.metric-template-manager__categories button { display:flex; align-items:center; gap:8px; min-height:32px; padding:4px 10px; border:0; border-radius:var(--r-2,6px); background:none; color:var(--ink-2); font:inherit; font-size:13px; cursor:pointer }
.metric-template-manager__categories button:hover { background:var(--bg-hover) }
.metric-template-manager__categories button[aria-pressed="true"] { color:var(--accent); background:var(--accent-soft); font-weight:500 }
.metric-template-manager__categories button:focus-visible { outline:2px solid var(--accent); outline-offset:2px }
.metric-template-manager__categories small { color:var(--ink-3); font-size:11px; font-weight:400 }
.metric-template-manager__gallery { flex:1; min-height:0; min-width:0; overflow:auto; scrollbar-gutter:stable }
.metric-template-manager__empty > h3 { margin:0 0 16px; font-size:var(--fs-16,16px); font-weight:500 }
.metric-template-manager__detail { display:flex; flex-direction:column; height:100%; min-width:0; min-height:0; overflow:hidden; padding:16px 20px; box-sizing:border-box; container:metric-template / inline-size }
.metric-template-manager__editor-head { display:flex; align-items:center; flex:none; gap:var(--space-3,12px); min-height:64px }
.metric-template-manager__editor-head > .template-identity { flex:1 }
.metric-template-manager__editor-head > :deep(.ant-btn) { flex:none }
.metric-template-manager__dirty { flex:none; color:var(--ink-3); font-size:var(--fs-12,12px) }
.metric-template-manager__reference { display:inline-flex; align-items:center; gap:6px; max-width:240px; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; color:var(--ink-3); font-size:var(--fs-12,12px) }
.metric-template-manager__reference > span { min-width:0; overflow:hidden; text-overflow:ellipsis }
.metric-template-manager__close { width:32px; padding:0; color:var(--ink-3) }
.metric-template-manager__detail > :deep(.ant-tabs) { flex:none; min-height:0; margin-top:var(--space-3,12px) }
.metric-template-manager__detail.is-publication > :deep(.ant-tabs) { flex:1 }
.metric-template-manager__workspace { display:flex; flex:1; flex-direction:column; min-width:0; min-height:0; overflow:hidden }
.metric-template-manager__detail :deep(.ant-tabs-content-holder) { min-height:0; overflow:hidden }
.metric-template-manager__detail :deep(.ant-tabs-content) { height:100% }
.metric-template-manager__detail :deep(.ant-tabs-tabpane-active) { height:100%; overflow:auto }
.metric-template-manager__detail :deep(.metric-template-manager__design.ant-tabs-tabpane-active) { display:flex; flex-direction:column; min-height:0; overflow:hidden }
.metric-template-manager__detail :deep(.ant-tabs-nav) { margin-bottom:16px; flex-shrink:0 }
.metric-template-manager__full-code { flex:1; min-height:280px }
.metric-template-manager__editor-tools { display:flex; align-items:center; gap:var(--space-2,8px); padding-left:var(--space-3,12px) }
.metric-template-manager__editor-tools :deep(.ant-btn) { color:var(--ink-3); font-size:var(--fs-12,12px) }
.metric-template-manager__editor-tools :deep(.ant-select) { width:84px }
.metric-template-manager__actions { flex-shrink:0; margin-top:var(--space-3,12px); padding:var(--space-3,12px) 0 0; box-shadow:none }
.metric-template-manager__actions :deep(.sab-hint) { min-width:max-content }
.metric-template-manager__actions :deep(.sab-actions) { margin-inline-start:auto }
@container metric-template (max-width:760px) {
  .metric-template-manager__dirty { display:none }
  .metric-template-manager__reference { max-width:160px }
  .metric-template-manager__editor-head { gap:8px }
}
@container metric-template (max-width:440px) {
  .metric-template-manager__reference { order:2; max-width:100%; flex:1 1 100% }
  .metric-template-manager__editor-head { flex-wrap:wrap }
  .metric-template-manager__editor-head > .template-identity { flex:1 1 calc(100% - 40px) }
  .metric-template-manager__editor-head > :deep(.ant-btn:not(.metric-template-manager__close)) { order:2 }
  .metric-template-manager__simulate { margin-left:auto }
  .metric-template-manager__editor-tools { padding-left:4px; gap:4px }
  .metric-template-manager__editor-tools :deep(.ant-btn) { max-width:100px; padding:0 4px }
  .metric-template-manager__actions :deep(.sab-actions) { flex-shrink:1; min-width:0; flex-wrap:wrap; justify-content:flex-end }
}
</style>
