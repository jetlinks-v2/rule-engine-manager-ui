<template>
  <span class="metric-state-text" :class="{ 'is-primary':primary }">
    <i v-if="color" class="metric-state-text__dot" :style="{ backgroundColor:color }" aria-hidden="true" />{{ text }}
  </span>
</template>

<script setup lang="ts">
defineProps<{ text: string; color?: string; primary?: boolean }>()
</script>

<style scoped>
.metric-state-text { color:inherit }
.metric-state-text.is-primary { font-size:var(--fs-32,32px); font-weight:600; line-height:1.4; letter-spacing:-.5px }
.metric-state-text__dot { display:inline-block; width:8px; height:8px; border-radius:50%; margin-inline-end:6px; vertical-align:.12em }
.is-primary > .metric-state-text__dot { width:10px; height:10px; margin-inline-end:8px }
</style>
