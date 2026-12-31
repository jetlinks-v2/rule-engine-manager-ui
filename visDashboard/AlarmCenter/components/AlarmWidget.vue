<template>
  <section v-if="available" class="alarm-widget" :class="{ 'alarm-widget-metric': metric }" :data-alarm-kind="kind" :aria-label="title">
    <header v-if="!metric">
      <h3>{{ title }}<span v-if="helpKey" class="alarm-widget-help" @pointerdown.stop @mousedown.stop><DocumentHelp code="rule-engine/DashBoard" :help-key="helpKey" /></span></h3>
      <a-segmented v-if="kind === 'AlarmTrend' || handling" v-model:value="timeRange" class="alarm-widget-switch" :options="rangeOptions" />
      <div v-else-if="statistics" class="alarm-widget-actions">
        <a-segmented v-model:value="dimension" class="alarm-widget-switch" :options="dimensionOptions" />
        <a-button v-if="showMoreRanking" type="link" size="small" :disabled="loading" @click="rankingOpen = true">{{ t('alarmDashboard.viewMore') }}</a-button>
      </div>
    </header>
    <div v-if="loading && (!handling || !data.handling)" class="alarm-widget-state"><a-spin /></div>
    <div v-else-if="error || trendFailed" class="alarm-widget-state" role="alert">
      <CloudEmpty :description="t('alarmDashboard.loadError')" :image-style="{ height: '48px' }" />
    </div>
    <div v-else class="alarm-widget-content" :class="{ 'alarm-widget-quick': kind === 'QuickStart', 'alarm-widget-ranking': statistics }">
      <AlarmMetricPanel v-if="metric" :title="title" :icon="metricIcon" :event="kind === 'TodayEvents'" :data="data.metric" />
      <AlarmQuickStartPanel v-else-if="kind === 'QuickStart'" :actions="actions" @open="open" />
      <AlarmConfigurationGuide v-else-if="empty" :items="hints" :empty="emptyCopy" @open="open" />
      <template v-else-if="handling">
        <AlarmHandlingPanel :value="data.handling" :range="data.window" :source="handlingSource" :vision-enabled="capabilities.vision" :is-edit="isEdit" :loading="loading" />
      </template>
      <template v-else>
        <template v-if="kind === 'AlarmTrend'">
          <div v-if="failedSeries.length" class="alarm-widget-note" role="status" :title="t('alarmDashboard.seriesFailed', { names: failedSeries.join('、') })">
            {{ t('alarmDashboard.partialFailed') }}
          </div>
          <div class="alarm-chart"><AlarmTrendPanel :series="data.series" :time-range="timeRange" /></div>
        </template>
        <template v-else>
          <p class="alarm-widget-caption">{{ t('alarmDashboard.dimension.' + dimension) }} · {{ t('alarmDashboard.range.today') }}</p>
          <AlarmStatisticsPanel :items="data.ranking" :vision="kind === 'VisionStatistics'" :preview="isEdit" />
        </template>
      </template>
    </div>
    <AlarmRankingDialog v-if="statistics && rankingOpen" v-model:open="rankingOpen" :title="title" :items="data.ranking"
      :dimension="dimension" :preview="isEdit" :loading="loading" :error="error" />
  </section>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, onDeactivated, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import { useAlarmWidget } from '../hooks/useAlarmWidget'
import { useAlarmQuickStart } from '../hooks/useAlarmQuickStart'
import { useAlarmRuleConfiguration } from '../hooks/useAlarmRuleConfiguration'
import { configurationHintsFor } from '../services/configuration'
import AlarmConfigurationGuide from './AlarmConfigurationGuide.vue'
import { alarmRankingLimit, handlingSourceOf, isHandlingKind, isMetricKind, type AlarmDashboardKind, type AlarmWidgetInfo } from '../dashboard.types'
import { timeRanges } from '../dashboardConfig'
import AlarmMetricPanel from './AlarmMetricPanel.vue'
import AlarmQuickStartPanel from './AlarmQuickStartPanel.vue'

const AlarmHandlingPanel = defineAsyncComponent(() => import('./AlarmHandlingPanel.vue'))
const AlarmRankingDialog = defineAsyncComponent(() => import('./AlarmRankingDialog.vue'))
const AlarmTrendPanel = defineAsyncComponent(() => import('./AlarmTrendPanel.vue'))
const AlarmStatisticsPanel = defineAsyncComponent(() => import('./AlarmStatisticsPanel.vue'))
const props = defineProps<{ kind: AlarmDashboardKind; info?: AlarmWidgetInfo; isEdit: boolean }>()
const { t } = useI18n()
const { config, data, loading, error, empty, timeRange, dimension, capabilities, available } = useAlarmWidget(props.kind, toRef(props, 'info'), toRef(props, 'isEdit'))
const { actions, open } = useAlarmQuickStart(toRef(props, 'isEdit'), capabilities)
const rankingOpen = ref(false)
// 弹窗始终对应打开时的维度，离开页面后不保留浮层。
watch(dimension, () => { rankingOpen.value = false })
onDeactivated(() => { rankingOpen.value = false })
const { state: ruleConfiguration } = useAlarmRuleConfiguration(
  computed(() => props.isEdit || !available.value || isMetricKind(props.kind) || props.kind === 'QuickStart'), computed(() => capabilities.value.vision))
