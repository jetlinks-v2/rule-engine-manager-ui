import { computed } from 'vue'
import { theme } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import type { RuntimeResult } from './api'
import { runtimeMessages } from './runtimeMessages'
import { formatCount } from './presentation'

const TIME_LABEL_INTERVALS = 4

export function useRuntimeTrend(props: { data: RuntimeResult; latency?: boolean }) {
  const { t, locale } = useI18n({ useScope: 'local', messages: runtimeMessages })
  const { token } = theme.useToken()

  return computed<EChartsOption>(() => {
    const colors = token.value
    const rows = new Map(props.data.rows.map(row => [row.time, row]))
    const times: number[] = []
    for (let time = props.data.from; time < props.data.to; time += props.data.resolution) times.push(time)
    const points = times.map(time => rows.get(time))
    const hasFailures = props.data.rows.some(row => BigInt(row.failed) > 0n)
    const number = new Intl.NumberFormat(locale.value, { notation: 'compact', maximumFractionDigits: 1 })
    const timeLabel = new Intl.DateTimeFormat(locale.value, props.data.to - props.data.from <= 86400000
      ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
      : { month: '2-digit', day: '2-digit' })
    const labelStep = Math.max(1, Math.ceil((times.length - 1) / TIME_LABEL_INTERVALS))
    const latency = points.map(row => row?.p95Nanos == null ? null : row.p95Nanos / 1e6)

    return {
      animation: false,
      textStyle: { fontFamily: colors.fontFamily, fontSize: 12, color: colors.colorTextSecondary },
      tooltip: {
        trigger: 'axis', renderMode: 'richText', confine: true,
        backgroundColor: colors.colorBgElevated, borderColor: colors.colorBorderSecondary,
        textStyle: { fontFamily: colors.fontFamily, fontSize: 12, color: colors.colorText },
        valueFormatter: value => value == null ? '—' : Number(value).toLocaleString(locale.value, { maximumFractionDigits: 3 }),
        axisPointer: {
          type: 'line', lineStyle: { color: colors.colorBorder, type: 'dashed' },
          label: { formatter: ({ value }) => new Date(Number(value)).toLocaleString(locale.value) },
        },
      },
      grid: { left: 44, right: 12, top: 22, bottom: 24 },
      // 固定间隔的桶共用类目轴，避免时间轴自行取整后让两图刻度错位。
      xAxis: {
        type: 'category', data: times, boundaryGap: true,
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: {
          fontSize: 11, hideOverlap: true, margin: 10, color: colors.colorTextTertiary,
          interval: index => index % labelStep === 0 || index === times.length - 1,
          formatter: value => timeLabel.format(Number(value)),
        },
      },
      yAxis: {
        type: 'value', min: 0, splitNumber: 3, minInterval: props.latency ? undefined : 1,
        name: props.latency ? 'ms' : t('attemptUnit'), nameGap: 8,
        nameTextStyle: { fontSize: 11, color: colors.colorTextTertiary, align: 'right' },
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { fontSize: 11, color: colors.colorTextTertiary, formatter: value => number.format(value) },
        splitLine: { lineStyle: { color: colors.colorSplit, opacity: .6 } },
      },
      legend: {
        show: !props.latency && hasFailures, top: 0, right: 12, icon: 'circle', itemWidth: 6, itemHeight: 6,
        textStyle: { fontSize: 11, color: colors.colorTextSecondary },
      },
      series: props.latency ? [{
        name: t('p95') + ' (ms)', type: 'line', connectNulls: false, smooth: false,
        symbol: 'circle', showSymbol: true,
        lineStyle: { width: 1.5, color: colors.colorPrimary }, itemStyle: { color: colors.colorPrimary },
        areaStyle: { color: colors.colorPrimary, opacity: .04 },
        data: latency.map((value, index) => ({
          value, symbolSize: value !== null && latency[index - 1] == null && latency[index + 1] == null ? 4 : 0,
        })),
      }] : [
        {
          name: t('successes'), type: 'bar', stack: 'evaluations', barCategoryGap: '25%', barMaxWidth: 14,
          itemStyle: { color: colors.colorPrimary, opacity: .55 },
          tooltip: { valueFormatter: (_value, index) => formatCount(points[index]?.success, locale.value) },
          data: points.map(row => row ? Number(row.success) : null),
        },
        ...(hasFailures ? [{
          name: t('failures'), type: 'bar' as const, stack: 'evaluations', barCategoryGap: '25%', barMaxWidth: 14,
          itemStyle: { color: colors.colorError }, data: points.map(row => row ? Number(row.failed) : null),
          tooltip: { valueFormatter: (_value: unknown, index: number) => formatCount(points[index]?.failed, locale.value) },
        }] : []),
      ],
    }
  })
}
