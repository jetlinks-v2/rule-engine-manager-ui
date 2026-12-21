<template>
  <a-button v-if="action" :type="buttonType ?? 'text'" size="small" class="metric-result-action" :class="{ 'is-default': !buttonType }" :title="label" :aria-label="label" @click="action.run()">
    {{ action.label }}
  </a-button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { MetricCardAction } from './types'

const props = defineProps<{ action?: MetricCardAction; outputName?: string; buttonType?: 'text' | 'link' }>()
const label = computed(() => [props.action?.label, props.outputName].filter(Boolean).join(' · '))
</script>

<style scoped>
.metric-result-action { flex:none; height:24px; padding-inline:4px; font-size:var(--fs-12,12px); }
.metric-result-action.is-default { color:var(--accent); }
</style>
