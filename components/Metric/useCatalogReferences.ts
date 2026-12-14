import { onScopeDispose, ref, watch } from 'vue'
import { metricApi } from './api'
import type { MetricConfig } from './types'
import { relationObjectsApi } from '@jetlinks-web-core/api/relation-objects'

export interface MetricCatalogSource {
  templateKey: string
  outputId: string
  name: string
}

/** 仅分页读取配置引用；不展开配置作用范围内的设备。 */
export function useCatalogReferences(source: () => MetricCatalogSource, load = metricApi.templateReferences, objects = relationObjectsApi.objects) {
  const configurations = ref<MetricConfig[]>([])
  const ownerNames = ref<Record<string, string>>({})
  const loading = ref(false)
  const error = ref(false)
  const hasMore = ref(true)
  const loaded = ref(false)
  let cursor: string | undefined
  let generation = 0
  watch(() => source().templateKey, () => {
    generation++; cursor = undefined; configurations.value = []; ownerNames.value = {}
    loading.value = false; error.value = false; hasMore.value = true; loaded.value = false
  })
  onScopeDispose(() => { generation++ })
  async function loadMore() {
    if (loading.value || !hasMore.value) return
    const token = generation
    const reference = source()
    loading.value = true; error.value = false
    try {
      const values = await load(reference.templateKey, cursor)
      if (token !== generation) return
      const owners = new Map<string, Set<string>>()
      for (const value of values) {
        if (!owners.has(value.ownerType)) owners.set(value.ownerType, new Set())
        owners.get(value.ownerType)!.add(value.ownerId)
      }
      const names = await Promise.allSettled([...owners].map(async ([type, ids]) => {
        const page = await objects(type, { pageIndex: 0, pageSize: ids.size, terms: [{ column: 'id', termType: 'in', value: [...ids] }] })
        return page.data.map(value => [JSON.stringify([type, value.id]), value.name] as const)
      }))
      if (token !== generation) return
      for (const result of names) if (result.status === 'fulfilled')
        for (const [key, name] of result.value) if (name) ownerNames.value[key] = name
      configurations.value.push(...values)
      cursor = values.at(-1)?.id
      hasMore.value = values.length === 32
      loaded.value = true
    } catch { if (token === generation) error.value = true }
    finally { if (token === generation) loading.value = false }
  }
  return { configurations, ownerNames, loading, error, hasMore, loaded, loadMore }
}
