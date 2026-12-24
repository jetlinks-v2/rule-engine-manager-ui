import { ref } from 'vue'
import { parseJsonWithPrecision } from '@jetlinks-web-core/utils/json'
import { getDeviceDetail, getProduct } from '../../../api/scene-linkage'

export type ProductMetadata = { properties: any[]; functions: any[]; events: any[] }
export function parseProductMetadata(raw?: unknown): ProductMetadata {
  const value = (typeof raw === 'string' ? parseJsonWithPrecision(raw || '{}') : raw) as Partial<ProductMetadata> | undefined
  return {
    properties: Array.isArray(value?.properties) ? value.properties : [],
    functions: Array.isArray(value?.functions) ? value.functions : [],
    events: Array.isArray(value?.events) ? value.events : [],
  }
}

/** 清空旧产品能力，忽略过期响应；失败与空物模型分别展示，且允许重试。 */
export function useProductMetadata(productId: () => string | undefined, fetchProduct = getProduct, deviceId?: () => string | undefined) {
  const metadata = ref<ProductMetadata>(parseProductMetadata())
  const product = ref<Record<string, any>>()
  const loading = ref(false)
  const failed = ref(false)
  let request = 0
  async function load() {
    const current = ++request
    const id = productId(), device = deviceId?.()
    const active = () => current === request && id === productId() && device === deviceId?.()
    product.value = undefined
    metadata.value = parseProductMetadata()
    failed.value = false
    loading.value = Boolean(id)
    if (!id) return
    try {
      const response: any = device ? await getDeviceDetail(device) : await fetchProduct(id)
      if (response?.success === false) throw new Error('Product metadata request failed')
      const detail = response?.result ?? response
      if (!active()) return
      metadata.value = parseProductMetadata(detail?.metadata)
      if (!device) product.value = detail
    } catch {
      if (active()) failed.value = true
    } finally {
      if (current === request) loading.value = false
    }
  }
  function useInstance(value: ProductMetadata) {
    // 句内选择已取得该实例的物模型，取消旧产品或实例的在途回填。
    request++
    product.value = undefined
    metadata.value = value
    loading.value = failed.value = false
  }
  return { product, metadata, loading, failed, load, useInstance }
}
