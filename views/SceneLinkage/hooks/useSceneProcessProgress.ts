import { computed, ref } from 'vue'
import { randomNumber } from '@jetlinks-web/utils'
import { getSceneProcessProgress, recoverSceneProcess, resolveSceneProcess, querySceneSupportedActions, type SceneProcessProgress } from '../../../api/scene-linkage'
import { normalizeResult, PROCESS_EXECUTOR } from '../utils'

// 每条已展开的受理记录按需回读。相同的恢复意图在响应不确定时复用原请求号。
export function useSceneProcessProgress(id: string) {
  const progress = ref<SceneProcessProgress>()
  const busy = ref(false)
  const problem = ref('')
  const reason = ref('')
  const editing = ref(false)
  type Decision = 'completed' | 'rejected'
  const decision = ref<Decision>()
  let request: { requestId: string; reason: string; operation?: string; decision?: Decision } | undefined
  const recoveryLabel = computed(() => progress.value?.resolutionOperationId ? 'resolve'
    : progress.value?.expired ? 'lookupOnly' : 'recover')
  const canSubmit = computed(() => !busy.value && !!reason.value.trim() && (progress.value?.resolutionOperationId
    ? decision.value === 'rejected' || (decision.value === 'completed' && progress.value.canConfirm === true)
    : progress.value?.canRedrive === true))
  async function refresh() {
    if (busy.value) return
    busy.value = true
    problem.value = ''
    try {
      const response = await getSceneProcessProgress(id)
      if (response?.status === 403 || response?.status === 404) throw response
      const value = response?.result ?? response
      if (!value || !['pending', 'attention', 'completed', 'failed', 'accepted'].includes(value.state)) throw new Error()
      if ((!value.canRedrive && !value.resolutionOperationId) || value.resolutionOperationId !== progress.value?.resolutionOperationId) cancel()
      progress.value = value
    } catch (error) {
      progress.value = undefined
      const failure = error as { response?: { status?: number }; status?: number }
      const status = failure?.response?.status ?? failure?.status
      problem.value = status === 403 ? 'progressForbidden' : 'progressUnavailable'
      if (status === 404) {
        try {
          const providers = normalizeResult<{ provider: string; executionManagement?: boolean }>(await querySceneSupportedActions()).data
          if (providers.some(item => item.provider === PROCESS_EXECUTOR && item.executionManagement === false)) problem.value = 'managementDisabled'
        } catch { /* 保留原始查询错误 */ }
      }
      editing.value = false
    } finally {
      busy.value = false
    }
  }
  function cancel() {
    editing.value = false
    reason.value = ''
    decision.value = undefined
    request = undefined
  }
  async function recover() {
    if (!canSubmit.value) return
    const text = reason.value.trim()
    const operation = progress.value?.resolutionOperationId
    const selected = operation ? decision.value : undefined
    if (request?.reason !== text || request.operation !== operation || request.decision !== selected) {
      request = { reason: text, requestId: String(randomNumber()), operation, decision: selected }
    }
    busy.value = true
    problem.value = ''
    try {
      const data = { requestId: request.requestId, reason: text }
      const response = operation && selected
        ? await resolveSceneProcess(id, operation, { ...data, decision: selected })
        : await recoverSceneProcess(id, data)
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
  return { progress, busy, problem, reason, editing, decision, recoveryLabel, canSubmit, refresh, cancel, recover }
}
