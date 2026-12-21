<template>
  <Editable ref="field" class="word" type="select" :value="current?.value"
            :class="{ missing: !current }" :title="current?.description || current?.label || placeholder"
            :component-props="{ options, placeholder, disabled, loading, showSearch: searchable,
              filterOption: remote ? false : undefined, optionFilterProp: 'label', optionLabelProp: 'label',
              dropdownMatchSelectWidth: false, onSearch: remote ? search : undefined, onPopupScroll: scroll,
              'aria-label': current ? placeholder + ' · ' + current.label : placeholder }"
            @change="choose">
    <AIcon v-if="current?.icon || icon" :type="current?.icon || icon" aria-hidden="true" />
    {{ current?.label || placeholder }}
  </Editable>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import type { Option } from './catalog'

const props = defineProps<{
  value?: string; options: Option[]; placeholder: string; icon?: string; disabled?: boolean
  loading?: boolean; searchable?: boolean; remote?: boolean; search?: (word: string) => void; scroll?: (event: UIEvent) => void
}>()
const emit = defineEmits<{ (event: 'change', value: string): void }>()
const field = ref<InstanceType<typeof Editable>>()
const current = computed(() => props.options.find(item => item.value === props.value))
function choose(value: unknown) {
  if (typeof value === 'string' && props.options.some(item => item.value === value && !item.disabled)) emit('change', value)
}
defineExpose({ edit: () => field.value?.edit() })
</script>

<style scoped>
.word { max-width: min(100%, 23rem); color: var(--jet-theme-primary, #315efb); background: var(--ant-primary-1, #f0f5ff); border-radius: 5px; }
.word.missing { color: var(--jet-theme-text-secondary, #52627a); background: transparent; outline: 1px dashed #b6c3dc; outline-offset: -1px; }
.word:focus-within, .word:hover { outline: 1px solid var(--jet-theme-primary, #315efb); outline-offset: -1px; }
</style>
