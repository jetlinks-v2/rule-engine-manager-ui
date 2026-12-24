<template>
  <span class="template-reference" :data-reference="metricId" :tabindex="metricId && context ? 0 : undefined"
    @mouseenter="context?.preview(metricId)" @mouseleave="context?.preview()" @focusin="context?.preview(metricId)" @focusout="context?.preview()"
    @keydown.enter.self.stop.prevent="locate">
    <slot />
    <a-button v-if="locatable && metricId && context" type="text" size="small" :aria-label="t('locateReference')" :title="t('locateReference')" @click.stop="locate"><AIcon type="AimOutlined" /></a-button>
  </span>
</template>
<script setup lang="ts">
import { inject, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { metricMessages } from '../messages'
import { templateReferenceKey } from './templateReference'
const props = defineProps<{ metricId?: string; locatable?: boolean }>()
const context = inject(templateReferenceKey, undefined)
const { t } = useI18n({ useScope:'local', messages:metricMessages })
function locate() { if (props.metricId) context?.locate(props.metricId) }
onBeforeUnmount(() => context?.preview())
</script>
<style scoped lang="less">
.template-reference {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  gap: var(--space-1);
  border-radius: var(--r-2);
}
.template-reference:focus-visible {
  outline: 1px dashed var(--primary-color);
  outline-offset: 2px;
}
.template-reference > :deep(.ant-btn) {
  flex: none;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  color: var(--text-color-secondary);
}
</style>
