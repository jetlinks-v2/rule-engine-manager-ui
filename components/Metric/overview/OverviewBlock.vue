<template>
  <section class="overview-block">
    <header v-if="title || $slots.title || $slots.actions"><h3><slot name="title">{{ title }}</slot></h3><div class="overview-block__actions"><slot name="actions" /></div></header>
    <a-skeleton v-if="loading" active :paragraph="{rows:2}" />
    <MetricRequestFailure v-else-if="error" :message="t('unavailable')" :description="error"><template #action><a-button type="text" size="small" @click="emit('retry')">{{ t('retry') }}</a-button></template></MetricRequestFailure>
    <slot v-else />
  </section>
</template>
<script setup lang="ts">
import MetricRequestFailure from '../MetricRequestFailure.vue'
defineProps<{title?:string;loading?:boolean;error?:string}>()
const emit=defineEmits<{(event:'retry'):void}>()
import {useI18n} from 'vue-i18n'
import {runtimeMessages} from './runtimeMessages'
const {t}=useI18n({useScope:'local',messages:runtimeMessages})
</script>
<style scoped>
.overview-block{min-width:0;padding:12px 14px;background:var(--bg);border:1px solid var(--line);border-radius:6px}
header{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;min-height:24px;margin-bottom:10px}
h3{font-size:14px;font-weight:600;color:var(--ink-1);margin:0}
.overview-block__actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
</style>
