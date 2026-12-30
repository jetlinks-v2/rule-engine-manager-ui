<template>
  <CloudEmpty v-if="!visibleItems.length" class="alarm-ranking-empty" :description="t('alarmDashboard.noStatistics')" />
  <div v-else ref="chartContainer" class="alarm-ranking-scroll">
    <div class="alarm-ranking-chart">
      <Echarts :option="option" :library="libraries" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { BarChart } from 'echarts/charts'
import { format as echartsFormat } from 'echarts/core'
import { GridComponent, TooltipComponent } from 'echarts/components'
import Echarts from '@jetlinks-web-core/components/Echarts'
import { useAlarmChartTheme } from '../hooks/useAlarmTypography'
import { alarmRankingLimit, type AlarmRankItem } from '../dashboard.types'
const props = defineProps<{ items: AlarmRankItem[]; vision: boolean; preview: boolean }>()
const { t, locale } = useI18n()
// 完整结果留给查看更多弹窗；历史配置中的数量不改变卡片前十规则。
const visibleItems = computed(() => props.items.slice(0, alarmRankingLimit))
const chartTheme = useAlarmChartTheme()
const libraries = [BarChart, GridComponent, TooltipComponent]
const chartContainer = ref<HTMLDivElement>()
const { width: chartWidth } = useElementSize(chartContainer)
// 名称列跟随卡片宽度伸缩，同时为柱图和数量保留空间。
const labelWidth = computed(() => Math.round(Math.min(192, Math.max(80, (chartWidth.value || 400) * 0.24))))

/** 只补全被省略的轴标签；短名称直接阅读，柱子继续展示原有名称与数量。 */
function formatAxisLabelTooltip(params: { value: string; isTruncated: () => boolean }) {
  return params.isTruncated() ? echartsFormat.encodeHTML(params.value) : ''
}
const labels = computed(() => visibleItems.value.map(item => props.preview && item.name.startsWith('preview.')
  ? t('alarmDashboard.' + item.name) : item.name))
const option = computed(() => {
  const theme = chartTheme.value
  const count = visibleItems.value.length
  const barSize = count <= 3 ? 18 : count <= 6 ? 15 : 12
  const radius = Math.floor(barSize / 2)
  return {
    textStyle: theme.textStyle,
    tooltip: {
      trigger: 'axis',
      axisPointer: theme.axisPointer,
      renderMode: 'html',
      appendTo: 'body',
      ...theme.tooltip,
    },
    grid: { top: 8, bottom: 8, left: 4, right: 64, containLabel: true },
    xAxis: {
      type: 'value',
      minInterval: 1,
      splitNumber: 4,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: theme.textStyle,
      splitLine: theme.splitLine,
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: labels.value,
      tooltip: { show: true, formatter: formatAxisLabelTooltip },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        ...theme.textStyle,
        width: labelWidth.value,
        overflow: 'truncate',
        margin: 12,
        color: theme.textPrimary,
        fontWeight: 500,
      },
    },
    series: [{
      name: t('alarmDashboard.count'),
      type: 'bar',
      z: 2,
      barWidth: barSize,
      barMaxWidth: barSize,
      showBackground: true,
      backgroundStyle: { color: theme.trackBg, borderRadius: [0, radius, radius, 0] },
      itemStyle: { color: props.vision ? theme.colors.vision : theme.colors.iot, borderRadius: [0, radius, radius, 0] },
      label: {
        ...theme.textStyle,
        show: true,
        position: 'right',
        distance: 10,
        color: theme.textPrimary,
        fontWeight: 600,
        formatter: (params: { value: number }) => params.value.toLocaleString(locale.value),
      },
      data: visibleItems.value.map(item => item.count),
    }],
  }
})
</script>
<style scoped lang="less">
.alarm-ranking-empty {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 0;
}

.alarm-ranking-scroll {
  flex: 1;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.alarm-ranking-chart {
  width: 100%;
  height: 100%;
}
</style>
