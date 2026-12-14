<template>
  <MetricWorkspace v-if="scopeKey" :key="scopeKey" :scope-key="scopeKey" :selection="selection" :overview-query="overview" :initial-reference="initialReference" :initial-template="initialTemplate" :editable="auth.hasPermission('rule-engine/Metric:save')" @configuration="inspectConfiguration" @apply-started="consumeTemplate" @update:overview-query="changeOverview" @navigate="navigate" @template="openTemplate" @update:selection="changeSelection" @to-business="toBusiness" />
</template>
<script setup lang="ts">
import MetricWorkspace from '../../components/Metric/workspace/MetricWorkspace.vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import type { RouteLocationRaw } from 'vue-router'
import { useAuthStore, useUserStore } from '@jetlinks-web-core/store'
import { type MetricWorkspaceSelection, type MetricReference } from '@rule-engine-manager-ui/components/Metric'
import { useProjectRouter } from '@jetlinks-web-core/hooks'
import { getRequestTenantDomain } from '@jetlinks-web-core/utils/request-context'
import { metricReferenceFromQuery, metricBusinessQuery, metricScopeKey, metricWorkspaceQuery, metricWorkspaceSelectionFromQuery,metricOverviewFromQuery,metricOverviewQuery } from '../../components/Metric/location'
import type {OverviewQuery} from '../../components/Metric/overview/api'
import type {MetricTemplateEntity} from '../../components/Metric/types'
const route = useRoute()
const router = useProjectRouter()
const user = useUserStore()
const auth = useAuthStore()
const selection = computed(() => metricWorkspaceSelectionFromQuery(route.query))
const overview = computed(()=>metricOverviewFromQuery(route.query))
const scopeKey = computed(() => metricScopeKey(user.userInfo.id || '', router.projectId.value || '', getRequestTenantDomain() || ''))
const initialReference = computed(() => selection.value && metricReferenceFromQuery(route.query, selection.value))
const initialTemplate = computed(()=>typeof route.query.metricApplyTemplate === 'string' && typeof route.query.metricApplyVersion === 'string'
  ? {id:route.query.metricApplyTemplate,version:route.query.metricApplyVersion} : undefined)
function changeOverview(value:OverviewQuery){void router.replace({path:route.path,query:metricOverviewQuery(route.query,value)})}
function consumeTemplate() {
  const query = {...route.query}; delete query.metricApplyTemplate; delete query.metricApplyVersion
  void router.replace({path:route.path,query})
}
function changeSelection(value?: MetricWorkspaceSelection) {
  if (value?.ownerType === selection.value?.ownerType && value?.ownerId === selection.value?.ownerId) return
  void router.replace({ path: route.path, query: metricWorkspaceQuery(route.query, value) })
}
function navigate(value:MetricWorkspaceSelection,reference?:MetricReference) {
  void router.push({path:route.path,query:{...metricWorkspaceQuery(route.query,value),metricTask:undefined,metricConfigId:reference?.configId,metricOutputId:reference?.outputId}})
}
function openTemplate(value:MetricTemplateEntity) {
  void router.push({path:'/rule-engine/metric-templates',query:{metricTemplateId:value.id}})
}
function inspectConfiguration(value:{id?:string;targetType:string}){
  void router.push({path:route.path,query:metricWorkspaceQuery(route.query,{ownerType:value.targetType,ownerId:''})})
}
function toBusiness(target: RouteLocationRaw, reference?: MetricReference) {
  if (typeof target === 'string' || !selection.value) { void router.push(target); return }
  void router.push({ ...target, query: metricBusinessQuery(target.query || {}, selection.value, reference) })
}
</script>
