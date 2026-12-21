<template>
  <JlDrawerShell :open="open && !work.editor.value" :title="t('provenance')" :width="760" @update:open="!$event && close()">
    <a-spin v-if="work.loading.value" />
    <MetricRequestFailure v-if="work.error.value" :description="work.error.value"><template #action><a-button type="link" size="small" @click="retry">{{ t('retry') }}</a-button></template></MetricRequestFailure>
    <ConfigurationProvenance v-if="work.detail.value" :detail="work.detail.value" :target-type="context?.ownerType || ''" :editable="!!context?.editable" :busy="work.busy.value" @edit="work.edit" @state="changeState" @remove="remove" @adjust="work.adjust" />
    <a-empty v-else-if="!work.loading.value && !work.error.value" :description="t('noSource')" />
  </JlDrawerShell>
  <JlDrawerShell :open="!!work.editor.value" :title="t('edit')" fullscreen hide-head @update:open="!$event && dismissEditor()"><ConfigurationEditor v-if="work.editor.value" ref="editor" :key="JSON.stringify([work.editor.value.context.ownerType,work.editor.value.context.ownerId,work.editor.value.configuration?.id])" :session="work.editor.value" :type-label="typeLabel" :impact="work.impact.value" :impact-loading="work.impactLoading.value" :impact-error="work.impactError.value" @preview="work.preview" @saved="saved" @cancel="work.editor.value=undefined" /></JlDrawerShell>
</template>
<script setup lang="ts">
import MetricRequestFailure from '../MetricRequestFailure.vue'
import { ref,toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import ConfigurationEditor from './ConfigurationEditor.vue'
import ConfigurationProvenance from './ConfigurationProvenance.vue'
import { configurationMessages } from './messages'
import { useMetricObjectConfiguration } from './useMetricObjectConfiguration'
import { useTypeActivation } from './useTypeActivation'
import type { MetricConfig } from '../types'
const props=defineProps<{typeLabel:string}>()
const emit=defineEmits<{changed:[]}>()
const {t}=useI18n({useScope:'local',messages:configurationMessages})
const {context,open,work,inspect,close,retry}=useMetricObjectConfiguration(toRef(props,'typeLabel'))
const confirmActivation=useTypeActivation(t)
const editor=ref<InstanceType<typeof ConfigurationEditor>>()
async function dismissEditor(){if(await editor.value?.canLeave())work.editor.value=undefined}
function saved(){close();emit('changed')}
async function changeState(config:MetricConfig){try{if(config.state==='enabled' || await confirmActivation(config,true)){await work.changeState(config);if(!work.error.value)saved()}}catch{work.error.value=t('failed')}}
async function remove(config:MetricConfig){await work.remove(config);if(!work.error.value)saved()}
defineExpose({inspect,async canLeave(){if(work.editor.value && !await editor.value?.canLeave())return false;close();return true}})
</script>
