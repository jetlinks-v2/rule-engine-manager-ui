<template>
  <a-dropdown :trigger="['click']" placement="bottomRight">
    <a-button type="primary"><AIcon type="PlusOutlined" />{{ t('newTemplate') }}<AIcon type="DownOutlined" /></a-button>
    <template #overlay>
      <a-menu class="metric-template-create-menu">
        <a-menu-item key="blank" @click="emit('blank')"><SelectOption :label="t('createBlankTemplate')" icon="FileAddOutlined" :description="t('createBlankTemplateHint')" /></a-menu-item>
        <a-menu-item key="example" @click="emit('example')"><SelectOption :label="t('createFromTemplateExample')" icon="ExperimentOutlined" :description="t('createFromTemplateExampleHint')" /></a-menu-item>
        <a-menu-item key="copy" @click="emit('copy')"><SelectOption :label="t('copyPublishedTemplate')" icon="CopyOutlined" :description="t('copyPublishedTemplateHint')" /></a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import { metricMessages } from '../messages'

const emit = defineEmits<{ blank: []; example: []; copy: [] }>()
const { t } = useI18n({ useScope: 'local', messages: metricMessages })
</script>
<style scoped>
.metric-template-create-menu { max-width:min(360px,calc(100vw - 32px)) }
</style>
