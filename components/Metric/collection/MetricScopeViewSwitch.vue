<template>
  <a-dropdown :trigger="['click']">
    <a-button type="text" size="small" class="metric-scope-panel__view-switch">
      <AIcon :type="current==='metrics' ? 'DashboardOutlined' : 'BarChartOutlined'" />{{ t(current==='metrics' ? 'metric' : 'overview') }}<AIcon type="DownOutlined" />
    </a-button>
    <template #overlay>
      <a-menu class="metric-scope-panel__view-menu" :selected-keys="[current]" @click="change(String($event.key))">
        <a-menu-item key="metrics"><SelectOption :label="t('metric')" icon="DashboardOutlined" /></a-menu-item>
        <a-menu-item key="overview"><SelectOption :label="t('overview')" icon="BarChartOutlined" /></a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import { collectionMessages } from './messages'

const props = defineProps<{ mode: 'metrics' | 'overview' | 'members' }>()
const emit = defineEmits<{ change: [mode: 'metrics' | 'overview'] }>()
const { t } = useI18n({ useScope: 'local', messages: collectionMessages })
const current = computed(() => props.mode === 'metrics' ? 'metrics' : 'overview')
function change(mode: string) {
  if (mode === 'metrics' || mode === 'overview') emit('change', mode)
}
</script>
<style scoped>
.metric-scope-panel__view-switch{flex:none;color:var(--ink-2)}
</style>
