<template>
  <a-dropdown :trigger="['click']">
    <a-button type="text" size="small" :title="value ? t('updateSecondsHint',{seconds:value/1000}) : t('liveUpdatesHint')"><AIcon :type="value ? 'ClockCircleOutlined' : 'ThunderboltOutlined'" />{{ value ? t('updateSeconds',{seconds:value/1000}) : t('liveUpdates') }}<AIcon type="DownOutlined" /></a-button>
    <template #overlay><a-menu :selected-keys="[String(value)]" @click="emit('update:value',Number($event.key))"><a-menu-item v-for="interval in [0,1000,5000,15000]" :key="String(interval)"><SelectOption :icon="interval ? 'ClockCircleOutlined' : 'ThunderboltOutlined'" :label="interval ? t('updateSeconds',{seconds:interval/1000}) : t('liveUpdates')" :description="interval ? t('updateSecondsHint',{seconds:interval/1000}) : t('liveUpdatesHint')" /></a-menu-item></a-menu></template>
  </a-dropdown>
</template>
<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import {metricMessages} from './messages'
defineProps<{value:number}>()
const emit=defineEmits<{'update:value':[value:number]}>()
const {t}=useI18n({useScope:'local',messages:metricMessages})
</script>
