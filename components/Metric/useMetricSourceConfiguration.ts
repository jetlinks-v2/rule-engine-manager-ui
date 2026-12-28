import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { metricApi } from './api'
import { errorText } from './service'
import type { MetricApi, MetricConfig, MetricDataTarget, MetricReference, MetricTemplate } from './types'

function sameDataVersion(left?: string, right?: string) {
  return (left || '') === (right || '')
}

function targetOf(reference?: MetricReference): MetricDataTarget | undefined {
  return reference?.targetType && reference.targetId
    ? { targetType: reference.targetType, targetId: reference.targetId }
    : undefined
}

/** 结果配置可能脱敏；只对当前授权目标和数据版本补读，版本变化、关闭或失败重试时旧请求不再写入。 */
export function useMetricSourceConfiguration(
  reference: Ref<MetricReference | undefined>,
  template: Ref<MetricTemplate | undefined>,
  resultConfiguration: Ref<MetricConfig | undefined>,
  api: Pick<MetricApi, 'getConfig'> = metricApi,
  active: Readonly<Ref<boolean>> = ref(true),
) {
  const configuration = ref<MetricConfig>()
  const loading = ref(false)
  const error = ref('')
  const unavailable = computed(() => !!error.value)
  let generation = 0

  const key = computed(() => {
    const current = reference.value, result = resultConfiguration.value, definition = template.value
    if (!active.value || !current?.configId || result?.id !== current.configId || !definition?.inputDefinitions.length) return ''
    return JSON.stringify([current.configId, current.targetType, current.targetId, definition.id, definition.version, result.templateRevision, result.dataVersion])
  })

  async function load() {
    const token = ++generation, identity = key.value
    const current = reference.value, definition = template.value, result = resultConfiguration.value
    configuration.value = undefined
    error.value = ''
    loading.value = false
    if (!identity || !current || !definition || !result) return

    const target = targetOf(current)
    // 空映射可能是结果接口的脱敏投影。只有确认输入和目标都匹配时才能直接复用。
    if ((!target || result.targetType === target.targetType && result.targetId === target.targetId)
      && result.inputMappings && definition.inputDefinitions.every(input => !!result.inputMappings[input.id])) {
      configuration.value = result
      return
    }

    const currentRequest = () => token === generation && key.value === identity
    loading.value = true
    try {
      const next = await api.getConfig(current.configId, target)
      if (!currentRequest()) return
      if (next?.id !== current.configId || (!sameDataVersion(next.dataVersion, result.dataVersion))
        || !next.inputMappings || definition.inputDefinitions.some(input => (input.presence ?? 'required') === 'required' && !next.inputMappings[input.id])) {
        error.value = 'source configuration does not match the result'
        return
      }
      configuration.value = next
    } catch (cause) {
      if (currentRequest()) error.value = errorText(cause)
    } finally {
      if (currentRequest()) loading.value = false
    }
  }

  watch(key, load, { immediate: true })
  onScopeDispose(() => { generation++ })
  return { configuration, loading, error, unavailable, retry: load }
}
