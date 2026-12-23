<template>
  <template v-if="path.prefix.length">
    <span>{{ path.prefix.join(' → ') }} → {{ path.from }}</span>
    <a-button type="link" size="small" @click="emit('change',path.undo())">{{ t('undoReference') }}</a-button>
  </template>
  <a-checkbox v-if="target && references" v-model:checked="viaReference">{{ t('viaReference') }}</a-checkbox>
  <RelationSelector :value="path.tail" :options="options" @update:value="replace" />
  <a-select v-if="references && path.canAppend" :key="path.endpoint" :value="undefined" show-search option-filter-prop="label"
    :placeholder="t('referenceStep')" :aria-label="t('referenceStep')" :loading="loading" :dropdown-match-select-width="false"
    :options="choices.map(({label},value)=>({label,value}))" @dropdown-visible-change="load" @select="append" />
  <span v-if="failed" role="alert">{{ t('failed') }}</span>
</template>
<script setup lang="ts">
import { computed, shallowRef, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import RelationSelector from '@jetlinks-web-core/components/RelationSelector/index.vue'
import type { VariableObjectSpec } from '@jetlinks-web-core/types/relation'
import type { loadMetricReferences } from '../../../../api/metricReferences'
import { metricHostMessages } from '../messages'
import type { MetricRelation } from '../../types'
import { editRelation } from './metricRelation'

const props = defineProps<{root:string;value?:MetricRelation;target?:string;references:boolean}>()
const emit = defineEmits<{change:[value?:MetricRelation]}>()
const {t} = useI18n({useScope:'local',messages:metricHostMessages})
const path = computed(()=>editRelation(props.root,props.value))
const viaReference = ref(false)
watch(()=>props.target,()=>{viaReference.value=false})
// 关系可先抵达中间类型，默认来源仍由原选择逻辑按实际终点类型匹配。
const options = computed(()=>({
  origins:[{key:'current',label:path.value.prefix.length ? path.value.from : t('currentObject'),root:{objectType:path.value.from}}],
  ...(props.target && !viaReference.value ? {targetTypes:[props.target]} : {}),
}))
const choices = shallowRef<Awaited<ReturnType<typeof loadMetricReferences>>>([])
const loading = ref(false), failed = ref(false)
let version = 0
watch(path,()=>{version++;choices.value=[];loading.value=false;failed.value=false})
async function load(open:boolean) {
  if (!open || loading.value) return
  const token = ++version
  loading.value = true; failed.value = false; choices.value = []
  try {
    const {loadMetricReferences} = await import('../../../../api/metricReferences')
    if (version !== token) return
    const items = await loadMetricReferences(path.value.endpoint)
    if (version === token) choices.value = items
  } catch { if (version === token) failed.value = true }
  finally { if (version === token) loading.value = false }
}
function append(index: unknown) {
  if (typeof index === 'number' && choices.value[index]) emit('change',path.value.append(choices.value[index].step))
}
function replace(value?:VariableObjectSpec) {
  emit('change',value || path.value.prefix.length ? path.value.replace(value?.related) : undefined)
}
</script>
