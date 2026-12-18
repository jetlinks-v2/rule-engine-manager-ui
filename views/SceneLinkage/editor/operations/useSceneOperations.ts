import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import type { SceneProviderInfo } from '../../../../api/scene-linkage'
import { PROCESS_EXECUTOR, type SceneLinkageForm } from '../../utils'
import { loadCatalogs, matchesGroup, reliabilityIssue, targetReader, targetSetKey, triggerObject, loadReading, readingSource } from './service'
import { readSequence, sequenceAction, type Operation, type Reading } from './sequence'

export function useSceneOperations(form: SceneLinkageForm, providers: Ref<string[]>, hostReliable: Ref<boolean>,
  triggers?: Ref<SceneProviderInfo[]>) {
  const editing = ref<number>()
  const current = computed(() => form.actions.find(action => action.type === PROCESS_EXECUTOR))
  const steps = computed(() => readSequence(current.value?.config, current.value?.options))
  const supported = computed(() => providers.value.includes(PROCESS_EXECUTOR))
  const target = computed(() => triggerObject(form, triggers?.value || []))
  const source = computed(() => readingSource(form))
  const reading = shallowRef<Reading>()
  let request: { source: ReturnType<typeof readingSource>; controller: AbortController } | undefined
  async function refreshReading() {
    request?.controller.abort()
    const current = source.value
    const controller = new AbortController()
    request = { source: current, controller }
    const value = await loadReading(current, controller.signal).catch(() => undefined)
    if (controller.signal.aborted || source.value !== current) return
    reading.value = value
    return value
  }
  watch(source, (current, previous) => {
    if (previous && (previous.id !== current?.id || previous.eventId !== current?.eventId)) form.triggerReading = undefined
    // 保存时可能刚刷新了指标声明，等待中的预览不能打断同一配置的保存校验。
    if (request?.source === current) return
    reading.value = undefined
    void refreshReading()
  }, { immediate: true })
  onScopeDispose(() => request?.controller.abort())
  const reliable = computed(() => current.value?.config?.reliable === true)
  // 能力预览只在目标集合改变时刷新。保存和启用必须独立读取最新声明。
  const preview = shallowRef<Awaited<ReturnType<typeof loadCatalogs>>>()
  const checking = ref(false)
  const issue = computed(() => {
    if (!hostReliable.value || !supported.value) return { reason: 'noHost' }
    if (checking.value) return { reason: 'checking' }
    if (!steps.value || !preview.value) return { reason: 'catalogFailed' }
    return reliabilityIssue(steps.value, preview.value, reading.value)
  })
  const canSubmitReliably = computed(() => !issue.value)
  watch(() => hostReliable.value && supported.value && steps.value && JSON.stringify([targetSetKey(steps.value), target.value]), async (targets, _, onCleanup) => {
    preview.value = undefined
    checking.value = false
    if (!targets || !steps.value) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    checking.value = true
    try {
      const catalogs = await loadCatalogs(steps.value, targetReader(target.value, controller.signal))
      if (!controller.signal.aborted) preview.value = catalogs
    } catch {
      // 读取失败保留原有可靠选择，禁止静默降级。
    } finally {
      if (!controller.signal.aborted) checking.value = false
    }
  }, { immediate: true })
  function setReliable(checked: boolean) {
    if (!current.value?.config || !steps.value || (checked && !canSubmitReliably.value)) return
    if (checked) current.value.config.reliable = true
    else {
      delete current.value.config.reliable
      delete current.value.config.validForMillis
    }
  }
  function setValidity(seconds?: number | null) {
    if (!current.value?.config || !reliable.value) return
    if (seconds == null) delete current.value.config.validForMillis
    else current.value.config.validForMillis = Math.round(seconds * 1000)
  }
  function update(next: Operation[]) {
    if (!next.length) form.actions = []
    else {
      const action = sequenceAction(next, current.value?.config?.reliable, current.value?.config?.validForMillis)
      form.actions = [{ ...current.value, ...action, options: { ...current.value?.options, ...action.options } }]
    }
    editing.value = undefined
  }
  function apply(operation: Operation) {
    const next = [...(steps.value || [])]
    next[editing.value ?? next.length] = operation
    update(next)
  }
  function move(index: number, by: number) {
    const next = [...(steps.value || [])]
    if (!next[index] || !next[index + by]) return
    next.splice(index + by, 0, ...next.splice(index, 1))
    update(next)
  }
  async function validate(read = targetReader(target.value)) {
    if (!current.value) return true
    if (!supported.value || form.actions.length !== 1 || !steps.value) return false
    if (reliable.value && !hostReliable.value) return false
    const group = steps.value
    try {
      const origin = target.value
      const catalogs = await loadCatalogs(group, read)
      if (origin !== target.value || group !== steps.value || !supported.value || (reliable.value && !hostReliable.value)) return false
      preview.value = catalogs
      return matchesGroup(group, catalogs, reading.value, reliable.value)
    } catch {
      if (group === steps.value) preview.value = undefined
      return false
    }
  }
  return { editing, current, steps, supported, target, reading, refreshReading, apply, move, validate,
    reliable, canSubmitReliably, issue, checking, setReliable, setValidity,
    remove: (index: number) => update((steps.value || []).filter((_, i) => i !== index)) }
}
