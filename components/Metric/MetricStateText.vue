<template>
  <StatusTag appearance="text" class="metric-state-text" :status="tone" :style="{ '--status-tag-color': color }" :text="text" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import StatusTag, { type StatusTagStatus } from '@jetlinks-web-core/components/StatusTag/index.vue'

const props = defineProps<{ text: string; color: string }>()
// 保留状态标签的语义，色值与指标趋势图使用同一枚举颜色。
const tones: Record<string, StatusTagStatus> = {
  '#52c41a': 'success',
  '#ff4d4f': 'error',
  '#8c8c8c': 'disabled',
  '#fa8c16': 'warning',
  '#1677ff': 'info',
}
const tone = computed(() => tones[props.color.toLowerCase()] || 'default')
</script>

<style scoped>
.metric-state-text.status-tag--text {
  width:fit-content;
  min-width:0;
  max-width:100%;
  gap:var(--space-1,4px);
  font:inherit;
  color:var(--status-tag-color);
  white-space:normal;
  overflow-wrap:anywhere;
}
</style>
