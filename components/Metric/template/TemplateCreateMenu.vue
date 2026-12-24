<template>
  <a-dropdown :trigger="['click']" placement="bottomRight" :disabled="blocked">
    <j-permission-button :has-permission="editable" :disabled="disabled" type="primary"><AIcon type="PlusOutlined" />{{ t('newTemplate') }}<AIcon type="DownOutlined" /></j-permission-button>
    <template #overlay>
      <a-menu class="metric-template-create-menu">
        <a-menu-item :disabled="blocked" key="blank" @click="!blocked && emit('blank')"><SelectOption :label="t('createBlankTemplate')" icon="FileAddOutlined" :description="t('createBlankTemplateHint')" /></a-menu-item>
        <a-menu-item :disabled="blocked" key="example" @click="!blocked && emit('example')"><SelectOption :label="t('createFromTemplateExample')" icon="ExperimentOutlined" :description="t('createFromTemplateExampleHint')" /></a-menu-item>
        <a-menu-item :disabled="blocked" key="copy" @click="!blocked && emit('copy')"><SelectOption :label="t('copyPublishedTemplate')" icon="CopyOutlined" :description="t('copyPublishedTemplateHint')" /></a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import { metricMessages } from '../messages'

const props = defineProps<{ editable: boolean; disabled?: boolean }>()
const blocked = computed(() => !props.editable || props.disabled)
const emit = defineEmits<{ blank: []; example: []; copy: [] }>()
const { t } = useI18n({ useScope: 'local', messages: metricMessages })
</script>
<style scoped lang="less">
.metric-template-create-menu {
  max-width: min(22.5rem, calc(100vw - 2rem));
}
</style>
