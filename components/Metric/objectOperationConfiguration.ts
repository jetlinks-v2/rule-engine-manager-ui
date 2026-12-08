import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import type {
  ObjectFunctionMetadata,
  ObjectOperationConfigurationProps,
  ObjectValueType
} from '@jetlinks-web-core/object-capability/types'
import { metricApi } from './api'
import type { MetricTemplate, MetricTemplateEntity, MetricTemplateOutput } from './types'
import { metricOutputName } from './presentation'
import { metricOutputPresentation } from './outputPresentation'
import { metricValueSchema } from './valueSemantics'
import { localizedTemplate, templateMessages } from './template/text'

/** 固定定义拥有结果语义；流程和通用编辑器不根据指标名称猜测类型。 */
export function metricOperationMetadata(
  metadata: ObjectFunctionMetadata,
  output: MetricTemplateOutput,
  template?: MetricTemplate
): ObjectFunctionMetadata {
  const declared = template && (metricValueSchema(template, output.metricId) as ObjectValueType | undefined)
  const name = metricOutputName(output, template)
  const messages = template && templateMessages(template)
  const translations = messages?.[`output.${output.metricId}.label`] || messages?.[`rule.${output.metricId}.name`]
  const valueType: ObjectValueType = {
    ...declared,
    type: output.valueType || declared?.type || 'unknown',
    ...(output.unit ? { unit: output.unit } : {})
  }
  return {
    ...metadata,
    output: {
      ...metadata.output!,
      properties: metadata.output?.properties?.map((property) =>
        property.id === 'value'
          ? {
              ...property,
              name: name || property.name,
              valueType,
              expands: {
                ...property.expands,
                ...output.resultSemantics,
                ...(name
                  ? {
                      i18nMessages: {
                        ...(property.expands?.i18nMessages as Record<string, unknown>),
                        name: translations || {}
                      }
                    }
                  : {})
              }
            }
          : property
      )
    }
  }
}

export async function describeMetricOperation(context: ObjectOperationConfigurationProps) {
  const { templateId, templateVersion, templateRevision, output } = context.parameters
  if (
    typeof templateId !== 'string' ||
    typeof templateVersion !== 'string' ||
    typeof templateRevision !== 'number' ||
    typeof output !== 'string'
  )
    return
  const definition = await metricApi.definition(templateId, templateVersion, templateRevision)
  const declaration = definition.outputs.find((item) => item.metricId === output)
  return declaration ? metricOperationMetadata(context.metadata, declaration, definition) : undefined
}

/** 目录来自原受权发布模板，不读取具体对象，也不把试算样本写入能力参数。 */
export function useMetricOutputConfiguration(
  props: ObjectOperationConfigurationProps,
  change: (value: Record<string, unknown>) => void,
  locale: Ref<string>
) {
  const definitions = ref<MetricTemplateEntity[]>([]),
    loading = ref(false),
    error = ref('')
  const saved = ref<{ template: MetricTemplate; revision: number }>()
  let generation = 0
  async function reload() {
    if (loading.value) return
    const token = generation
    loading.value = true
    error.value = ''
    try {
      const entries = await metricApi.selectable()
      if (token === generation)
        definitions.value = entries.filter(
          (entry) => !entry.template.thingType || entry.template.thingType === props.object.type
        )
    } catch (cause) {
      if (token === generation) error.value = String(cause)
    } finally {
      if (token === generation) loading.value = false
    }
  }
  watch(
    () => props.object.type,
    () => {
      generation++
      definitions.value = []
      loading.value = false
      void reload()
    },
    { immediate: true }
  )
  onScopeDispose(() => generation++)
  const selected = computed(() => {
    const { templateId, templateVersion, templateRevision, output } = props.parameters
    return typeof templateId === 'string' &&
      typeof templateVersion === 'string' &&
      typeof templateRevision === 'number' &&
      typeof output === 'string'
      ? JSON.stringify([templateId, templateVersion, templateRevision, output])
      : undefined
  })
  watch(
    [selected, () => props.object.type, definitions, loading],
    async (_, __, onCleanup) => {
      let active = true
      onCleanup(() => {
        active = false
      })
      saved.value = undefined
      if (!selected.value || loading.value) return
      const [id, version, revision] = JSON.parse(selected.value) as [string, string, number, string]
      if (
        definitions.value.some(
          (entry) => entry.template.id === id && entry.template.version === version && entry.revision === revision
        )
      )
        return
      try {
        const template = await metricApi.definition(id, version, revision)
        if (active) saved.value = { template, revision }
      } catch (cause) {
        if (active) error.value = String(cause)
      }
    },
    { immediate: true }
  )
  const options = computed(() =>
    [...definitions.value, ...(saved.value ? [{ ...saved.value, name: saved.value.template.name }] : [])].flatMap(
      (entry) => {
        const template = localizedTemplate(entry.template, locale.value)
        return template.outputs.map((output) => ({
          value: JSON.stringify([entry.template.id, entry.template.version, entry.revision, output.metricId]),
          label: metricOutputName(output, template) || output.metricId,
          definitionName: template.name,
          description: [template.name, template.version, output.unit].filter(Boolean).join(' · '),
          searchText: [metricOutputName(output, template), template.name].filter(Boolean).join(' '),
          icon: metricOutputPresentation(output, { template: entry.template }).icon
        }))
      }
    )
  )
  function select(value: unknown) {
    const option = options.value.find((item) => item.value === value)
    if (!option) return
    const [templateId, templateVersion, templateRevision, output] = JSON.parse(option.value) as [
      string,
      string,
      number,
      string
    ]
    change({ templateId, templateVersion, templateRevision, output })
  }
  const current = computed(() => options.value.find((option) => option.value === selected.value))
  return { options, selected, current, loading, error, reload, select }
}
