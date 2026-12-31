<template>
  <div class="template-catalog-grid" :class="{ 'template-catalog-grid--flat':flat }">
    <section v-for="group in groups" :key="group.id" class="template-catalog">
      <h3 v-if="group.label && !flat">{{ group.label }}</h3>
      <div class="template-catalog__items">
        <div v-for="item in group.items" :key="item.kind === 'template' ? item.entity.id : JSON.stringify([item.starter.providerId,item.starter.id,item.template.version])" class="template-catalog__card" :class="{ 'has-actions':item.kind === 'template' && $slots.actions }">
          <a-tooltip
            :trigger="['hover', 'focus']"
            :open="tooltipItem === item"
            :mouse-enter-delay="0.6"
            placement="bottomLeft"
            :overlay-style="{ maxWidth: 'min(26rem, 50vw)', pointerEvents: 'none' }"
            @open-change="setTooltip(item, $event)"
          >
            <template #title>
              <strong>{{ item.template.name }}</strong>
              <div v-if="catalogDescription(item)">{{ catalogDescription(item) }}</div>
              <div v-if="item.kind === 'starter'">
                {{ item.starter.providerName || t('builtinExamples') }}
                <span v-for="industry in item.starter.industries" :key="industry.id"> · {{ industry.name }}</span>
              </div>
              <div v-if="item.template.outputs.length">{{ t('outputs') }} · {{ outputNames(item.template) }}</div>
            </template>
            <button
              type="button"
              class="template-catalog__item"
              :aria-label="item.template.name"
              @keydown.esc="dismissTooltip(item, $event)"
              @click="select(item)"
            >
              <span class="template-catalog__heading">
                <span class="template-catalog__icon"><AIcon :type="item.icon" /></span>
                <span class="template-catalog__title">
                  <b>{{ item.template.name }}</b>
                  <small v-if="flat">{{ group.label }}</small>
                </span>
              </span>
              <span class="template-catalog__description">{{ catalogDescription(item) }}</span>
              <span class="template-catalog__overview">
                <span>{{ t('inputs') }} <b>{{ item.template.inputDefinitions.length }}</b></span>
                <AIcon type="ArrowRightOutlined" />
                <span>{{ t('calculation') }} <b>{{ item.template.definitions.length }}</b></span>
                <AIcon type="ArrowRightOutlined" />
                <span>{{ t('outputs') }} <b>{{ item.template.outputs.length }}</b></span>
              </span>
              <span v-if="item.kind === 'template'" class="template-catalog__metadata">
                <StatusTag :status="item.entity.released ? 'success' : 'default'">{{ t(item.entity.released ? 'published' : 'draft') }}</StatusTag>
                <span>{{ t('version') }} {{ item.template.version }}</span>
                <span v-if="reference && item.entity.revision">{{ t('referenceRevision', {revision:item.entity.revision}) }}</span>
                <span v-else-if="!reference && item.entity.draft">{{ t('pendingChanges') }}</span>
                <span v-if="!item.entity.available">{{ t('notSelectable') }}</span>
              </span>
            </button>
          </a-tooltip>
          <div v-if="item.kind === 'template' && $slots.actions" class="template-catalog__actions"><slot name="actions" :entity="item.entity" /></div>
        </div>
      </div>
    </section>
  </div>
</template>
<script setup lang="ts">
import { shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { metricMessages } from '../messages'
import { catalogDescription, type TemplateCatalogGroup, type TemplateCatalogItem } from './templateCatalog'
import type { MetricTemplate, MetricTemplateEntity } from '../types'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import { metricOutputName } from '../presentation'
defineProps<{ groups: TemplateCatalogGroup[]; flat?: boolean; reference?:boolean }>()
defineSlots<{ actions?: (props: { entity: MetricTemplateEntity }) => unknown }>()
const emit = defineEmits<{ (event: 'select', item: TemplateCatalogItem): void }>()
const { t } = useI18n({ useScope: 'local', messages: metricMessages })
const tooltipItem = shallowRef<TemplateCatalogItem>()
function setTooltip(item: TemplateCatalogItem, open: boolean) {
  if (open) tooltipItem.value = item
  else if (tooltipItem.value === item) tooltipItem.value = undefined
}
function dismissTooltip(item: TemplateCatalogItem, event: KeyboardEvent) {
  if (tooltipItem.value !== item) return
  event.stopPropagation()
  tooltipItem.value = undefined
}
function select(item: TemplateCatalogItem) {
  tooltipItem.value = undefined
  emit('select', item)
}
function outputNames(template: MetricTemplate) {
  const names = template.outputs.slice(0, 3).map(output => metricOutputName(output, template) || t('unnamedOutput'))
  const remaining = template.outputs.length - names.length
  return names.join(' · ') + (remaining ? ' +' + remaining : '')
}
</script>
<style scoped lang="less">
.template-catalog {
  margin-bottom: var(--space-5);
}
.template-catalog-grid--flat,
.template-catalog__items {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, clamp(19.875rem, 18vw, 22.25rem)), 1fr));
  gap: var(--space-4);
}
.template-catalog-grid--flat .template-catalog,
.template-catalog-grid--flat .template-catalog__items {
  display: contents;
}
.template-catalog h3 {
  margin: 0 0 var(--space-3);
  color: var(--text-color-secondary);
  font-size: var(--fs-14);
  font-weight: 500;
}
.template-catalog__card {
  position: relative;
  display: grid;
  min-width: 0;
}
.template-catalog__card.has-actions .template-catalog__heading {
  padding-inline-end: 2rem;
}
.template-catalog__actions {
  position: absolute;
  inset-block-start: var(--space-4);
  inset-inline-end: var(--space-4);
}
.template-catalog__item {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-3);
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
  padding: var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--r-6);
  background: var(--bg);
  color: var(--text-color);
  text-align: start;
  font: inherit;
  cursor: pointer;
}
.template-catalog__item:hover {
  border-color: var(--info-border);
  box-shadow: var(--shadow-2);
}
.template-catalog__item:focus-visible {
  outline: 2px solid var(--primary-color);
  outline-offset: -2px;
}
.template-catalog__heading {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  min-height: 2.625rem;
}
.template-catalog__heading b,
.template-catalog__description {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.template-catalog__heading b {
  font-size: var(--fs-16);
  font-weight: 600;
  line-height: 1.5;
}
.template-catalog__title {
  min-width: 0;
  flex: 1;
}
.template-catalog__title small {
  display: block;
  font-size: var(--fs-12);
  color: var(--text-color-secondary);
  overflow-wrap: anywhere;
}
.template-catalog__icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: var(--r-5);
  color: var(--info);
  background: var(--info-bg);
  font-size: var(--fs-20);
}
.template-catalog:nth-child(3n+2) .template-catalog__icon {
  color: var(--success);
  background: var(--success-bg);
}
.template-catalog:nth-child(3n) .template-catalog__icon {
  color: var(--warning);
  background: var(--warning-bg);
}
.template-catalog__description {
  min-height: 3em;
  margin-bottom: auto;
  color: var(--text-color-secondary);
  font-size: var(--fs-13);
  line-height: 1.5;
}
.template-catalog__overview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  border-top: 1px solid var(--line);
  padding-top: var(--space-3);
  font-size: var(--fs-12);
  color: var(--text-color-secondary);
}
.template-catalog__overview span { white-space: nowrap; }
.template-catalog__overview b {
  font-weight: 500;
  color: var(--text-color);
  font-variant-numeric: tabular-nums;
}
.template-catalog__metadata {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  line-height: 1.5;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.template-catalog__metadata :deep(.status-tag) {
  flex: none;
}
</style>
