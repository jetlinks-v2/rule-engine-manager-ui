<template>
  <header class="metric-panel-header" :class="{'is-inset':inset}">
    <div class="metric-panel-header__identity"><slot name="identity" /></div>
    <div v-if="$slots.actions" class="metric-panel-header__actions"><slot name="actions" /></div>
  </header>
</template>
<script setup lang="ts">
defineProps<{inset?:boolean}>()
</script>
<style scoped>
.metric-panel-header{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;min-width:0}
.metric-panel-header.is-inset{padding:12px 16px 4px}
.metric-panel-header__identity{display:flex;align-items:center;gap:8px;flex:1 1 180px;min-width:0;max-width:100%}
.metric-panel-header__identity :deep(h3),.metric-panel-header__identity :deep(strong){margin:0;font-size:16px;font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.metric-panel-header__identity :deep(small){font-size:12px;font-weight:400;color:var(--ink-3);white-space:nowrap}
.metric-panel-header__actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-left:auto}
</style>