const hints = computed(() => configurationHintsFor(props.kind, ruleConfiguration.value, actions.value, capabilities.value.vision))
const emptyCopy = computed(() => ({
  title: hints.value.length === 1 ? t('alarmDashboard.configuration.missing.' + hints.value[0].source)
    : hints.value.length ? t('alarmDashboard.empty.noRules')
      : t('alarmDashboard.' + (statistics.value ? 'noStatistics' : handling.value ? 'empty.noHandling' : 'noTrend')),
  description: t('alarmDashboard.empty.' + (hints.value.length ? 'configureDescription'
    : statistics.value ? 'rankingDescription' : 'rangeDescription')),
}))
const handling = computed(() => isHandlingKind(props.kind))
const handlingSource = computed(() => handlingSourceOf(props.kind))
const metric = computed(() => isMetricKind(props.kind))
const statistics = computed(() => ['IotStatistics', 'VisionStatistics'].includes(props.kind))
const showMoreRanking = computed(() => statistics.value && !error.value && data.value.ranking.length > alarmRankingLimit)
const metricIcon = computed(() => props.kind === 'TodayEvents' ? 'FundOutlined' : props.kind === 'IotAlarms' ? 'DatabaseOutlined' : 'VideoCameraOutlined')
const title = computed(() => config.value.title || t('alarmDashboard.' + props.kind))
const widgetHelpKeys: Partial<Record<AlarmDashboardKind, string>> = {
  AlarmTrend: 'dashboard.alarmTrend',
  IotHandlingStatistics: 'dashboard.iotHandling',
  VisionHandlingStatistics: 'dashboard.visionHandling',
}
const helpKey = computed(() => widgetHelpKeys[props.kind])
const rangeOptions = computed(() => timeRanges.map(value => ({ value, label: t('alarmDashboard.range.' + value) })))
const dimensionOptions = computed(() => ['type', props.kind === 'IotStatistics' ? 'deviceType' : 'camera']
  .map(value => ({ value, label: t('alarmDashboard.dimension.' + value) })))
const failedSeries = computed(() => data.value.series.filter(item => item.failed).map(item => t('alarmDashboard.source.' + item.source)))
const trendFailed = computed(() => props.kind === 'AlarmTrend' && data.value.series.length > 0 && data.value.series.every(item => item.failed))
</script>
<style scoped lang="less">
.alarm-widget {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  color: var(--shell-ink-1);
  font-size: var(--fs-14);
  line-height: 1.4;
  background-color: var(--shell-surface-solid);
  border: 1px solid var(--shell-border);
  border-radius: var(--r-5);
  container: alarm-widget / inline-size;
}

.alarm-widget-metric {
  /* 网格行高为固定 px（h=4 为 120px），避免 2K/4K 根字号放大 rem 内边距导致溢出出现滚动条。 */
  padding: 14px 16px;
}

header {
  box-sizing: border-box;
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-3);
  min-height: 3.5rem;
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--shell-border);
}

.alarm-widget-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  max-width: 100%;
  min-width: 0;
}

.alarm-widget-actions :deep(.ant-btn-link) {
  height: auto;
  padding: 0;
  font-size: var(--fs-13);
}

h3 {
  min-width: 0;
  margin: 0;
  color: var(--shell-ink-1);
  font-size: var(--fs-15);
  font-weight: 600;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.alarm-widget-help {
  display: inline-flex;
  margin-inline-start: var(--space-1);
  vertical-align: middle;
}

.alarm-widget-switch {
  --jet-segmented-control-height: 1.875rem;
  max-width: 100%;
  min-width: 0;
  padding: 3px;
  overflow-x: auto;

  :deep(.ant-segmented-item-label) {
    min-height: 1.5rem;
    padding-inline: var(--space-3);
    font-size: var(--fs-12);
    font-weight: 500;
    line-height: 1.5rem;
  }

  :deep(.ant-segmented-item-selected .ant-segmented-item-label) {
    font-weight: 600;
  }
}

.alarm-widget-content {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: auto;
}

.alarm-widget:not(.alarm-widget-metric) .alarm-widget-content {
  padding: var(--space-4);
}

.alarm-widget:not(.alarm-widget-metric) .alarm-widget-ranking {
  padding-top: var(--space-3);
}

/* 移除空态尾部的默认留白，让图片和说明整体居中。 */
.alarm-widget :deep(.cloud-empty .ant-empty-description) {
  margin-bottom: 0;
}

.alarm-widget :deep(.cloud-empty .ant-empty-footer:empty) {
  display: none;
}

.alarm-widget-quick {
  display: block;
}

.alarm-widget-state {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-2);
  align-items: center;
  justify-content: center;
  min-height: 0;
  padding: var(--space-4);
  overflow: auto;
}

.alarm-widget-caption {
  flex: none;
  margin: 0 0 var(--space-3);
  color: var(--shell-ink-muted);
  font-size: var(--fs-12);
}

.alarm-chart {
  flex: 1;
  min-height: 0;
}

.alarm-widget-note {
  flex: none;
  color: var(--shell-ink-muted);
  font-size: var(--fs-12);
}
</style>

