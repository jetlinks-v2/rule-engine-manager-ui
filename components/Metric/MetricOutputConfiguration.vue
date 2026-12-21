<script setup lang="ts">
import MetricRequestFailure from './MetricRequestFailure.vue'
import { useI18n } from 'vue-i18n'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import type { ObjectOperationConfigurationProps } from '@jetlinks-web-core/object-capability/types'
import { useMetricOutputConfiguration } from './objectOperationConfiguration'
const props = defineProps<ObjectOperationConfigurationProps>()
const emit = defineEmits<{ change: [parameters: Record<string, unknown>] }>()
const { t, locale } = useI18n({
  useScope: 'local',
  messages: {
    zh: {
      output: '要读取的指标',
      select: '选择指标及输出',
      retry: '重试'
    },
    en: {
      output: 'Metric to read',
      select: 'Select a metric output',
      retry: 'Retry'
    },
    ja: {
      output: '読み取る指標',
      select: '指標と出力を選択',
      retry: '再試行'
    }
  }
})
const { options, selected, current, loading, error, reload, select } = useMetricOutputConfiguration(
  props,
  (parameters) => emit('change', parameters),
  locale
)
</script>
<template>
  <div class="config-field object-metric-configuration">
    <span>{{ t('output') }}</span>
    <Editable
      type="select"
      :value="selected"
      :component-props="{
        options,
        loading,
        showSearch: true,
        optionFilterProp: 'searchText',
        placeholder: t('select'),
        'aria-label': t('output')
      }"
      @change="select"
    />
    <small v-if="current">{{ current.definitionName }}</small>
    <a-button
      v-if="error"
      type="link"
      size="small"
      :loading="loading"
      @click="reload"
    >
      {{ t('retry') }}
    </a-button>
    <MetricRequestFailure
      v-if="error"
      :description="error"
    />
  </div>
</template>
<style scoped>
.object-metric-configuration {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}
.object-metric-configuration small {
  font-size: var(--fs-12);
  color: var(--ink-2);
}
</style>
