import { goalsApi } from '../../api/business-goals'
import type { Goal, Summary } from './model'

/** 只有未指定目标的第一页会携带对应进展，旧服务仍按原接口打开。 */
export async function initialSelection(
  page: { items: Summary[]; initial?: Goal }, requested?: string, signal?: AbortSignal, dueBefore?: number
) {
  const id = requested || page.items[0]?.id
  if (!id || signal?.aborted) return
  if (!requested && page.initial?.id === id) return page.initial
  return goalsApi.get(id, signal, dueBefore)
}
