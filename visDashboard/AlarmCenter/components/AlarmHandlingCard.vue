<template>
  <a-card class="alarm-handling-card" :bordered="false" :body-style="{ padding: standalone ? '0' : 'var(--space-3)' }">
    <div v-if="!standalone" class="alarm-handling-card__head">
      <span class="alarm-handling-card__icon" :class="vision ? 'is-vision' : 'is-iot'"><AIcon :type="vision ? 'WarningOutlined' : 'AlertOutlined'" /></span>
      <span class="alarm-handling-card__title">{{ title }}</span>
    </div>
    <div v-if="data.failed" class="alarm-handling-card__chart alarm-handling-card__empty" role="alert">
      <CloudEmpty :description="t('alarmDashboard.loadError')" :image-style="{ height: '48px' }" />
    </div>
    <div v-else class="alarm-handling-card__chart" role="img" :aria-label="summary">
      <Echarts :option="option" :library="libraries" />
    </div>
  </a-card>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BarChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TitleComponent, TooltipComponent } from 'echarts/components'
import dayjs from 'dayjs'
import Echarts from '@jetlinks-web-core/components/Echarts'
import { useAlarmChartTheme } from '../hooks/useAlarmTypography'
import type { AlarmHandlingPoint, AlarmHandlingStats, AlarmQueryRange } from '../dashboard.types'

const props = defineProps<{ title: string; data: AlarmHandlingStats; range?: AlarmQueryRange; vision?: boolean; standalone?: boolean }>()
const { t, locale } = useI18n()
const chartTheme = useAlarmChartTheme()
const libraries = [BarChart, GridComponent, LegendComponent, TitleComponent, TooltipComponent]
const format = (value: number | null) => value === null ? t('alarmDashboard.handling.noData') : value.toLocaleString(locale.value)
const segments = computed(() => [
  { key: 'handled' as const, label: t('alarmDashboard.handling.handled'), value: props.data.handled, color: chartTheme.value.colors.handled },
  { key: 'active' as const, label: t('alarmDashboard.handling.active'), value: props.data.active, color: chartTheme.value.colors.active },
])
const summary = computed(() => [
  t('alarmDashboard.handling.total') + ' ' + format(props.data.total),
  ...segments.value.map(segment => segment.label + ' ' + format(segment.value)),
].join(', '))

/** 只给该时间桶最上层可见段加顶圆角，被盖住的下段保持直角以便堆叠贴合。 */
function handlingTopRadius(point: AlarmHandlingPoint, key: 'handled' | 'active') {
  const top = point.active > 0 ? 'active' : point.handled > 0 ? 'handled' : ''
  return top === key ? [4, 4, 0, 0] : [0, 0, 0, 0]
}

const option = computed(() => {
  const theme = chartTheme.value
  return {
    animation: false,
    textStyle: theme.textStyle,
    title: {
      text: `{label|${t('alarmDashboard.handling.total')}}  {value|${format(props.data.total)}}`,
      left: 0,
      top: 0,
      padding: 0,
      textStyle: { fontFamily: theme.fontFamily, rich: theme.rich },
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: theme.axisPointer,
      renderMode: 'html',
      appendTo: 'body',
      ...theme.tooltip,
      valueFormatter: (value: number) => format(value),
    },
    legend: {
      top: 0,
      right: 0,
      padding: 0,
      selectedMode: false,
      icon: 'roundRect',
      itemWidth: 10,
      itemHeight: 6,
      itemGap: 16,
      textStyle: { fontFamily: theme.fontFamily, fontSize: 12, rich: theme.rich },
      data: segments.value.map(segment => segment.label),
      formatter: (name: string) => `{label|${name}}  {value|${format(segments.value.find(segment => segment.label === name)?.value ?? null)}}`,
    },
    grid: { top: 40, bottom: 8, left: 4, right: 8, containLabel: true },
    // 窄卡将图例放到总量下一行，恢复宽度后回到右上同一行。
    media: [
      { query: { maxWidth: 520 }, option: { legend: { top: 24, itemGap: 12 }, grid: { top: 64 } } },
      { option: { legend: { top: 0, itemGap: 16 }, grid: { top: 40 } } },
    ],
    xAxis: {
      type: 'category',
      data: props.data.points.map(point => dayjs(point.timestamp).format('YYYY-MM-DD HH:mm')),
      axisLabel: {
        ...theme.textStyle,
        hideOverlap: true,
        margin: 10,
        formatter: (value: string) => dayjs(value).format(props.range?.interval === '1d' ? 'MM-DD' : 'HH:mm'),
      },
      axisTick: { show: false },
      axisLine: { lineStyle: { color: theme.axisLineColor } },
    },
    yAxis: {
      type: 'value',
      min: 0,
      minInterval: 1,
      splitNumber: 3,
      axisLabel: {
        ...theme.textStyle,
        margin: 10,
        formatter: (value: number) => !props.data.total && value > 0 ? ''
          : value.toLocaleString(locale.value, { notation: 'compact', maximumFractionDigits: 1 }),
      },
      splitLine: { show: Boolean(props.data.total), lineStyle: { color: theme.splitLineColor, type: 'dashed' } },
    },
    series: segments.value.map(segment => ({
      name: segment.label,
      type: 'bar',
      stack: 'handling',
      z: 2,
      barWidth: '46%',
      barMaxWidth: 16,
      itemStyle: { color: segment.color },
      // 多时间桶保留精简图形，精确数量通过同轴提示读取，避免标签互相遮挡。
      label: { show: false },
      data: props.data.points.map(point => ({
        value: point[segment.key],
        itemStyle: { borderRadius: handlingTopRadius(point, segment.key) },
      })),
    })),
  }
})
</script>
<style scoped lang="less">
.alarm-handling-card {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  height: 100%;
  color: inherit;
  background: transparent;
  border: 0;
  border-radius: var(--r-2);
  box-shadow: none;
  container: alarm-handling-card / inline-size;

  :deep(.ant-card-body) {
    display: flex;
    flex: 1;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }
}

.alarm-handling-card__head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  margin-bottom: var(--space-3);
}

.alarm-handling-card__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: var(--r-pill);

  &.is-iot {
    color: var(--shell-accent-sky-ink);
    background: var(--shell-accent-sky-bg);
  }

  &.is-vision {
    color: var(--shell-status-info-text);
    background: var(--shell-status-info-bg);
  }
}

.alarm-handling-card__title {
  font-size: var(--fs-14);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.alarm-handling-card__chart {
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: 11rem;
}

.alarm-handling-card__empty {
  display: flex;
  align-items: center;
  justify-content: center;
}

@container alarm-handling-card (max-width: 420px) {
  .alarm-handling-card__chart {
    min-height: 9.5rem;
  }
}
</style>
