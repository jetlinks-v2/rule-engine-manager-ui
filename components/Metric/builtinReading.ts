import type { MetricInputHint, MetricTemplate, MetricTemplateInput } from './types'

const communication = 'iot-communication-observation'
const gatewayHealth = 'iot-edge-gateway-operational-health'
const periodicReportingQuality = 'iot-periodic-reporting-quality'
const copiedIdSuffix = /-[0-9a-f]{8}$/

function fromStarter(template: MetricTemplate | undefined, id: string) {
  if (!template) return false
  const authoring = template.options?.authoring as {reference?: {id?: string; builtin?: boolean}} | undefined
  if (authoring?.reference?.builtin && authoring.reference.id === id) return true
  // 运行快照可能不带 authoring；内置参考复制时保留原 ID 和 8 位随机后缀。
  return template.id === id || template.id?.replace(copiedIdSuffix, '') === id
}

export function metricCardUsesStateText(template?: MetricTemplate) {
  return fromStarter(template, communication) || fromStarter(template, gatewayHealth)
    || fromStarter(template, periodicReportingQuality)
}

export function metricInputHint(template: MetricTemplate | undefined, input: MetricTemplateInput): MetricInputHint | undefined {
  const hint = template?.options?.inputHints?.[input.id]
  if (hint || !fromStarter(template, communication)) return hint
  // 兼容已经保存的参考模板，不写回绑定；来源语义被改过时不套用推荐。
  const id = input.semantics?.semanticId
  if (input.id === 'connectionState' && id === 'urn:jetlinks:device:platform:online') {
    return { recommendedPropertyId: '$online' }
  }
  if (input.id === 'lastCommunicationTime' && id === 'urn:jetlinks:device:platform:lastCommunicationTime') {
    return { recommendedPropertyId: '$lastCommunicationTime' }
  }
}
