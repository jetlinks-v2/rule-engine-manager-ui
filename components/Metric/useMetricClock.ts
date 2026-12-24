import { createSharedComposable, useTimestamp } from '@vueuse/core'

/** 当前读数与倒计时共用一个展示时钟，最后一个使用方离开时释放。 */
export const useMetricClock = createSharedComposable(() => useTimestamp({ interval: 1000 }))
