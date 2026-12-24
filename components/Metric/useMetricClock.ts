import { computed } from 'vue'
import { createSharedComposable, useTimestamp } from '@vueuse/core'
import { metricValidUntil } from './presentation'
import type { MetricValue } from './types'

/** 当前读数与倒计时共用一个展示时钟，最后一个使用方离开时释放。 */
export const useMetricClock = createSharedComposable(() => useTimestamp({ interval: 1000 }))

/** 与服务端 atCutoff 同口径。只在越过有效期时更新展示质量，不修改历史快照。 */
export function useCurrentMetricValue(read: () => MetricValue | undefined, live = () => true) {
  const now = useMetricClock()
  const expired = computed(() => {
    const value = read()
    const until = metricValidUntil(value)
    return live() && !value?.quality?.stale && until !== undefined && now.value > until
  })
  return computed(() => {
    const value = read()
    return value && expired.value ? { ...value, quality: { ...value.quality, stale: true } } : value
  })
}
