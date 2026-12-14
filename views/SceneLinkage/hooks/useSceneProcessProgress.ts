import { computed, ref } from 'vue'
import { randomNumber } from '@jetlinks-web/utils'
import { getSceneProcessProgress, recoverSceneProcess, type SceneProcessProgress } from '../../../api/scene-linkage'

// 每条已展开的受理记录按需回读。相同的恢复意图在响应不确定时复用原请求号。
export function useSceneProcessProgress(id: string) {
  const progress = ref<SceneProcessProgress>()
  const busy = ref(false)
  const problem = ref('')
  const reason = ref('')
  const editing = ref(false)
  let request: { requestId: string; reason: string } | undefined

  const canSubmit = computed(() => !busy.value && progress.value?.canRedrive === true && !!reason.value.trim())
  async function refresh() {
    if (busy.value) return
    busy.value = true
    problem.value = ''
    try {
      const response = await getSceneProcessProgress(id)
      const value = response?.result ?? response
      if (!value || !['pending', 'attention', 'completed', 'failed', 'accepted'].includes(value.state)) throw new Error()
      progress.value = value
      if (!value.canRedrive) cancel()
    } catch {
      progress.value = undefined
      problem.value = 'progressUnavailable'
      editing.value = false
    } finally {
      busy.value = false
    }
  }
  function cancel() {
    editing.value = false
    reason.value = ''
    request = undefined
  }
  async function recover() {
    if (!canSubmit.value) return
    const text = reason.value.trim()
    if (request?.reason !== text) request = { reason: text, requestId: String(randomNumber()) }
    busy.value = true
    problem.value = ''
    try {
      const response = await recoverSceneProcess(id, request)
      if ((response?.result ?? response)?.executionId !== id) throw new Error()
      cancel()
    } catch {
      problem.value = 'recoveryUnknown'
      return
    } finally {
      busy.value = false
    }
    await refresh()
  }
  return { progress, busy, problem, reason, editing, canSubmit, refresh, cancel, recover }
}
