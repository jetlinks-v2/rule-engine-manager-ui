<template>
  <section class="object-metric-navigation">
    <a-input-search v-model:value="state.keyword.value" :placeholder="t('searchObjects')" allow-clear @search="state.search" />
    <a-alert v-if="state.selectionError.value" type="error" :message="t('objectSelectionFailed')"><template #action><a-button size="small" @click="state.retry">{{ t('retry') }}</a-button></template></a-alert>
    <StreamList :data="state.rows.value" :item-height="64" :loading="state.loading.value" :error="state.error.value" :has-more="state.hasMore.value" @load-more="state.loadMore" @retry="state.retry">
      <template #renderItem="row"><button type="button" class="object-metric-navigation__item" :aria-pressed="selectedId === row.id" @click="state.select(row.id)"><SelectOption :label="row.name" :description="row.id" :icon="icon" /><AIcon v-if="selectedId === row.id" type="CheckOutlined" /></button></template>
    </StreamList>
  </section>
</template>
<script setup lang="ts">
import { toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import StreamList from '@jetlinks-web-core/components/StreamList/index.vue'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import { metricMessages } from '../messages'
import type { MetricObjectSelection, MetricSelectionOrigin } from '../types'
import { useObjectMetricNavigator } from './useObjectMetricNavigator'
const props=defineProps<{objectType:string;selectedId?:string;icon?:string}>()
const emit=defineEmits<{select:[value:MetricObjectSelection | undefined,origin:MetricSelectionOrigin]}>()
const {t}=useI18n({useScope:'local',messages:metricMessages})
const state=useObjectMetricNavigator(toRef(props,'objectType'),toRef(props,'selectedId'),(value,origin)=>emit('select',value,origin))
</script>
<style scoped>
.object-metric-navigation { height:100%; min-height:0; display:flex; flex-direction:column; gap:var(--space-2,8px) }
.object-metric-navigation__item { display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%; min-height:64px; padding:8px 12px; text-align:start; border:0; border-radius:6px; background:transparent; color:inherit; cursor:pointer }
.object-metric-navigation__item:hover,.object-metric-navigation__item:focus-visible { background:var(--bg-hover) }
.object-metric-navigation__item[aria-pressed='true'] { background:var(--bg-hover); color:var(--primary-color) }
</style>
