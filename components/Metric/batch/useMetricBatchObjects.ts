import { computed, onScopeDispose, ref, type Ref } from 'vue'
import { queryMetricBusinessObjects } from '../../../api/metricBusinessSources'
import { errorText } from '../service'
import type { MetricContext, MetricDimensionProvider, MetricObjectSelection } from '../types'

export function useMetricBatchObjects(context:Ref<MetricContext>, provider:MetricDimensionProvider,
  selected:Ref<MetricObjectSelection[]>, locked:Ref<boolean>) {
  const candidates = ref<MetricObjectSelection[]>([]), loading = ref(false), error = ref(''), total = ref(0)
  let page = 0, keyword = '', generation = 0, controller:AbortController | undefined, timer:ReturnType<typeof setTimeout> | undefined
  const options = computed(()=>[...new Map([...selected.value,...candidates.value].map(object=>[object.ownerId,
    {value:object.ownerId,label:object.label,disabled:provider.canEdit?.(object) === false}])).values()])
  async function load(reset = false) {
    if (loading.value && !reset || !reset && candidates.value.length >= total.value && page > 0) return
    if (reset) { page = 0; candidates.value = [] }
    controller?.abort(); controller = new AbortController()
    const token = ++generation
    loading.value = true; error.value = ''
    try {
      const result = await queryMetricBusinessObjects(context.value.ownerType,keyword,page,[],controller.signal)
      if (token !== generation) return
      candidates.value.push(...result.data.map(object=>({ownerId:object.id,label:object.name})))
      total.value = result.total; page++
    } catch (cause) { if (token === generation) error.value = errorText(cause) }
    finally { if (token === generation) loading.value = false }
  }
  function search(value:string) { keyword = value; clearTimeout(timer); timer = setTimeout(()=>void load(true),250) }
  async function change(ids:string[]) {
    if (locked.value) return
    const known = new Map([...selected.value,...candidates.value].map(object=>[object.ownerId,object]))
    const token = ++selectionGeneration
    try {
      const values = provider.resolveObjects ? await provider.resolveObjects(ids) : ids.flatMap(id=>known.has(id) ? [known.get(id)!] : [])
      if (token !== selectionGeneration || locked.value) return
      if (values.length !== new Set(ids).size) throw new Error('objectSelectionFailed')
      selected.value = ids.flatMap(id=>{
        const value = values.find(value=>value.ownerId === id)
        return value && provider.canEdit?.(value) !== false ? [value] : []
      })
    } catch (cause) { if (token === selectionGeneration) error.value = errorText(cause) }
  }
  let selectionGeneration = 0
  onScopeDispose(()=>{generation++; selectionGeneration++; controller?.abort(); clearTimeout(timer)})
  return {options,loading,error,load,search,change}
}
