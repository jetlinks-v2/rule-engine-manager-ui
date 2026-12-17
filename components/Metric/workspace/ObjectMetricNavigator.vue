<script setup lang="ts">
import { computed } from 'vue'
import ObjectNavigator from '@jetlinks-web-core/components/ObjectNavigator'
import type { ObjectNavigatorResolution, ObjectNavigatorSource } from '@jetlinks-web-core/components/ObjectNavigator'
import { useObjectPresentationRegistry } from '@jetlinks-web-core/object-capability/useObjectPresentationRegistry'
import type { ObjectReference } from '@jetlinks-web-core/object-capability/types'
import { queryMetricNavigationObjects } from '../../../api/metricBusinessSources'
import type { MetricObjectSelection, MetricSelectionOrigin } from '../types'
const props = defineProps<{ objectType: string; selectedId?: string; icon?: string }>()
const emit = defineEmits<{ select: [selection: MetricObjectSelection | undefined, origin: MetricSelectionOrigin] }>()
const value = computed(() => props.selectedId ? { type: props.objectType, id: props.selectedId } : undefined)
const presentations = useObjectPresentationRegistry()
const source = computed<ObjectNavigatorSource>(() => {
  const type = props.objectType
  return presentations.value.get(type)?.directory ?? {
    mode: 'list', query: (query, signal) => queryMetricNavigationObjects(type, query, signal)
  }
})
function select(reference: ObjectReference) { emit('select', { ownerId: reference.id, label: reference.name || reference.id }, 'user') }
function resolve(result: ObjectNavigatorResolution) {
  if (result.status === 'pending') return
  const reference = result.status === 'ready' ? result.reference : undefined
  emit('select', reference ? { ownerId: reference.id, label: reference.name || reference.id } : undefined, 'validation')
}
</script>
<template>
  <ObjectNavigator :type="objectType" :value="value" :source="source" @select="select" @resolve="resolve">
    <template #actions><slot name="actions" /></template>
    <template #after-search><slot name="after-search" /></template>
  </ObjectNavigator>
</template>
