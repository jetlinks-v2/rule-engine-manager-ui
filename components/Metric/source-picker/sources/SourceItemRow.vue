<template>
  <span class="source-row">
    <span class="source-row__icon" aria-hidden="true"><AIcon :type="item.methods[0].icon || sourceKindIcon(item.methods[0].kind)" /></span>
    <span class="source-row__content" :class="{'source-row__content--single': !hasMeta}">
      <span class="source-row__title">
        <a-tooltip class="source-row__name-wrap" :title="item.name" :trigger="['hover','focus']" :mouse-enter-delay="0.1"><span class="source-row__name">{{ nameText }}</span></a-tooltip>
        <small v-if="unitText" class="source-row__unit">{{ unitText }}</small>
        <a-tag v-if="recommended" class="source-row__recommendation" color="blue">{{ t('recommendedSource') }}</a-tag>
      </span>
      <span v-if="hasMeta" class="source-row__meta">
        <small v-if="capability" class="source-row__capability">{{ capability }}</small>
        <span v-if="reference && preview" class="source-row__preview"><MetricValueView :template="preview.template" :output="preview.output" :value="preview.value" inline hide-quality /><time v-if="previewTime">{{ new Date(previewTime).toLocaleString(String(locale),{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}) }}</time></span>
      </span>
    </span>
  </span>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { metricHostMessages } from '../messages'
import MetricValueView from '../../MetricValue.vue'
import { sourceKindIcon, sourceNameWithoutUnit, type SourceItem } from './catalog'
const props=defineProps<{item:SourceItem;selected:boolean;declaration?:boolean;reference?:boolean;recommended?:boolean;unit?:string;capability?:string}>()
const {t,locale}=useI18n({useScope:'local',messages:metricHostMessages})
const unitText=computed(()=>props.unit?.trim() || '')
const nameText=computed(()=>sourceNameWithoutUnit(props.item.name,unitText.value))
const preview=computed(()=>props.item.methods[0].preview)
const previewTime=computed(()=>preview.value?.value?.evaluationTime || preview.value?.value?.eventTime)
const hasMeta=computed(()=>!!props.capability || !!(props.reference && preview.value))
</script>
<style scoped>
.source-row { display:grid; grid-template-columns:20px minmax(0,1fr); column-gap:8px; width:100%; flex:1; min-width:0; color:inherit }
.source-row__icon { display:flex; align-self:stretch; align-items:center; justify-content:center; width:20px; min-height:0; color:var(--ink-3); font-size:16px; line-height:18px }
.source-row__content { display:grid; grid-template-rows:auto auto; gap:2px; min-width:0; align-content:center }
.source-row__content--single { grid-template-rows:auto }
.source-row__title,.source-row__meta { display:flex; align-items:center; min-width:0; gap:8px; line-height:18px }
.source-row__title { gap:4px; overflow:hidden }
.source-row__name-wrap { flex:0 1 auto; min-width:0; overflow:hidden }
.source-row__name { display:block; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:inherit }
.source-row__unit { flex:none; max-width:min(8rem, 40%); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--ink-3); font-size:12px }
.source-row__recommendation { flex:none; margin-inline-end:0 }
.source-row__meta { color:var(--ink-3); font-size:12px }
.source-row__capability { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.source-row__preview { display:flex; align-items:center; gap:8px; min-width:0 }
.source-row__preview time { font-size:12px; white-space:nowrap }
</style>
