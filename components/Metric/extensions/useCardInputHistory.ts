import { computed, shallowRef, watch, type Ref } from 'vue'
import { metricApi } from '../api'
import type { MetricConfig, MetricContext, MetricDataTarget, MetricInputMapping, MetricValue } from '../types'

export function useCardInputHistory(
  reader: Ref<MetricContext['readCardInputHistory']>, configuration: Ref<MetricConfig>, inputId: Ref<string | undefined>,
  target: Ref<MetricDataTarget | undefined>,
  bounds: Ref<[number, number] | undefined>, fixedRange: Ref<boolean>,
) {
  const binding = shallowRef<{ mapping?: MetricInputMapping; loading: boolean; error?: boolean }>({ loading: false })
  const direct = computed(() => inputId.value ? configuration.value.inputMappings?.[inputId.value] : undefined)
  const bindingKey = computed(() => reader.value && inputId.value && target.value ? JSON.stringify([
    configuration.value.id, configuration.value.revision, configuration.value.dataVersion, inputId.value, target.value, direct.value,
  ]) : '')
  // Result-view configurations deliberately omit input bindings. Read the full configuration only for an opted-in
  // trend, through the management API's source permissions, and retain just its selected binding for this revision.
  watch([reader, bindingKey], async ([load, key], _, onCleanup) => {
    if (!load || !key || !inputId.value || !target.value) { binding.value = { loading: false }; return }
    if (direct.value) { binding.value = { mapping: direct.value, loading: false }; return }
    const id = configuration.value.id, input = inputId.value
    if (!id) { binding.value = { loading: false, error: true }; return }
    binding.value = { loading: true }
    let current = true
    onCleanup(() => { current = false })
    try {
      const full = await metricApi.getConfig(id, target.value)
      if (current) {
        const mapping = full.inputMappings?.[input]
        binding.value = { mapping, loading: false, error: !mapping }
      }
    } catch {
      if (current) binding.value = { loading: false, error: true }
    }
  }, { immediate: true })
  const mapping = computed(() => binding.value.mapping)
  const state = shallowRef<{ values: MetricValue[]; loading: boolean; error?: boolean; limited?: boolean }>({ values: [], loading: false })
  const source = computed(() => mapping.value && target.value ? JSON.stringify([bindingKey.value, mapping.value]) : '')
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
    void load(mapping.value, target.value.targetId, [...bounds.value]).then(result => {
      if (current) state.value = { ...result, loading: false }
    }, () => { if (current) state.value = { values: [], loading: false, error: true } })
  }, { immediate: true })
  return computed(() => ({ ...state.value, loading: binding.value.loading || state.value.loading, error: binding.value.error || state.value.error }))
}
