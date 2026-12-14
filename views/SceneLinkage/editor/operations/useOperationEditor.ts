import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useObjectCapabilities, type ObjectReference } from '@jetlinks-web-core/components'
import { cloneDeep } from 'lodash-es'
import { matchesOperation, operationFields, operationOptions, type Option } from './catalog'
import { loadTargetTypes } from './service'
import type { Argument, Operation, Reading } from './sequence'

export function useOperationEditor(props: { initial?: Operation; target?: ObjectReference; reading?: Reading }) {
  const target = shallowRef(props.initial?.target || props.target)
  const types = shallowRef<Awaited<ReturnType<typeof loadTargetTypes>>>([])
  const type = ref(target.value?.type)
  const picking = ref(!target.value)
  const pending = ref(false), failed = ref(false)
  const controller = new AbortController()
  const source = useObjectCapabilities(target, { selected: shallowRef([]) })
  const options = computed(() => operationOptions(source.models.value))
  const draft = ref<Operation | undefined>(cloneDeep(props.initial))
  const active = computed(() => options.value.find(item => item.capability === draft.value?.capability && item.provider === draft.value?.provider))
  const valid = computed(() => !picking.value && !source.loading.value && !source.failed.value && !!draft.value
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
    picking.value = false
    if (target.value?.type === value.type && target.value?.id === value.id) return
    draft.value = undefined
    target.value = value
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
    loading: source.loading, unavailable: source.failed, refresh: source.refresh, changeField, setValue, useReading }
}
