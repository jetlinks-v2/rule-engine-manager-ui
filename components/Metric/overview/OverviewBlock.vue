<template>
  <section class="overview-block" :aria-busy="loading">
    <header v-if="title || $slots.title || $slots.actions"><h3><slot name="title">{{ title }}</slot></h3><div class="overview-block__actions"><slot name="actions" /></div></header>
    <slot v-if="loading && !inlineLoading" name="loading">
      <div aria-hidden="true">
        <div v-for="index in previewSize" :key="index" class="overview-block__row">
          <div class="overview-block__label">
            <SkeletonText :width="[48, 60, 42, 54, 50][index - 1] + '%'" />
            <SkeletonText width="34%" :height="10" />
          </div>
          <SkeletonText :width="56" :height="18" />
        </div>
        <div class="overview-block__bottom"><SkeletonText :width="84" :height="12" /></div>
      </div>
    </slot>
    <MetricRequestFailure v-else-if="error" :message="t('unavailable')" :description="error"><template #action><a-button type="text" size="small" @click="emit('retry')">{{ t('retry') }}</a-button></template></MetricRequestFailure>
    <slot v-else />
  </section>
</template>
<script setup lang="ts">
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import MetricRequestFailure from '../MetricRequestFailure.vue'
withDefaults(defineProps<{title?:string;loading?:boolean;inlineLoading?:boolean;error?:string;previewSize?:number}>(), {previewSize:5})
const emit=defineEmits<{(event:'retry'):void}>()
import {useI18n} from 'vue-i18n'
import {runtimeMessages} from './runtimeMessages'
const {t}=useI18n({useScope:'local',messages:runtimeMessages})
</script>
<style scoped lang="less">
.overview-block {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: var(--space-4) var(--space-5) var(--space-2);
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: var(--r-4);
}
header, .overview-block__actions, .overview-block__row, .overview-block__bottom {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
header, .overview-block__actions {
  flex-wrap: wrap;
  justify-content: space-between;
}
header { min-height: 32px; margin-bottom: var(--space-3); }
h3 { font-size: var(--fs-16); font-weight: 600; color: var(--text-color); margin: 0; }
.overview-block__actions { max-width: 100%; margin-inline-start: auto; }
.overview-block__row, .overview-block__bottom { border-top: 1px solid var(--line); }
.overview-block__row { height: var(--metric-list-row, 68px); }
.overview-block__bottom { min-height: 40px; }
.overview-block__label {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
</style>
