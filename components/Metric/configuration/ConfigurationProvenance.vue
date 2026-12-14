<template>
  <section class="configuration-provenance">
    <header><div><h3>{{ detail.row.name }}</h3><p v-if="detail.label">{{ detail.label }}</p></div><a-tag :color="detail.cell.status === 'disabled' ? undefined : 'blue'">{{ t(detail.cell.status) }}</a-tag></header>
    <a-alert v-if="detail.cell.restricted" type="info" show-icon :message="t('restricted')" />
    <a-alert v-if="detail.cell.status === 'conflict' || detail.cell.status === 'multiple'" type="warning" show-icon :message="t('duplicateHint')" />
    <h4>{{ t('provenance') }}</h4>
    <a-empty v-if="!detail.cell.sources.length" :description="t('noSource')" />
    <section v-for="source in detail.cell.sources" :key="source.configuration.id" class="configuration-provenance__source" :class="{current:detail.cell.current.some(item=>item.configuration.id===source.configuration.id)}">
      <div class="configuration-provenance__title"><AIcon :type="source.configuration.scope === 'type' ? 'GlobalOutlined' : source.configuration.scope === 'children' ? 'ClusterOutlined' : 'EnvironmentOutlined'" /><b>{{ source.configuration.name || detail.label || t('configurationName') }}</b><a-tag v-if="detail.cell.current.some(item=>item.configuration.id===source.configuration.id)">{{ t('current') }}</a-tag></div>
      <p>{{ t(source.configuration.scope === 'type' ? 'typeDefault' : source.configuration.scope === 'children' ? 'children' : 'single') }} · {{ t(source.configuration.state) }}</p>
      <ConfigurationSettings v-if="source.settings?.length" :settings="source.settings" />
      <p v-else>{{ t('defaultParameters') }}</p>
      <div class="configuration-provenance__actions" v-if="editable && source.manageable">
        <a-button size="small" @click="emit('edit',source.configuration)">{{ t('edit') }}</a-button>
        <a-button size="small" :loading="busy" @click="emit('state',source.configuration)">{{ t(source.configuration.state === 'enabled' ? 'disable' : 'enable') }}</a-button>
        <a-popconfirm v-if="source.configuration.scope === 'single'" :title="t(detail.cell.sources.some(item=>item.configuration.scope !== 'single') ? 'restoreConfirm' : 'removeConfirm')" @confirm="emit('remove',source.configuration)"><a-button size="small" :disabled="busy">{{ t(detail.cell.sources.some(item=>item.configuration.scope !== 'single') ? 'restore' : 'removeIndividual') }}</a-button></a-popconfirm>
      </div>
    </section>
    <a-button v-if="editable && detail.cell.current.length === 1 && detail.cell.current[0].configuration.scope !== 'single' && detail.cell.current[0].configuration.targetType === targetType" type="primary" @click="emit('adjust')">{{ t('adjust') }}</a-button>
  </section>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ConfigurationCell, ConfigurationRow } from './api'
import type { MetricConfig } from '../types'
import { configurationMessages } from './messages'
import ConfigurationSettings from './ConfigurationSettings.vue'
defineProps<{detail:{row:ConfigurationRow;cell:ConfigurationCell;label?:string};targetType:string;editable:boolean;busy:boolean}>()
const emit = defineEmits<{edit:[config:MetricConfig];state:[config:MetricConfig];remove:[config:MetricConfig];adjust:[]}>()
const {t}=useI18n({useScope:'local',messages:configurationMessages})
</script>
<style scoped>
.configuration-provenance{padding:20px;overflow:auto;height:100%;font-size:13px}
.configuration-provenance header{display:flex;align-items:center;gap:12px}.configuration-provenance header p{color:var(--ink-3);font-size:12px;margin:4px 0 0}
.configuration-provenance h3{font-size:16px;margin:0;overflow-wrap:anywhere}.configuration-provenance h4{margin:24px 0 12px;font-size:13px}
.configuration-provenance>.ant-alert{margin-top:16px}
.configuration-provenance__source{border-left:2px solid var(--line);padding:0 0 20px 16px;margin-bottom:12px}.configuration-provenance__source.current{border-color:var(--accent)}
.configuration-provenance__title{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.configuration-provenance__title b{font-weight:500}.configuration-provenance__source p{color:var(--ink-3);font-size:12px;margin:8px 0}
.configuration-provenance__actions{display:flex;gap:8px;flex-wrap:wrap}
</style>
