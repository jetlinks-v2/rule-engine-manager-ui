<template>
  <a-segmented :value="current" :options="options" size="small" class="metric-scope-panel__view-switch" @change="change(String($event))" />
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { collectionMessages } from './messages'

const props = defineProps<{ mode: 'metrics' | 'overview' | 'members' }>()
const emit = defineEmits<{ change: [mode: 'metrics' | 'overview'] }>()
const { t } = useI18n({ useScope: 'local', messages: collectionMessages })
const current = computed(() => props.mode === 'metrics' ? 'metrics' : 'overview')
const options = computed(() => [
  { value: 'metrics', label: t('metric') },
  { value: 'overview', label: t('overview') },
])
function change(mode: string) {
  if (mode === 'metrics' || mode === 'overview') emit('change', mode)
}
</script>
<style scoped>
.metric-scope-panel__view-switch{flex:none}
</style>
