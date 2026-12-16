<template>
  <a-dropdown :trigger="['click']" placement="bottomRight" :disabled="disabled">
    <a-button type="text" size="small" :disabled="disabled" :aria-label="t('publicationMore')" :title="t('publicationMore')"><AIcon type="MoreOutlined" /><template v-if="!card">{{ t('publicationMore') }}</template></a-button>
    <template #overlay>
      <a-menu class="metric-template-actions__menu">
        <a-menu-item v-if="card" key="edit" @click="emit('edit')"><template #icon><AIcon type="EditOutlined" /></template>{{ t('edit') }}</a-menu-item>
        <a-menu-item v-if="entity.released" key="version" @click="emit('newVersion')"><template #icon><AIcon type="BranchesOutlined" /></template>{{ t('newVersion') }}</a-menu-item>
        <a-menu-item v-if="entity.released" key="availability" @click="emit('availability', !entity.available)"><template #icon><AIcon :type="entity.available ? 'StopOutlined' : 'CheckCircleOutlined'" /></template>{{ t(entity.available ? 'unavailableAction' : 'available') }}</a-menu-item>
        <a-menu-item key="deleteVersion" :danger="true" @click="emit('remove')"><template #icon><AIcon type="DeleteOutlined" /></template>{{ t(entity.released ? 'deleteTemplateVersion' : 'deleteDraft') }}</a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { metricMessages } from '../messages'
import type { MetricTemplateEntity } from '../types'

defineProps<{ entity: Pick<MetricTemplateEntity, 'released' | 'available'>; card?: boolean; disabled?: boolean }>()
const emit = defineEmits<{ edit: []; newVersion: []; availability: [available: boolean]; remove: [] }>()
const { t } = useI18n({ useScope: 'local', messages: metricMessages })
</script>
<style scoped>
.metric-template-actions__menu.ant-dropdown-menu {
  min-width:148px;
  padding-block:var(--space-1,4px);
}
</style>
