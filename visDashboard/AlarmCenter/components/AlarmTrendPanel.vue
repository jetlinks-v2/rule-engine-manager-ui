<template>
  <CloudEmpty v-if="!hasData" class="alarm-trend-empty" :description="t('alarmDashboard.noTrend')" />
  <Echarts v-else :option="option" :library="libraries" />
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import dayjs from 'dayjs'
import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import Echarts from '@jetlinks-web-core/components/Echarts'
import { useAlarmChartTheme } from '../hooks/useAlarmTypography'
import type { AlarmTimeRange, AlarmTrendSeries } from '../dashboard.types'

const props = defineProps<{ series: AlarmTrendSeries[]; timeRange: AlarmTimeRange }>()
const { t } = useI18n()
const chartTheme = useAlarmChartTheme()
const libraries = [BarChart, LineChart, GridComponent, LegendComponent, TooltipComponent]
const hasData = computed(() => props.series.some(item => !item.failed && item.points.length))
const option = computed(() => {
  const theme = chartTheme.value
  const series = props.series.filter(item => !item.failed)
  const timestamps = [...new Set(series.flatMap(item => item.points.map(point => point.timestamp)))].sort((a, b) => a - b)
  const hasEvents = series.some(item => item.source === 'events')
  const hasAlarms = series.some(item => item.source !== 'events')
  const dualAxis = hasEvents && hasAlarms
  // 某一来源缺少时间桶时保留 null，不把未提供的采样值伪装成 0。
  return {
    textStyle: theme.textStyle,
    tooltip: {
      trigger: 'axis',
      axisPointer: theme.axisPointer,
      renderMode: 'html',
      appendTo: 'body',
      ...theme.tooltip,
    },
    legend: {
      top: 0,
      right: 0,
      itemWidth: 12,
      itemHeight: 6,
      itemGap: 16,
      textStyle: { ...theme.textStyle, color: theme.textSecondary },
      data: series.map(item => {
        const name = t('alarmDashboard.source.' + item.source)
        return item.source === 'events'
          ? { name, icon: 'path://M0,2 H12 V4 H0 Z' }
          : { name, icon: 'roundRect' }
      }),
    },
    grid: { top: dualAxis ? 52 : 38, bottom: 8, left: 4, right: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: timestamps.map(timestamp => dayjs(timestamp).format(props.timeRange === 'today' || props.timeRange === 'yesterday' ? 'HH:mm' : 'MM-DD')),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: theme.axisLineColor } },
      axisLabel: { ...theme.textStyle, hideOverlap: true, margin: 10 },
    },
    yAxis: dualAxis
      ? [
          {
            type: 'value',
            name: t('alarmDashboard.count'),
            nameGap: 12,
            nameTextStyle: { ...theme.textStyle, align: 'left' },
            min: 0,
            minInterval: 1,
            splitNumber: 4,
            axisLabel: { ...theme.textStyle, margin: 10 },
            splitLine: theme.splitLine,
          },
          {
            type: 'value',
            name: t('alarmDashboard.source.events'),
            nameGap: 12,
            nameTextStyle: { ...theme.textStyle, align: 'right' },
            min: 0,
            minInterval: 1,
            alignTicks: true,
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: { ...theme.textStyle, margin: 10 },
            splitLine: { show: false },
          },
        ]
      : {
          type: 'value',
          min: 0,
          minInterval: 1,
          splitNumber: 4,
          axisLabel: { ...theme.textStyle, margin: 10 },
          splitLine: theme.splitLine,
        },
    series: series.map(item => {
      const counts = new Map(item.points.map(point => [point.timestamp, point.count]))
      const data = timestamps.map(timestamp => counts.get(timestamp) ?? null)
      const name = t('alarmDashboard.source.' + item.source)
      if (item.source === 'events') {
        return {
          name,
          type: 'line',
          yAxisIndex: dualAxis ? 1 : 0,
          z: 1,
          // 限制在 x 方向平滑，避免零值过渡下探到负值区。
          smooth: 0.25,
          smoothMonotone: 'x',
          showSymbol: false,
          symbol: 'circle',
          symbolSize: 6,
          connectNulls: false,
          lineStyle: { width: 2, color: theme.colors.events },
          itemStyle: { color: theme.colors.events },
          data,
        }
      }
      return {
        name,
        type: 'bar',
        yAxisIndex: 0,
        z: 2,
        barMaxWidth: 14,
        barGap: '15%',
        barCategoryGap: '28%',
        itemStyle: { color: theme.colors[item.source], borderRadius: [4, 4, 0, 0] },
        data,
      }
    }),
  }
})
</script>
<style scoped lang="less">
.alarm-trend-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}
</style>
