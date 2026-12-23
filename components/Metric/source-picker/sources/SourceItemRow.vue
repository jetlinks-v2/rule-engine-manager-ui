<template>
  <span class="source-row">
    <SelectOption :label="item.name" :icon="item.methods[0].icon || sourceKindIcon(item.methods[0].kind)" />
    <a-tag v-if="recommended" class="source-row__recommendation" color="blue">{{ t('recommendedSource') }}</a-tag>
    <span v-if="reference && preview" class="source-row__preview"><MetricValueView :template="preview.template" :output="preview.output" :value="preview.value" inline hide-quality /><time v-if="previewTime">{{ new Date(previewTime).toLocaleString(String(locale),{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}) }}</time></span>
  </span>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import { metricHostMessages } from '../messages'
import MetricValueView from '../../MetricValue.vue'
import { sourceKindIcon, type SourceItem } from './catalog'
const props=defineProps<{item:SourceItem;selected:boolean;declaration?:boolean;reference?:boolean;recommended?:boolean}>()
const {t,locale}=useI18n({useScope:'local',messages:metricHostMessages})
const preview=computed(()=>props.item.methods[0].preview)
const previewTime=computed(()=>preview.value?.value?.evaluationTime || preview.value?.value?.eventTime)
</script>
<style scoped>
.source-row { display:flex; align-items:center; gap:8px; min-width:0; color:inherit }
.source-row__recommendation { margin-inline-end:0 }
.source-row__preview { display:flex; align-items:center; gap:8px; min-width:0; color:var(--ink-3) }
.source-row__preview time { font-size:12px; white-space:nowrap }
</style>
