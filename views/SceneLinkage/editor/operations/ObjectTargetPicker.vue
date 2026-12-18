<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { ObjectReferenceSelect, RelationSelector, type ObjectReference, type RelationSelectorOrigin, type VariableObjectSpec } from '@jetlinks-web-core/components'
import { useI18n } from 'vue-i18n'
import { OBJECT_SELECTION_MAX_STEPS } from '@jetlinks-web-core/components/RelationSelector/path'
import { isEqual } from 'lodash-es'
import { loadTargetTypes, type TriggerObject } from './service'
import { SUBJECT, targetSpec, type OperationTarget } from './sequence'

const props = defineProps<{ initial?: OperationTarget; target?: TriggerObject }>()
const emit = defineEmits<{ cancel: []; change: [target?: OperationTarget] }>()
const { t } = useI18n()
const subject = computed(() => props.target && ({ ...props.target, id: SUBJECT, name: t('IotSceneLinkage.operations.subject') }))
const initial = props.target?.id ? { type: props.target.type, name: props.target.name, id: props.target.id } : subject.value
const target = shallowRef<OperationTarget | undefined>(props.initial || initial)
const fixed = shallowRef<ObjectReference | undefined>(target.value?.id === SUBJECT ? undefined : target.value)
const selection = computed(() => target.value && targetSpec(target.value))
const origins = computed(() => {
  const items: RelationSelectorOrigin[] = []
  for (const root of [fixed.value, subject.value]) {
    if (root) items.push({ key: root.id === SUBJECT ? 'trigger' : 'fixed', label: root.name || root.id,
      root: { objectType: root.type, objectId: root.id } })
  }
  return { origins: items, maxSteps: OBJECT_SELECTION_MAX_STEPS }
})
const types = shallowRef<Awaited<ReturnType<typeof loadTargetTypes>>>([])
const type = ref(target.value?.type)
const picking = ref(!target.value)
const pending = ref(false), failed = ref(false)
const controller = new AbortController()
async function loadTypes() {
  pending.value = true
  failed.value = false
  try {
    types.value = await loadTargetTypes(controller.signal)
    if (!type.value && types.value.length === 1) type.value = types.value[0].value
  } catch { failed.value = true }
  finally { pending.value = false }
}
function pickTarget(value: ObjectReference | null) {
  if (!value) return
  if (value.id !== SUBJECT) fixed.value = value
  pickPath(targetSpec(value))
}
function pickPath(value?: VariableObjectSpec) {
  if (!value) {
    fixed.value = undefined
    target.value = undefined
    picking.value = true
    return
  }
  if (!value.objectId) return
  const root = value.objectId === SUBJECT ? subject.value : fixed.value
  if (!root || root.type !== value.objectType || root.id !== value.objectId) return
  picking.value = false
  if (isEqual(selection.value, value) && (root.id !== SUBJECT || (target.value?.subjectKey === props.target?.subjectKey
    && target.value?.subjectTypeKey === props.target?.subjectTypeKey))) return
  target.value = { ...root, related: value.related }
}
watch(picking, open => { if (open && !pending.value && !types.value.length) void loadTypes() }, { immediate: true })
onBeforeUnmount(() => controller.abort())
watch([target, picking], ([value, open]) => emit('change', open ? undefined : value), { immediate: true })
</script>

<template>
  <div v-if="!picking && target" class="operation-target">
    <RelationSelector :value="selection" :options="origins" @change="pickPath" />
    <a-button type="link" @click="picking = true">{{ t('IotSceneLinkage.operations.changeRoot') }}</a-button>
  </div>
  <a-spin v-else-if="pending" />
  <a-button v-else-if="failed" type="link" @click="loadTypes">{{ t('IotSceneLinkage.action.retry') }}</a-button>
  <div v-else-if="types.length" class="operation-types">
    <a-button v-if="subject" type="link" @click="pickTarget(subject)">{{ subject.name }}</a-button>
    <a-select v-model:value="type" show-search option-filter-prop="label" :options="types"
      :placeholder="t('IotSceneLinkage.operations.category')" />
    <ObjectReferenceSelect v-if="type" :key="type" :reference="{ targetType: type }" required
      :label="t('IotSceneLinkage.operations.target')" @select="pickTarget" @cancel="target ? picking = false : emit('cancel')" />
  </div>
  <a-empty v-else :description="t('IotSceneLinkage.operations.emptyTargets')" />
</template>

<style scoped>
.operation-types { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); }
.operation-target { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
</style>
