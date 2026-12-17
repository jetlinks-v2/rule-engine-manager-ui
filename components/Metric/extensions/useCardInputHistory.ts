import { computed, shallowRef, watch, type Ref } from 'vue'
import type { MetricContext, MetricInputMapping, MetricValue } from '../types'

export function useCardInputHistory(
  reader: Ref<MetricContext['readCardInputHistory']>, mapping: Ref<MetricInputMapping | undefined>, target: Ref<string | undefined>,
  bounds: Ref<[number, number] | undefined>, fixedRange: Ref<boolean>,
) {
  const state = shallowRef<{ values: MetricValue[]; loading: boolean; error?: boolean; limited?: boolean }>({ values: [], loading: false })
  const source = computed(() => mapping.value && target.value ? JSON.stringify([mapping.value, target.value]) : '')
  // Live metric frames can move the bounds every second. Re-read raw property history at most once per minute.
  const range = computed(() => bounds.value ? JSON.stringify(fixedRange.value ? bounds.value : bounds.value.map(time => Math.floor(time / 60_000))) : '')
  watch([reader, source, range], ([load, key, window], [previousLoad, previousKey], onCleanup) => {
    if (!load || !key || !window || !bounds.value || !mapping.value || !target.value) {
      state.value = { values: [], loading: false }; return
    }
    if (load !== previousLoad || key !== previousKey || fixedRange.value) state.value = { values: [], loading: true }
    else state.value = { ...state.value, loading: true, error: false }
    let current = true
    onCleanup(() => { current = false })
    void load(mapping.value, target.value, [...bounds.value]).then(result => {
      if (current) state.value = { ...result, loading: false }
    }, () => { if (current) state.value = { values: [], loading: false, error: true } })
  }, { immediate: true })
  return state
}
