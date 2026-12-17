<template>
  <section class="metric-batch">
    <header class="metric-batch__head">
      <div class="metric-batch__title"><AIcon type="AppstoreAddOutlined" /><h3>{{ t('batchConfigure') }}</h3><span>{{ t('batchObjectCount',{count:objects.length}) }}</span><a-button v-if="!editing" type="text" :aria-label="t('cancel')" :disabled="busy" @click="close"><AIcon type="CloseOutlined" /></a-button></div>
      <div v-if="!editing" class="metric-batch__selection">
        <span class="metric-batch__label">{{ t('batchChooseObjects') }}</span>
        <a-select mode="multiple" show-search :value="objects.map(object=>object.ownerId)" :options="choices.options.value" :filter-option="false" :loading="choices.loading.value" :disabled="started || checking" :placeholder="t('selectObject')" :max-tag-count="'responsive'" option-label-prop="label" :aria-label="t('selectObject')" @change="choices.change" @search="choices.search" @dropdown-visible-change="$event && choices.load(true)" @popup-scroll="scrollOptions">
          <template #option="option"><SelectOption :label="option.label" :description="option.value" :icon="provider.icon" /></template>
        </a-select>
        <a-button v-if="groups.length" :disabled="!objects.length || started || checking" @click="openCatalog"><AIcon type="PlusOutlined" />{{ t('batchSetMetric') }}</a-button>
      </div>
      <MetricRequestFailure v-if="choices.error.value" :message="t('objectSelectionFailed')" :description="choices.error.value === 'objectSelectionFailed' ? undefined : choices.error.value"><template #action><a-button type="link" @click="choices.load(true)">{{ t('retry') }}</a-button></template></MetricRequestFailure>
    </header>
    <a-alert v-if="sourceError" type="error" show-icon :message="t('sourcePickerUnavailable')" :description="sourceError" />
    <MetricConfigEditor v-if="editing" :key="editing.key" ref="editor" :context="editorContext" :configuration="editing.configuration" :draft-template="editing.template" :pick-source="binding?.pickSource" prepare-only @prepared="prepared" @cancel="editing = undefined" />
    <div v-else ref="body" class="metric-batch__body">
      <a-empty v-if="!groups.length" :description="t('batchEmpty')"><p class="metric-batch__empty-hint">{{ t(objects.length ? 'batchEmptyHint' : 'batchChooseObjectsFirst') }}</p><a-button type="primary" :disabled="!objects.length || checking" @click="openCatalog"><AIcon type="PlusOutlined" />{{ t('batchChooseTemplate') }}</a-button></a-empty>
      <MetricBatchTable v-for="group in groups" :key="group.key" :group="group" :rows="rows.filter(row=>row.groupKey === group.key)" :picker="binding?.pickSource" :editable="state.editable" :issues="state.inputIssues" :busy="busy" :checking="checking" :started="started" :scroll-container="body" @remove="removeGroup(group.key)" @input="state.setInput" @parameter="state.setParameter" @fill="fill" @advanced="edit(undefined,$event)" @reset="resetRow" @reconcile="reconcile" />
    </div>
    <StickyActionBar v-if="!editing && groups.length">
      <template #hint><span v-if="rows.length" role="status" aria-live="polite">{{ incomplete ? t('batchIncompleteRows',{count:incomplete}) : t('batchProgress',{done:completed,total:rows.length,pending:remaining.length}) }}</span></template>
      <a-button v-if="busy" @click="stop">{{ t('batchStop') }}</a-button>
      <template v-else><a-button @click="close">{{ t('close') }}</a-button><a-button :disabled="!pending.length || checking || sourcesLoading || !!incomplete || !context.editable" @click="save(false)">{{ t('saveWithoutEnabling') }}</a-button><a-button type="primary" :disabled="!pending.length || checking || sourcesLoading || !!incomplete || !context.editable" @click="save(true)">{{ t('saveEnable') }}</a-button></template>
    </StickyActionBar>
    <component :is="binding.host" v-if="binding?.host" />
    <JlDrawerShell :open="catalogOpen" :title="t('selectTemplate')" :width="760" @update:open="catalogOpen = $event">
      <a-spin v-if="state.catalogLoading.value" />
      <MetricRequestFailure v-else-if="state.catalogError.value" :description="state.catalogError.value"><template #action><a-button type="link" size="small" @click="state.loadTemplates">{{ t('retry') }}</a-button></template></MetricRequestFailure>
      <MetricConfigCatalog v-else :templates="catalog" :categories="state.categories.value" @select="selectTemplate" />
    </JlDrawerShell>
  </section>
