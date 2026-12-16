<template>
  <a-dropdown v-model:open="open" :trigger="['click']" placement="bottomRight">
    <a-button type="primary" :loading="loading"><AIcon type="PlusOutlined" />{{ t('addMetric') }}<AIcon type="DownOutlined" /></a-button>
    <template #overlay>
      <a-menu class="metric-scope-panel__add" @click="choose(String($event.key))">
        <a-menu-item key="new"><SelectOption :label="t('newMetric')" icon="FunctionOutlined" :description="t('newMetricHint')" /></a-menu-item>
        <a-menu-item v-if="allowExisting" key="existing"><SelectOption :label="t('existingMetric')" icon="LinkOutlined" :description="t('existingMetricHint')" /></a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import { collectionMessages } from './messages'

const props = defineProps<{ loading: boolean; allowExisting: boolean }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ choose: [kind: 'new' | 'existing'] }>()
const { t } = useI18n({ useScope: 'local', messages: collectionMessages })
function choose(kind: string) {
  if (kind !== 'new' && !(kind === 'existing' && props.allowExisting)) return
  open.value = false
  emit('choose', kind)
}
</script>
<style scoped>
.metric-scope-panel__add{max-width:min(360px,calc(100vw - 32px))}
</style>
