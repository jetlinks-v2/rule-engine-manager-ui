<template>
  <PageChrome flush>
    <div v-if="loading" class="metric-navigation-loading" aria-busy="true">
      <SkeletonText v-for="width in [52, 76, 64, 84]" :key="width" :width="width" />
    </div>
    <SlantedTabs v-else :active-key="selection?.ownerType || ''" :options="options" :aria-label="t('chooseDimension')" @change="value=>value ? emit('dimension',String(value)) : emit('overview')" />
  </PageChrome>
</template>
<script setup lang="ts">
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {PageChrome,SlantedTabs} from '@jetlinks-web-core/components'
import { metricMessages } from '../messages'
import type { RegisteredMetricDimension } from '../extensions/registry'
import type { MetricWorkspaceSelection } from '../types'
const props=defineProps<{loading?:boolean;dimensions:RegisteredMetricDimension[];selection?:MetricWorkspaceSelection}>()
const emit = defineEmits<{ (event:'overview'):void; (event: 'dimension', value: string): void }>()
const { t } = useI18n({ useScope: 'local', messages: metricMessages })
const options=computed(()=>[
  {key:'',label:t('overviewTitle'),icon:'DashboardOutlined'},
  ...props.dimensions.map(item=>({key:item.provider.ownerType,
    label:typeof item.provider.label==='function'?item.provider.label():item.provider.label,
    icon:item.provider.icon || 'AppstoreOutlined',
  })),
])
</script>
<style scoped lang="less">
.metric-navigation-loading {
  display: flex;
  align-items: center;
  height: 2.5rem;
  gap: var(--space-7);
  padding-inline: var(--space-4);
  overflow: hidden;
}
</style>
