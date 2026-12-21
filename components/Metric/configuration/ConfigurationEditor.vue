<template>
  <section class="configuration-editor">
    <div v-if="session.context.scope === 'type'" class="configuration-editor__scope">
      <AIcon type="GlobalOutlined" /><div><b>{{ t('typeScope',{type:typeLabel}) }}</b><p>{{ t('typeHint',{type:typeLabel}) }}</p></div>
      <a-popover trigger="click" placement="bottomRight">
        <template #content><div class="configuration-editor__impact">
          <a-spin v-if="impactLoading" />
          <MetricRequestFailure v-else-if="impactError" :description="impactError"><template #action><a-button type="link" size="small" @click="emit('preview')">{{ t('retry') }}</a-button></template></MetricRequestFailure>
          <template v-else><b>{{ t('eligible',{count:impact?.total || 0,type:typeLabel}) }}</b><p>{{ t('impactHint') }}</p><span v-for="row in impact?.data" :key="row.id">{{ row.name }}</span></template>
        </div></template>
        <a-button size="small">{{ t('impact') }}</a-button>
      </a-popover>
    </div>
    <MetricConfigEditor ref="editor" :context="session.context" :configuration="session.configuration" :draft-template="session.template" :adjustment="session.adjustment" :pick-source="binding.pickSource" @saved="emit('saved')" @cancel="emit('cancel')" />
    <component :is="binding.host" v-if="binding.host" />
  </section>
</template>
<script setup lang="ts">
import MetricRequestFailure from '../MetricRequestFailure.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import MetricConfigEditor from '../MetricConfigEditor.vue'
import { useMetricSourceAdapter } from '../source-picker/useMetricSourceAdapter'
import type { ConfigurationEditor } from './useConfigurationWorkbench'
import type { ObjectConfigurationPage } from './api'
import { configurationMessages } from './messages'
const props = defineProps<{session:ConfigurationEditor;typeLabel:string;impact?:ObjectConfigurationPage;impactLoading:boolean;impactError:string}>()
const emit = defineEmits<{saved:[];cancel:[];preview:[]}>()
const {t} = useI18n({useScope:'local',messages:configurationMessages})
const editor = ref<InstanceType<typeof MetricConfigEditor>>()
const binding = useMetricSourceAdapter(computed(()=>props.session.context))
defineExpose({canLeave:()=>editor.value?.canLeave() ?? Promise.resolve(true)})
</script>
<style scoped>
.configuration-editor{display:flex;flex-direction:column;height:100%;min-height:0}.configuration-editor__scope{display:flex;align-items:center;gap:12px;padding:12px 20px;background:var(--bg-sunken);border-bottom:1px solid var(--line);font-size:13px}.configuration-editor__scope>.anticon{color:var(--accent)}.configuration-editor__scope>div{flex:1;min-width:0}.configuration-editor__scope p{margin:3px 0 0;font-size:12px;color:var(--ink-3)}.configuration-editor__impact{max-width:340px;font-size:13px}.configuration-editor__impact p{color:var(--ink-3)}.configuration-editor__impact>span{display:block;margin-block:6px}
</style>
