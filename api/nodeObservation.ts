import { wsClient } from '@jetlinks-web/core'
import { defer, map, timeout } from 'rxjs'

export interface NodeMetricSnapshot {
  scope: string
  instanceId: string
  sampledAt: number
  values: Record<string, { available: boolean; value: unknown }>
  metadata?: { properties: Array<{ id: string; name?: string; description?: string; valueType: Record<string, unknown>; expands?: Record<string, unknown> }> }
  observations?: Record<string, NodeMetricSnapshot>
}
export interface NodeRuntimeReplica {
  taskId?: string
  workerId?: string
  schedulerId: string
  sampledAt: number
  state: string
  metrics: NodeMetricSnapshot
  observations?: NodeMetricSnapshot
}
export interface NodeRuntimeInfo {
  ruleId: string
  nodeId: string
  runtimeState: string
  runningReplicas: number
  totalReplicas: number
  replicas: NodeRuntimeReplica[]
  metrics: NodeMetricSnapshot
}
export interface NodeRuntimeFrame {
  timestamp: number
  ruleIds: string[]
  observationStatus: 'ready' | 'partial' | 'unavailable'
  nodes: NodeRuntimeInfo[]
  metricMetadata?: NodeMetricSnapshot['metadata']
}

let subscriptionId = 0
export const observeRuleNodes = (ruleId: string, nodeIds: string[], locale: string) => defer(() =>
  wsClient.getWebSocket(`rule-nodes:${++subscriptionId}`, '/rule-instance/runtime/nodes/observe',
    { ruleIds: [ruleId], nodeIds, interval: 2000, locale }),
).pipe(map(message => message.payload as NodeRuntimeFrame), timeout({ each: 15000 }))
