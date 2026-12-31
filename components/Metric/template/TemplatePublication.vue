<template>
  <section class="template-publication">
    <header class="template-publication__release">
      <div class="template-publication__status">
        <div><AIcon :type="entity?.released ? 'CheckCircleOutlined' : 'EditOutlined'" /><strong>{{ t(entity?.released ? 'published' : 'draft') }}<template v-if="entity?.released"> r{{ entity.revision || 1 }}</template></strong><StatusTag v-if="pending && entity?.released" status="processing">{{ t('pendingChanges') }}</StatusTag></div>
        <small>{{ t('revisionPublishBrief') }} <a-tooltip :title="t('revisionPublishHint')"><AIcon type="InfoCircleOutlined" /></a-tooltip></small>
      </div>
    </header>
    <MetricDisclosure class="template-publication__outputs" :title="t('publicationOutputs', { count:outputRows.length })" icon="ExportOutlined" default-open>
      <div v-if="outputRows.length" class="template-publication__list">
        <table class="template-publication__output-table" :aria-label="t('publicationOutputs', { count:outputRows.length })">
          <colgroup><col class="template-publication__output-name-col" /><col class="template-publication__output-type-col" /><col /></colgroup>
          <thead>
            <tr><th scope="col">{{ t('outputName') }}</th><th scope="col">{{ t('publicationOutputTypeUnit') }}</th><th scope="col">{{ t('templateDescription') }}</th></tr>
          </thead>
          <tbody>
            <tr v-for="output in outputRows" :key="output.id">
              <th scope="row">{{ output.name }}</th>
              <td>{{ output.metadata || '—' }}</td>
              <td>{{ output.description || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </MetricDisclosure>
    <template v-if="entity?.released">
      <div class="template-publication__tools">
        <h4><AIcon type="LinkOutlined" />{{ t('templateUses') }}<span class="template-publication__count">{{ referenceCount }}</span></h4>
        <a-tooltip :title="t('revisionApplyHint')"><AIcon type="InfoCircleOutlined" class="template-publication__help" /></a-tooltip>
        <j-permission-button :has-permission="readable" type="text" size="small" :loading="updates.loading.value" :disabled="updates.applying.value || saving" @click="updates.load"><AIcon type="ReloadOutlined" />{{ t('refresh') }}</j-permission-button>
      </div>
      <a-alert v-if="updates.referenceError.value" type="warning" show-icon :message="t('referenceQueryFailed')" role="alert">
        <template #action><j-permission-button :has-permission="readable" size="small" :disabled="updates.applying.value || saving" @click="updates.loadMore">{{ t('retry') }}</j-permission-button></template>
      </a-alert>
      <MetricRequestFailure v-if="updates.error.value" :description="updates.error.value" />
      <div v-if="updates.targetRevision.value !== entity.revision" class="template-publication__target">
        <AIcon type="HistoryOutlined" />{{ t('publicationTarget', { revision:updates.targetRevision.value }) }}
        <j-permission-button :has-permission="editable" type="link" size="small" :disabled="updates.applying.value" @click="chooseRevision(entity.revision || 1)">{{ t('publicationLatest') }}</j-permission-button>
      </div>
      <div v-if="updates.selectedIds.value.length" class="template-publication__selection" role="status">
        <span>{{ t('publicationSelected', { count:updates.selectedIds.value.length }) }}</span>
        <j-permission-button :has-permission="editable" size="small" :loading="updates.applying.value" :disabled="saving" @click="updates.apply(false)">{{ t('applySelected') }}</j-permission-button>
        <a-popconfirm :disabled="!editable || saving || updates.applying.value" :title="t('applyAllConfirm')" :ok-text="t('applyAll')" :cancel-text="t('cancel')" @confirm="updates.apply(true)"><j-permission-button :has-permission="editable" type="text" size="small" :disabled="updates.applying.value || saving">{{ t('applyAll') }}</j-permission-button></a-popconfirm>
        <a-button type="text" size="small" :disabled="updates.applying.value" @click="updates.selectedIds.value = []">{{ t('publicationClear') }}</a-button>
      </div>
      <small v-if="updates.summary.value.saved || updates.summary.value.failed" role="status">{{ t('applySummary', updates.summary.value) }}</small>
      <a-spin :spinning="updates.loading.value">
        <div v-if="updates.referencesLoaded.value && !updates.references.value.length && !updates.loading.value" class="template-publication__list template-publication__empty-uses" role="status">{{ t('noTemplateUses') }}</div>
        <div v-if="selectable.length" class="template-publication__select-all"><a-checkbox :checked="allSelected" :indeterminate="!allSelected && selectable.some(item => updates.selectedIds.value.includes(item.id!))" :disabled="!editable || updates.applying.value" @update:checked="selectVisible">{{ t('publicationSelectVisible') }}</a-checkbox></div>
        <div v-if="updates.references.value.length" class="template-publication__list">
          <article v-for="config in updates.references.value" :key="config.id" class="template-publication__reference">
            <a-checkbox :checked="updates.selectedIds.value.includes(config.id!)" :disabled="!editable || updates.applying.value || !canApply(config)" :aria-label="referenceName(config)" @update:checked="select(config.id!, $event)" />
            <div class="template-publication__identity" :title="config.id">
              <strong>{{ referenceName(config) }}</strong>
              <small><AIcon :type="dimension(config)?.icon || 'DatabaseOutlined'" /><span>{{ ownerName(config) }}</span><span class="template-publication__kind">{{ dimensionLabel(config) }}</span></small>
            </div>
            <div class="template-publication__version"><span>r{{ config.templateRevision || 1 }}</span><small :class="{ 'is-current':isApplied(config) }"><AIcon :type="isApplied(config) ? 'CheckCircleOutlined' : 'SyncOutlined'" />{{ t(isApplied(config) ? 'publicationApplied' : updates.targetRevision.value === entity.revision ? 'updateAvailable' : 'publicationDifferent') }}</small></div>
            <j-permission-button :has-permission="editable" type="link" size="small" :disabled="updates.applying.value || saving || !canApply(config)" @click="updates.apply(false, [config.id!])">{{ t(updates.outcomes.value[config.id!]?.error ? 'retry' : updates.targetRevision.value === entity.revision ? 'publicationUpdate' : 'publicationApplyRevision') }}</j-permission-button>
            <small v-if="updates.outcomes.value[config.id!]?.error" role="alert" class="template-publication__feedback template-publication__failure">{{ updates.outcomes.value[config.id!].error }}</small>
            <small v-else-if="updates.outcomes.value[config.id!]?.state" class="template-publication__feedback">{{ t('applyState_' + updates.outcomes.value[config.id!].state) }}</small>
          </article>
        </div>
      </a-spin>
      <a-button v-if="updates.hasMore.value && !updates.referenceError.value" type="text" :loading="updates.loading.value" :disabled="updates.applying.value || saving" @click="updates.loadMore">{{ t('loadMore') }}</a-button>
      <footer class="template-publication__footer">
        <MetricDisclosure :title="t('revisionHistory')" icon="HistoryOutlined">
          <div v-for="revision in updates.revisions.value" :key="revision.revision" class="template-publication__history"><b>r{{ revision.revision }}</b><time>{{ time(revision.publishedAt) }}</time><StatusTag v-if="revision.revision === entity.revision">{{ t('currentRevision') }}</StatusTag><j-permission-button :has-permission="editable" type="link" size="small" :disabled="updates.applying.value || saving || revision.revision === updates.targetRevision.value" @click="chooseRevision(revision.revision)">{{ t('publicationChooseRevision') }}</j-permission-button></div>
          <a-button v-if="updates.hasMoreRevisions.value" type="text" :loading="updates.loadingRevisions.value" :disabled="updates.applying.value || saving" @click="updates.loadRevisions">{{ t('loadMore') }}</a-button>
        </MetricDisclosure>
        <slot />
      </footer>
    </template>
  </section>
</template>
<script setup lang="ts">
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import MetricRequestFailure from '../MetricRequestFailure.vue'
import { templateUnitText } from './durationPresentation'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { i18nText } from '@jetlinks-web-core/components/I18n/text'
import { metricMessages } from '../messages'
import { parameterTypeKeys } from '../parameterPresentation'
import { metricValueSchema, metricValueUnit } from '../valueSemantics'
import { metricDateText as time } from '../time'
import { useMetricResources } from '../extensions/useMetricResources'
import MetricDisclosure from '../MetricDisclosure.vue'
import { useTemplateReferenceLabels } from './useTemplateReferenceLabels'
import type { MetricConfig, MetricTemplate, MetricTemplateEntity } from '../types'
import type { useTemplateUpdates } from './useTemplateUpdates'
const props = defineProps<{ template: MetricTemplate; entity?: MetricTemplateEntity; editable: boolean; readable: boolean; pending: boolean; saving: boolean; updates: ReturnType<typeof useTemplateUpdates> }>()
const { t, locale } = useI18n({ useScope: 'local', messages: metricMessages })
// 待发布时预览当前草稿，只展示声明的类型、单位和说明，不使用试算值。
const outputRows = computed(() => props.template.outputs.map(output => {
  const type = output.valueType || metricValueSchema(props.template, output.metricId)?.type
  const typeKey = type === 'date' ? 'inputDateType' : typeof type === 'string' && Object.hasOwn(parameterTypeKeys, type) ? parameterTypeKeys[type] : undefined
  const unit = templateUnitText(metricValueUnit(props.template, output.metricId), t)
  const hints = Object.fromEntries(Object.entries(output.displayHint || {}).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
  const description = i18nText(hints.zh?.trim(), hints, String(locale.value)).trim()
  return { id:output.metricId, name:output.label?.trim() || t('unnamedOutput'), metadata:[typeKey && t(typeKey), unit].filter(Boolean).join(' · '), description }
}))
const resources = useMetricResources()
const dimensions = computed(() => resources.value.dimensions.map(item => item.provider))
const referenceCount = computed(() => {
  const { referencesLoaded, references, referenceError, hasMore } = props.updates
  if (!props.readable || !referencesLoaded.value || referenceError.value) return '—'
  return String(references.value.length) + (hasMore.value ? '+' : '')
})
const ownerName = useTemplateReferenceLabels(computed(() => props.updates.references.value), dimensions)
const dimension = (config: MetricConfig) => dimensions.value.find(item => item.ownerType === config.ownerType)
const dimensionLabel = (config: MetricConfig) => { const label = dimension(config)?.label; return typeof label === 'function' ? label() : label || config.ownerType }
const referenceName = (config: MetricConfig) => config.name || props.template.name || props.template.id
const isApplied = (config: MetricConfig) => (config.templateRevision || 1) === props.updates.targetRevision.value
// 保存可能已经成功但装载失败；同修订仍允许使用最新 CAS 重试。
const canApply = (config: MetricConfig) => !isApplied(config) || !!props.updates.outcomes.value[config.id!]?.error
const selectable = computed(() => props.updates.references.value.filter(item => item.id && canApply(item)))
const allSelected = computed(() => selectable.value.length > 0 && selectable.value.every(item => props.updates.selectedIds.value.includes(item.id!)))
function select(id: string, checked: boolean) {
  if (!props.editable || props.updates.applying.value) return
  const ids = props.updates.selectedIds
  ids.value = checked ? [...ids.value, id] : ids.value.filter(value => value !== id)
}
function selectVisible(checked: boolean) {
  if (!props.editable || props.updates.applying.value) return
  props.updates.selectedIds.value = checked ? selectable.value.map(item => item.id!) : []
}
function chooseRevision(revision: number) {
  if (!props.editable || props.updates.applying.value) return
  props.updates.targetRevision.value = revision
  props.updates.selectedIds.value = []
}
</script>
<style scoped lang="less">
.template-publication {
  display: grid;
  gap: var(--space-3);
  max-width: 70rem;
  margin: 0 auto;
  padding: 2px 0;
  width: 100%;
  font-size: var(--fs-13);
}
.template-publication__release {
  padding-bottom: var(--space-1);
}
.template-publication__status > div,
.template-publication__tools,
.template-publication__tools h4 {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.template-publication__status strong {
  font-size: var(--fs-14);
  font-weight: 600;
  color: var(--text-color);
}
.template-publication__status > div > .anticon {
  color: var(--primary-color);
  font-size: var(--fs-14);
}
.template-publication__status small {
  display: block;
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  margin-top: var(--space-1);
}
.template-publication__status :deep(.status-tag) {
  margin: 0;
}
.template-publication__outputs :deep(summary) {
  font-size: var(--fs-13);
  font-weight: 600;
  color: var(--text-color);
}
.template-publication__list {
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--r-2);
  overflow: hidden;
}
.template-publication__output-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  text-align: start;
  line-height: 1.5;
}
.template-publication__output-name-col {
  width: 24%;
}
.template-publication__output-type-col {
  width: 16%;
}
.template-publication__output-table th,
.template-publication__output-table td {
  padding: 0.625rem var(--space-3);
  text-align: start;
  vertical-align: top;
  overflow-wrap: anywhere;
  border: 0;
}
.template-publication__output-table thead th {
  background: transparent;
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  font-weight: 600;
}
.template-publication__output-table tbody tr {
  border-top: 1px solid var(--line);
}
.template-publication__output-table tbody th {
  color: var(--text-color);
  font-weight: 500;
}
.template-publication__output-table td {
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
}
.template-publication__empty-uses {
  display: flex;
  align-items: center;
  min-height: 3.5rem;
  box-sizing: border-box;
  padding: 0.625rem var(--space-3);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
}
.template-publication__tools h4 {
  flex: 1;
  margin: 0;
  font-size: var(--fs-13);
  font-weight: 600;
}
.template-publication__tools h4 > .anticon {
  color: var(--primary-color);
}
.template-publication__count {
  font-variant-numeric: tabular-nums;
  padding: 0 0.375rem;
  border-radius: var(--r-4);
  background: var(--bg-sunken);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  font-weight: 400;
}
.template-publication__help {
  color: var(--text-color-secondary);
}
.template-publication__selection,
.template-publication__target {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  padding: 0.375rem 0.625rem;
  background: var(--bg-sunken);
  border-radius: var(--r-2);
  font-size: var(--fs-12);
}
.template-publication__select-all {
  padding-bottom: var(--space-2);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
}
.template-publication__reference {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 7.25rem auto;
  align-items: center;
  gap: 0.375rem var(--space-3);
  min-height: 3.5rem;
  padding: var(--space-2) var(--space-3);
  box-sizing: border-box;
}
.template-publication__reference + .template-publication__reference {
  border-top: 1px solid var(--line);
}
.template-publication__reference > .template-publication__identity:first-child {
  grid-column: span 2;
}
.template-publication__identity {
  min-width: 0;
}
.template-publication__identity strong {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--fs-13);
  font-weight: 500;
  color: var(--text-color);
}
.template-publication__identity small {
  display: flex;
  align-items: center;
  gap: 0.3125rem;
  min-width: 0;
  font-size: var(--fs-12);
  color: var(--text-color-secondary);
}
.template-publication__identity small > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.template-publication__kind {
  flex: none;
  font-size: var(--fs-12);
  color: var(--text-color-secondary);
}
.template-publication__version {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 0.625rem;
  font-size: var(--fs-12);
  color: var(--text-color-secondary);
  font-variant-numeric: tabular-nums;
}
.template-publication__version small {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  white-space: nowrap;
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
}
.template-publication__version .is-current > .anticon {
  color: var(--success);
}
.template-publication__feedback {
  grid-column: 2/-1;
  font-size: var(--fs-12);
  color: var(--text-color-secondary);
  overflow-wrap: anywhere;
}
.template-publication__failure {
  color: var(--danger);
}
.template-publication__footer {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding-top: 2px;
}
.template-publication__footer > .metric-disclosure {
  flex: 1;
  border-top: 0;
}
.template-publication__history {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: 0.3125rem 0;
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
}
.template-publication__history b {
  color: var(--text-color-secondary);
  font-weight: 500;
}
.template-publication__history :deep(.status-tag) {
  margin: 0;
}
@container metric-template (max-width:37.5rem) {
  .template-publication__output-name-col {
    width: 29%;
  }
  .template-publication__output-type-col {
    width: 23%;
  }
  .template-publication__output-table th,
  .template-publication__output-table td {
    padding: var(--space-2);
  }
}
@media (max-width: 37.5rem) {
  .template-publication__reference {
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 0.3125rem var(--space-2);
  }
  .template-publication__version {
    grid-column: 2;
    grid-row: 2;
  }
  .template-publication__reference > .ant-btn {
    grid-column: 3;
    grid-row: 1/3;
  }
  .template-publication__feedback {
    grid-column: 2/-1;
  }
}
</style>
