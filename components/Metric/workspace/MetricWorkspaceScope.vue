<template>
  <a-alert v-if="sourceError" type="error" show-icon :message="t('sourcePickerUnavailable')" :description="sourceError" />
  <MetricScopePanel ref="panel" fill inline-toolbar :context="panelContext" :pick-source="binding?.pickSource" :initial-reference="initialReference" :initial-template="initialTemplate" @apply-started="emit('applyStarted')" :detail-link-label="detailLinkLabel" @open-object="emit('openObject',$event)" @open-detail-link="(reference:MetricAlarmReference) => emit('openDetailLink', reference)"><template v-if="$slots['object-heading']" #object-heading><slot name="object-heading" /></template><template #object-actions><slot name="object-actions" /></template><template #batch-actions><a-button @click="batchOpen = true"><AIcon type="AppstoreAddOutlined" />{{ t('batchConfigure') }}</a-button></template><template v-if="provider.configurationAction && configurationActionPanel" #configuration-action="{ configuration }">
      <a-menu-item v-if="provider.configurationAction.supports(configuration, context.ownerId)" key="business-config-action" @click="configurationActionPanel.open(configuration)">
        <template #icon><AIcon :type="provider.configurationAction.icon" /></template>
        {{ labelOf(provider.configurationAction.label) }}
      </a-menu-item>
    </template><template #card-actions="{configuration}"><a-menu-item key="configuration-source" @click="configurationDetail?.inspect(configuration,panelContext)"><template #icon><AIcon type="BranchesOutlined" /></template>{{ t('configurationSource') }}</a-menu-item></template></MetricScopePanel>
  <MetricObjectConfiguration ref="configurationDetail" :type-label="typeLabel" @changed="panel?.refresh()" />
  <JlDrawerShell :open="batchOpen" :title="t('batchConfigure')" fullscreen hide-head @update:open="!$event && dismissBatch()">
    <MetricBatchWorkspace v-if="batchOpen" ref="batch" :context="panelContext" :provider="provider" @close="batchOpen = false" @changed="panel?.refresh()" />
  </JlDrawerShell>
  <component :is="binding.host" v-if="binding?.host" />
  <component v-if="provider.configurationAction" :is="provider.configurationAction.panel" :key="context.ownerId"
             ref="configurationActionPanel" :owner-id="context.ownerId" :owner-label="context.label" />
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import MetricScopePanel from '../collection/MetricScopePanel.vue'
import MetricObjectConfiguration from '../configuration/MetricObjectConfiguration.vue'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
const MetricBatchWorkspace = defineAsyncComponent(()=>import('../batch/MetricBatchWorkspace.vue'))
import { errorText } from '../service'
import { useMetricSourceAdapter } from '../source-picker/useMetricSourceAdapter'
import { metricMessages } from '../messages'
import type { MetricConfig, MetricLabel, MetricAlarmReference, MetricTemplateReference, MetricContext, MetricDimensionProvider, MetricReference, MetricSourcePickerBinding,MetricWorkspaceSelection } from '../types'
const configurationActionPanel = ref<{ open: (configuration: MetricConfig) => void }>()
const labelOf = (label: MetricLabel) => typeof label === 'function' ? label() : label
const props = defineProps<{ provider: MetricDimensionProvider; context: MetricContext; initialReference?: MetricReference; initialTemplate?:MetricTemplateReference; detailLinkLabel?: string }>()
const emit = defineEmits<{ (event:'applyStarted'):void; (event: 'openDetailLink', reference: MetricAlarmReference): void;(event:'openObject',value:MetricWorkspaceSelection):void }>()
const { t } = useI18n({ useScope: 'local', messages: metricMessages })
const panel = ref<InstanceType<typeof MetricScopePanel>>(), batch = ref<InstanceType<typeof MetricBatchWorkspace>>()
const configurationDetail=ref<InstanceType<typeof MetricObjectConfiguration>>()
const typeLabel=computed(()=>typeof props.provider.label==='function' ? props.provider.label() : props.provider.label)
const batchOpen = ref(false)
async function dismissBatch() { if (await batch.value?.canLeave()) { batchOpen.value = false; panel.value?.refresh() } }
defineExpose({create:()=>panel.value?.create(),async canLeave(){if(batchOpen.value && !await batch.value?.canLeave())return false;if(!await configurationDetail.value?.canLeave())return false;if(!await panel.value?.canLeave())return false;batchOpen.value=false;return true}})
let binding: MetricSourcePickerBinding | undefined
let sourceError = ''
// This keyed scope owns picker state and its host; switching owner destroys pending source drafts.
try { binding = (props.provider.useSourcePicker || useMetricSourceAdapter)(toRef(props, 'context')) } catch (cause) { sourceError = errorText(cause) }
const panelContext = computed(() => ({ ...props.context, readScopes:props.provider.readScopes?.(), editable: props.context.editable && !sourceError }))
</script>
