import { notification } from 'ant-design-vue'

/** Place metric request errors above the full-screen editors as well as the workspace. */
export function notifyMetricError(message: string, description?: string, key?: string) {
  if (typeof document === 'undefined') return
  notification?.error({ ...(key ? { key } : {}), placement: 'topRight', style: { zIndex: 1040 }, message, description })
}

export function metricErrorDescription(detail: string | undefined, timeout: () => string) {
  return detail && /^timeout of \d+ms exceeded$/i.test(detail) ? timeout() : detail
}
