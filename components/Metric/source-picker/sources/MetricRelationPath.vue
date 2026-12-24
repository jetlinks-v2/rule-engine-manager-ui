<template>
  <div class="metric-path">
    <template v-for="field in fields" :key="field.start + field.from">
      <div v-if="field.showRelation" class="metric-path__field">
        <span class="metric-path__title">
          {{ names[field.to] || targetHint || t('relatedObject') }}
          <a-button v-if="field.append && extend" type="link" size="small" @click="extend=false">{{ t('cancel') }}</a-button>
        </span>
        <RelationSelector :value="field.relation" :options="field.options"
          @update:value="chooseStep(field,$event)" />
      </div>
      <div v-if="field.reference || field.append && references && field.optionsList.length" class="metric-path__field">
        <span v-if="!field.showRelation">{{ names[field.to] || targetHint || t('referenceStep') }}</span>
        <a-select :value="field.selected" :options="field.optionsList" :loading="pending"
          :aria-label="t('referenceStep')" :placeholder="field.reference ? t('pathUnavailable') : t(field.showRelation ? 'orProperty' : 'viaProperty',{type:names[field.from] || t('currentObject')})"
          allow-clear :show-search="field.optionsList.length>6" option-filter-prop="label"
          @dropdown-visible-change="!$event && (more=undefined)" @change="chooseReference(field,$event)">
          <template v-if="field.hasMore" #dropdownRender="{menuNode}">
            <component :is="menuNode" />
            <div class="metric-path__more" @mousedown.prevent>
              <a-button type="text" block size="small" @click="more=field.expanded ? undefined : field.start">
                {{ t(field.expanded ? 'directPaths' : 'otherPaths') }} <AIcon :type="field.expanded ? 'UpOutlined' : 'DownOutlined'" />
              </a-button>
            </div>
          </template>
        </a-select>
      </div>
    </template>
    <span v-if="targetHint && !pending && !fields.some(field=>field.append && (field.showRelation || field.optionsList.length))" class="metric-path__hint">{{ targetHint }}</span>
    <a-button v-if="failed" type="link" size="small" @click="refresh">{{ t('failed') }}</a-button>
  </div>
</template>
<script setup lang="ts">
import RelationSelector from '@jetlinks-web-core/components/RelationSelector/index.vue'
import type { MetricRelation } from '../../types'
import { useMetricRelationPath, type MetricRelationProps } from './metricRelation'

const props = defineProps<MetricRelationProps>()
const emit = defineEmits<{change:[value?:MetricRelation]}>()
const {t,fields,names,targetHint,extend,more,pending,failed,chooseStep,chooseReference,refresh} =
  useMetricRelationPath(props,value=>emit('change',value))
</script>
<style scoped>
.metric-path,.metric-path__field { display:grid; width:100%; grid-template-columns:minmax(0,1fr); gap:6px; min-width:0 }
.metric-path { gap:12px }
.metric-path__field>span { font-weight:500 }
.metric-path__title { display:flex; align-items:center; justify-content:space-between }
.metric-path__title .ant-btn-link { padding:0; font-size:inherit; height:auto }
.metric-path__more { border-top:1px solid var(--line); margin-top:4px; padding-top:4px }
.metric-path__more .ant-btn { font-size:12px; color:var(--ink-2) }
.metric-path__hint { color:var(--ink-3) }
/* 公共关系选择器由触发按钮和清除按钮组成。两者在此共享项目表单的输入框外观。 */
.metric-path :deep(.relation-selector) {
  position:relative; height:32px; border-radius:var(--shell-field-radius,var(--shell-radius-control));
  background:var(--shell-input-bg); color:var(--ink-1);
}
.metric-path :deep(.relation-selector:not(.is-invalid)) { border-color:transparent }
.metric-path :deep(.relation-selector:hover) { background:var(--shell-input-hover-bg) }
.metric-path :deep(.relation-selector:not(.is-invalid):is(:focus-within,:has([aria-expanded=true]))) {
  background:var(--shell-input-focus-bg); border-color:var(--shell-input-focus-border); box-shadow:var(--shell-input-focus-ring);
}
.metric-path :deep(.relation-selector__trigger.ant-btn) {
  height:100%; padding-inline:var(--space-3); background:transparent !important; box-shadow:none;
}
.metric-path :deep(.relation-selector__down) { color:var(--ink-3); font-size:12px }
.metric-path :deep(.relation-selector__clear.ant-btn) {
  position:absolute; inset-inline-end:6px; width:24px; margin:0; padding:0; opacity:0; color:var(--ink-3);
}
.metric-path :deep(.relation-selector:is(:hover,:focus-within) .relation-selector__clear) { opacity:1 }
.metric-path :deep(.relation-selector:has(.relation-selector__clear):is(:hover,:focus-within) .relation-selector__down) { opacity:0 }
.metric-path .ant-btn-link { justify-self:start; padding-inline:0 }
</style>
