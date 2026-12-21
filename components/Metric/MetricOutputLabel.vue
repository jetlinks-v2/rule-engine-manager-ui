<template>
  <span class="metric-output-label">
    <span class="metric-output-label__text" :title="showLabelTitle ? label : undefined">{{ label }}</span>
    <a-tooltip v-if="hint" :title="hint" :trigger="focusable ? ['hover', 'focus'] : 'hover'">
      <span class="metric-output-label__info" role="img" :aria-label="hint" :tabindex="focusable ? 0 : undefined"><AIcon type="InfoCircleOutlined" aria-hidden="true" /></span>
    </a-tooltip>
  </span>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ label: string; hint?: string; focusable?: boolean; showLabelTitle?: boolean }>(), { showLabelTitle: true })
</script>

<style scoped>
.metric-output-label { display:inline-flex; align-items:baseline; gap:4px; min-width:0; max-width:100%; }
.metric-output-label__text { min-width:0; overflow-wrap:anywhere; }
.metric-output-label__info { flex:none; color:var(--ink-3); line-height:1; }
</style>
