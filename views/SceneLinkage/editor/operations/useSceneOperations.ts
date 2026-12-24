import { computed, onScopeDispose, shallowRef, watch, type Ref } from 'vue'
import { useProcessEditor, targetReader, type Reading } from '@jetlinks-web-core/components/ProcessEditor/model'
import type { SceneProviderInfo } from '../../../../api/scene-linkage'
import { sceneProcess, processHost, type SceneLinkageForm } from '../../utils'
import { triggerObject, loadReading, readingSource } from './service'

export function useSceneOperations(form: SceneLinkageForm, providers: Readonly<Ref<SceneProviderInfo[]>>,
  triggers?: Readonly<Ref<SceneProviderInfo[]>>) {
  const current = computed(() => sceneProcess(form))
  const host = computed(() => processHost(providers.value))
  const supported = computed(() => !!host.value)
  const hostReliable = computed(() => host.value?.reliable === true)
  const conditions = computed(() => host.value?.inputs === true)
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
  const editor = useProcessEditor({
    current, target, reading, supported, hostReliable, conditions, templateId: 'scene-actions',
    update(value) {
      if (form.process || !current.value) form.process = value
      else form.actions = form.actions.flatMap(action => {
        if (action !== current.value) return [action]
        return value ? [{ ...action, ...value }] : []
      })
    },
  })
  async function prepareSave(refreshProviders: () => Promise<void>) {
    // 首个动作可能仍在编辑器草稿中，先提交到场景再决定是否复核能力。
    if (!editor.finishEditing()) return false
    if (current.value) await refreshProviders()
    return true
  }
  const validateEditor = editor.validate
  async function validate(read = targetReader(target.value)) {
    if (form.process ? form.actions.length > 0 : current.value && form.actions.length !== 1) return false
    return validateEditor(read)
  }
  // 保留公共编辑器的响应式能力声明，接口返回前不能把 getter 展开成初始值。
  return Object.assign(editor, { refreshReading, prepareSave, validate })
}
