<template>
  <PageChrome flush><SlantedTabs :active-key="selection?.ownerType || ''" :options="options" :aria-label="t('chooseDimension')" @change="value=>value ? emit('dimension',String(value)) : emit('overview')" /></PageChrome>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {PageChrome,SlantedTabs} from '@jetlinks-web-core/components'
import { metricMessages } from '../messages'
import type { RegisteredMetricDimension } from '../extensions/registry'
import type { MetricWorkspaceSelection } from '../types'
const props=defineProps<{dimensions:RegisteredMetricDimension[];selection?:MetricWorkspaceSelection}>()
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
