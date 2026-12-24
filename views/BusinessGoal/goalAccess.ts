/** 请求层可能直接返回业务响应，也可能由 HTTP 客户端拒绝。只识别明确的失权状态。 */
export function accessChanged(error: unknown) {
  const failure = error as { status?: number; response?: { status?: number } } | undefined
  const status = failure?.response?.status ?? failure?.status
  return status === 401 || status === 403 || status === 404
}
