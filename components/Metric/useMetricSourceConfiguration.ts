import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { metricApi } from './api'
import { errorText } from './service'
import type { MetricApi, MetricConfig, MetricDataTarget, MetricReference, MetricTemplate } from './types'

function targetOf(reference?: MetricReference): MetricDataTarget | undefined {
  return reference?.targetType && reference.targetId
    ? { targetType: reference.targetType, targetId: reference.targetId }
    : undefined
}

function hasCompleteMappings(configuration: MetricConfig | undefined, template: MetricTemplate | undefined) {
  const mappings = configuration?.inputMappings
  return !!mappings && !!template && template.inputDefinitions.every(input => !!mappings[input.id])
}

/** 结果列表使用脱敏配置；详情来源需要按当前结果目标读取一次完整配置。 */
export function useMetricSourceConfiguration(
  reference: Ref<MetricReference | undefined>,
  template: Ref<MetricTemplate | undefined>,
  resultConfiguration: Ref<MetricConfig | undefined>,
  api: Pick<MetricApi, 'getConfig'> = metricApi,
) {
  const configuration = ref<MetricConfig>()
  const loading = ref(false)
  const error = ref('')
  const unavailable = computed(() => !!error.value)
  let generation = 0

  const key = computed(() => {
    const current = reference.value
    if (!current?.configId || !template.value?.inputDefinitions.length) return ''
    return JSON.stringify([current.configId, current.targetType, current.targetId, template.value.id, template.value.version])
  })

  watch(key, () => {
    const token = ++generation
    const current = reference.value
    configuration.value = undefined
    error.value = ''
    loading.value = false
    if (!key.value || !current?.configId) return

    if (hasCompleteMappings(resultConfiguration.value, template.value)) {
      configuration.value = resultConfiguration.value
      return
    }

    loading.value = true
    void api.getConfig(current.configId, targetOf(current)).then(next => {
      if (token !== generation) return
      if (!hasCompleteMappings(next, template.value)) {
        error.value = 'incomplete source mappings'
        return
      }
      configuration.value = next
    }).catch(cause => {
      if (token === generation) error.value = errorText(cause)
    }).finally(() => {
      if (token === generation) loading.value = false
    })
  }, { immediate: true })

  onScopeDispose(() => { generation++ })
  return { configuration, loading, error, unavailable }
}
