<template>
  <GoalWord :value="value" :options="choices" :loading="loading" :disabled="disabled"
            :placeholder="label" searchable remote :search="search" :scroll="scroll" @change="emit('update:value', $event)" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useObjectReferenceOptions } from '@jetlinks-web-core/object-capability/useObjectReferenceOptions'
import type { PropertyReferenceMapping } from '@jetlinks-web-core/object-capability/types'
import GoalWord from './GoalWord.vue'

const props = defineProps<{ reference: PropertyReferenceMapping; value?: string; label: string; disabled: boolean }>()
const emit = defineEmits<{ 'update:value': [value: string] }>()
const { options, search, load, loading, hasMore } = useObjectReferenceOptions(() => props)
const choices = computed(() => options.value.filter(row => !row.disabled && row.label && row.label !== row.value)
  .map(({ value, label }) => ({ value, label })))
function scroll(event: UIEvent) {
  const el = event.target as HTMLElement
  if (hasMore.value && !loading.value && el.scrollHeight - el.scrollTop - el.clientHeight < 36) void load(false)
}
</script>
