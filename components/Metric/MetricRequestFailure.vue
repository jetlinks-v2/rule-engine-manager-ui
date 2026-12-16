<template>
  <div v-if="showStatus || $slots.action" class="metric-request-recovery" role="status">
    <span>{{ title }}</span><slot name="action" />
  </div>
</template>
<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { metricMessages } from './messages'
import { metricErrorDescription, notifyMetricError } from './metricErrorNotification'

const props = defineProps<{ message?: string; description?: string; showStatus?: boolean }>()
const { t: globalText } = useI18n({ useScope:'global' })
const { t } = useI18n({ useScope:'local', messages:metricMessages })
const title = computed(() => props.message || t('readFailed'))
// Keep recovery actions available after the notification disappears, without repeating raw errors inline.
watch([title, () => props.description], ([message, description]) => {
  const detail = metricErrorDescription(description, () => globalText('comm.api.timeout'))
  notifyMetricError(message, detail, `metric-failure:${message}:${detail || ''}`)
}, { immediate:true })
</script>
<style scoped>
.metric-request-recovery { display:flex; align-items:center; flex-wrap:wrap; gap:var(--space-2,8px); color:var(--ink-3); font-size:var(--fs-12,12px) }
</style>
