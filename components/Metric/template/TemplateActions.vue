<template>
  <a-dropdown :trigger="['click']" placement="bottomRight" :disabled="blocked">
    <j-permission-button :has-permission="editable" type="text" size="small" :disabled="disabled" :aria-label="t('publicationMore')" :title="t('publicationMore')"><AIcon type="MoreOutlined" /><template v-if="!card">{{ t('publicationMore') }}</template></j-permission-button>
    <template #overlay>
      <a-menu class="metric-template-actions__menu">
        <a-menu-item :disabled="blocked" v-if="card" key="edit" @click="!blocked && emit('edit')"><template #icon><AIcon type="EditOutlined" /></template>{{ t('edit') }}</a-menu-item>
        <a-menu-item :disabled="blocked" v-if="entity.released" key="version" @click="!blocked && emit('newVersion')"><template #icon><AIcon type="BranchesOutlined" /></template>{{ t('newVersion') }}</a-menu-item>
        <a-menu-item :disabled="blocked" v-if="entity.released" key="availability" @click="!blocked && emit('availability', !entity.available)"><template #icon><AIcon :type="entity.available ? 'StopOutlined' : 'CheckCircleOutlined'" /></template>{{ t(entity.available ? 'unavailableAction' : 'available') }}</a-menu-item>
        <a-menu-item :disabled="blocked" key="deleteVersion" :danger="true" @click="!blocked && emit('remove')"><template #icon><AIcon type="DeleteOutlined" /></template>{{ t(entity.released ? 'deleteTemplateVersion' : 'deleteDraft') }}</a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { metricMessages } from '../messages'
import type { MetricTemplateEntity } from '../types'

const props = defineProps<{ editable: boolean; entity: Pick<MetricTemplateEntity, 'released' | 'available'>; card?: boolean; disabled?: boolean }>()
const blocked = computed(() => !props.editable || props.disabled)
const emit = defineEmits<{ edit: []; newVersion: []; availability: [available: boolean]; remove: [] }>()
const { t } = useI18n({ useScope: 'local', messages: metricMessages })
</script>
<style scoped lang="less">
.metric-template-actions__menu.ant-dropdown-menu {
  min-width: 9.25rem;
  padding-block: var(--space-1);
}
</style>
