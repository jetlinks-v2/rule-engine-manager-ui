import { ref } from 'vue'
import { parseJsonWithPrecision } from '@jetlinks-web-core/utils/json'
import { getProduct } from '../../../api/scene-linkage'

type ProductMetadata = { properties: any[]; functions: any[]; events: any[] }
export function parseProductMetadata(raw?: unknown): ProductMetadata {
  const value = (typeof raw === 'string' ? parseJsonWithPrecision(raw || '{}') : raw) as Partial<ProductMetadata> | undefined
  return {
    properties: Array.isArray(value?.properties) ? value.properties : [],
    functions: Array.isArray(value?.functions) ? value.functions : [],
    events: Array.isArray(value?.events) ? value.events : [],
  }
}

/** 清空旧产品能力，忽略过期响应；失败与空物模型分别展示，且允许重试。 */
export function useProductMetadata(productId: () => string | undefined, fetchProduct = getProduct) {
  const metadata = ref<ProductMetadata>(parseProductMetadata())
  const product = ref<Record<string, any>>()
  const loading = ref(false)
  const failed = ref(false)
  let request = 0
  async function load() {
    const current = ++request
    const id = productId()
    product.value = undefined
    metadata.value = parseProductMetadata()
    failed.value = false
    loading.value = Boolean(id)
    if (!id) return
    try {
      const response: any = await fetchProduct(id)
      if (response?.success === false) throw new Error('Product metadata request failed')
      const detail = response?.result ?? response
      if (current !== request || id !== productId()) return
      metadata.value = parseProductMetadata(detail?.metadata)
      product.value = detail
    } catch {
      if (current === request && id === productId()) failed.value = true
    } finally {
      if (current === request) loading.value = false
    }
  }
  return { product, metadata, loading, failed, load }
}
