import { computed, ref, shallowRef, watch } from 'vue'
import { cloneDeep, isEqual } from 'lodash-es'
import { matchesOperation, operationFields, type Option } from './catalog'
import { targetReader, type TriggerObject } from './service'
import { type Argument, type Operation, type OperationTarget, type Reading } from './sequence'

export function useOperationEditor(props: { initial?: Operation; target?: TriggerObject; reading?: Reading }) {
  const target = shallowRef<OperationTarget>()
  const draft = ref<Operation | undefined>(cloneDeep(props.initial))
  const options = shallowRef<Option[]>([])
  const loading = ref(false), unavailable = ref(false)
  const attempt = ref(0)
  watch([target, () => props.target, attempt], async ([selected, current], _, onCleanup) => {
    if (selected && !isEqual(selected, draft.value?.target)) draft.value = undefined
    options.value = []
    unavailable.value = false
    if (!selected) { loading.value = false; return }
    const request = new AbortController()
    onCleanup(() => request.abort())
    loading.value = true
    try {
      const items = await targetReader(current, request.signal).actions(selected)
      if (!request.signal.aborted) options.value = items
    } catch {
      if (!request.signal.aborted) unavailable.value = true
    } finally {
      if (!request.signal.aborted) loading.value = false
    }
  }, { immediate: true })
  const active = computed(() => options.value.find(item => item.capability === draft.value?.capability && item.provider === draft.value?.provider))
  const valid = computed(() => !!target.value && !loading.value && !unavailable.value && !!draft.value
    && matchesOperation(draft.value, options.value, props.reading))
  const fields = computed(() => active.value && draft.value && operationFields(active.value, draft.value))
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
  return { target, options, draft, choose, active, valid, fields,
    loading, unavailable, refresh: () => attempt.value++, changeField, setValue, useReading }
}
