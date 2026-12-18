import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { ObjectReference, RelationSelectorOrigin, VariableObjectSpec } from '@jetlinks-web-core/components'
import { useI18n } from 'vue-i18n'
import { cloneDeep, isEqual } from 'lodash-es'
import { matchesOperation, operationFields, type Option } from './catalog'
import { loadTargetTypes, targetOptions, type TriggerObject } from './service'
import { SUBJECT, targetSpec, type Argument, type Operation, type OperationTarget, type Reading } from './sequence'

export function useOperationEditor(props: { initial?: Operation; target?: TriggerObject; reading?: Reading }) {
  const { t } = useI18n()
  const subject = computed(() => props.target && ({ type: props.target.type, id: SUBJECT, subjectKey: props.target.subjectKey, name: t('IotSceneLinkage.operations.subject') }))
  const initial = props.target?.id ? { ...props.target, id: props.target.id } : subject.value
  const target = shallowRef<OperationTarget | undefined>(props.initial?.target || initial)
  const fixed = shallowRef<ObjectReference | undefined>(target.value?.id === SUBJECT ? undefined : target.value)
  const selection = computed(() => target.value && targetSpec(target.value))
  const origins = computed(() => {
    const items: RelationSelectorOrigin[] = []
    for (const root of [fixed.value, subject.value]) {
      if (root) items.push({ key: root.id === SUBJECT ? 'trigger' : 'fixed', label: root.name || root.id,
        root: { objectType: root.type, objectId: root.id } })
    }
    return { origins: items }
  })
  const types = shallowRef<Awaited<ReturnType<typeof loadTargetTypes>>>([])
  const type = ref(target.value?.type)
  const picking = ref(!target.value)
  const pending = ref(false), failed = ref(false)
  const controller = new AbortController()
  const options = shallowRef<Option[]>([])
  const loading = ref(false), unavailable = ref(false)
  const attempt = ref(0)
  watch([target, () => props.target, attempt], async ([selected, current], _, onCleanup) => {
    options.value = []
    unavailable.value = false
    if (!selected) { loading.value = false; return }
    const request = new AbortController()
    onCleanup(() => request.abort())
    loading.value = true
    try {
      const items = await targetOptions(selected, current, request.signal)
      if (!request.signal.aborted) options.value = items
    } catch {
      if (!request.signal.aborted) unavailable.value = true
    } finally {
      if (!request.signal.aborted) loading.value = false
    }
  }, { immediate: true })
  const draft = ref<Operation | undefined>(cloneDeep(props.initial))
  const active = computed(() => options.value.find(item => item.capability === draft.value?.capability && item.provider === draft.value?.provider))
  const valid = computed(() => !picking.value && !loading.value && !unavailable.value && !!draft.value
    && matchesOperation(draft.value, options.value, props.reading))
  const fields = computed(() => active.value && draft.value && operationFields(active.value, draft.value))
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
      draft.value = undefined
      fixed.value = undefined
      target.value = undefined
      picking.value = true
      return
    }
    if (!value.objectId) return
    const root = value.objectId === SUBJECT ? subject.value : fixed.value
    if (!root || root.type !== value.objectType || root.id !== value.objectId) return
    picking.value = false
    if (isEqual(selection.value, value) && (root.id !== SUBJECT || target.value?.subjectKey === props.target?.subjectKey)) return
    draft.value = undefined
    target.value = { type: root.type, id: root.id, name: root.name, related: value.related,
      ...(root.id === SUBJECT && props.target?.subjectKey ? { subjectKey: props.target.subjectKey } : {}) }
  }
  function argument(field: Option['fields'][number], member?: string): Argument {
    const choice = field.choices.find(item => item.id === member) || field.choices[0]
    return { name: choice.name!, path: field.nested ? [field.key, choice.id] : [field.key] }
  }
  function choose(option: Option) {
    if (!target.value || (option === active.value && fields.value)) return
    draft.value = { target: target.value, name: option.name, provider: option.provider, capability: option.capability,
      completion: option.completion,
      args: option.fields.map(field => argument(field)) }
  }
  function changeField(index: number, member: string) {
    const field = fields.value?.[index]
    if (draft.value && field) draft.value.args[index] = argument(field, member)
  }
  function setValue(arg: Argument, value: unknown) {
    delete arg.reading
    arg.value = typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' ? value : undefined
  }
  function useReading(arg: Argument) {
    delete arg.value
    arg.reading = props.reading
  }
  watch(options, items => {
    if (!draft.value && items.length === 1) choose(items[0])
  })
  watch(picking, open => { if (open && !pending.value && !types.value.length) void loadTypes() }, { immediate: true })
  onBeforeUnmount(() => controller.abort())
  return { types, type, picking, pending, failed, loadTypes, target, pickTarget, options, draft, choose, active, valid, fields,
    origins, selection, subject, pickPath, loading, unavailable, refresh: () => attempt.value++, changeField, setValue, useReading }
}