</template>
<script setup lang="ts">
import MetricRequestFailure from '../MetricRequestFailure.vue'
import { computed, onMounted, onScopeDispose, ref, toRef } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Modal } from 'ant-design-vue'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import StickyActionBar from '@jetlinks-web-core/components/StickyActionBar/index.vue'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import MetricConfigEditor from '../MetricConfigEditor.vue'
import MetricConfigCatalog from '../MetricConfigCatalog.vue'
import MetricBatchTable from './MetricBatchTable.vue'
import { useMetricSourceAdapter } from '../source-picker/useMetricSourceAdapter'
import { errorText, templateKey } from '../service'
import { localizedTemplate } from '../template/text'
import { metricMessages } from '../messages'
import { useMetricBatch } from './useMetricBatch'
import { useMetricBatchObjects } from './useMetricBatchObjects'
import type { MetricBatchFillRequest, MetricBatchRow } from './batch'
import type { MetricContext, MetricDimensionProvider, MetricSourcePickerBinding } from '../types'
const props = defineProps<{context:MetricContext;provider:MetricDimensionProvider}>()
const emit = defineEmits<{close:[];changed:[]}>()
const {t,locale} = useI18n({useScope:'local',messages:metricMessages})
const context = toRef(props,'context')
const editor = ref<InstanceType<typeof MetricConfigEditor>>()
const body = ref<HTMLElement>(), catalogOpen = ref(false)
const editorContext = computed(()=>({... (state.editing.value?.context || props.context),editable:props.context.editable}))
let binding:MetricSourcePickerBinding | undefined, sourceError = ''
const sourcePicker = computed(()=>binding?.pickSource)
const state = useMetricBatch(context,sourcePicker,key=>t(key))
try { binding = (props.provider.useSourcePicker || useMetricSourceAdapter)(editorContext) } catch (cause) { sourceError = errorText(cause) }
const {objects,groups,rows,editing,busy,checking,started,pending,remaining,completed,dirty,incomplete,sourcesLoading,edit,prepared,removeGroup,resetRow,save,reconcile,stop} = state
const choices = useMetricBatchObjects(context,props.provider,objects,computed(()=>started.value || busy.value))
const catalog = computed(()=>state.templates.value.map(entity=>({...entity,template:localizedTemplate(entity.template,String(locale.value))})))
function scrollOptions(event:Event) {const element = event.target as HTMLElement;if(element.scrollTop + element.clientHeight >= element.scrollHeight - 8)void choices.load()}
function openCatalog() {catalogOpen.value = true;void state.loadTemplates()}
function selectTemplate(key:string) {const entity = state.templates.value.find(entity=>templateKey(entity.template) === key);if(entity){state.addTemplate(entity);catalogOpen.value = false}}
function fill(targets:MetricBatchRow[],value:MetricBatchFillRequest) {state.fill(targets,value.kind,value.id,value.value,value.source,value.own,value.overwrite)}
async function canLeave() {
  if (busy.value || checking.value || rows.value.some(row=>row.status === 'checking')) return false
  if (editing.value && !await editor.value?.canLeave()) return false
  return !dirty.value || new Promise<boolean>(resolve=>Modal.confirm({title:t('discardEdits'),okText:t('discardChanges'),cancelText:t('keepEditing'),onOk:()=>resolve(true),onCancel:()=>resolve(false)}))
}
async function close() {if(await canLeave()){if(completed.value)emit('changed');emit('close')}}
function beforeUnload(event:BeforeUnloadEvent) {if(busy.value || dirty.value || editing.value){event.preventDefault();event.returnValue = ''}}
onBeforeRouteLeave(canLeave)
onBeforeRouteUpdate(canLeave)
onMounted(()=>window.addEventListener('beforeunload',beforeUnload))
onScopeDispose(()=>window.removeEventListener('beforeunload',beforeUnload))
defineExpose({canLeave})
</script>
<style scoped>
.metric-batch{display:flex;flex-direction:column;height:100%;min-height:0;min-width:0;overflow:hidden;background:var(--panel-background)}
.metric-batch__head{flex:none;padding:16px 20px;border-bottom:1px solid var(--line)}
.metric-batch__title,.metric-batch__selection{display:flex;align-items:center;gap:8px;min-width:0}
.metric-batch__title h3{margin:0;font-size:16px;font-weight:600}.metric-batch__title>span{color:var(--ink-3);font-size:12px}.metric-batch__title>.ant-btn{margin-left:auto}
.metric-batch__selection{margin-top:12px}.metric-batch__selection>.ant-select{flex:1;min-width:0}.metric-batch__selection>.ant-btn{flex:none}
.metric-batch__label{font-size:13px;flex:none;color:var(--ink-2)}.metric-batch__empty-hint{color:var(--ink-3);font-size:13px;margin:0 16px 16px}
.metric-batch__body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain}.metric-batch__body>.ant-empty{margin:64px auto}
@media(max-width:640px){.metric-batch__head{padding:12px}.metric-batch__title{flex-wrap:wrap}.metric-batch__selection{flex-wrap:wrap}.metric-batch__selection>.ant-select{flex-basis:100%}}
</style>
