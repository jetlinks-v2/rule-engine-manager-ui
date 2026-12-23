import { ref } from 'vue'
import { useEventListener } from '@vueuse/core'

/** 画布坐标和拖动手柄使用像素，与宿主 rem 尺寸同步，独立于用户的画布缩放。 */
export function useTemplateScale() {
  const read = () => typeof document !== 'undefined' && document.documentElement
    ? parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1
    : 1
  const scale = ref(read())
  if (typeof window !== 'undefined') useEventListener('resize', () => { scale.value = read() })
  return scale
}
