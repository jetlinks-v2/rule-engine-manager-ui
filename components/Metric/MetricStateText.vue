<template>
  <StatusTag appearance="text" class="metric-state-text" :status="tone" :style="tone === 'default' ? { '--status-tag-color': color } : undefined" :text="text" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import StatusTag, { type StatusTagStatus } from '@jetlinks-web-core/components/StatusTag/index.vue'

const props = defineProps<{ text: string; color: string }>()
// 兼容已有模板声明的色值；同义状态共享设备标签的颜色，额外色值仍按模板展示。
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
  white-space:normal;
  overflow-wrap:anywhere;
}
</style>
