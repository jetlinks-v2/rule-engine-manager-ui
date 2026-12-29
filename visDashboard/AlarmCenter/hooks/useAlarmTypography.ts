import { computed, getCurrentScope, onScopeDispose, ref } from 'vue'
import { theme } from 'ant-design-vue'

const fontFamily = "-apple-system, 'PingFang SC', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif"

/** 数据可视化语义色。浅色在前，暗色在后；不跟随 Ant 状态色，避免军绿与猪肝棕进入柱体。 */
const palette = {
  light: {
    events: '#94a3b8',
    iot: '#0284c7',
    vision: '#38bdf8',
    handled: '#5ec29f',
    active: '#ee9f4a',
    textMuted: '#7c8b9e',
    textPrimary: '#161c24',
    textSecondary: '#4a5568',
    axisLine: '#e9eef3',
    splitLine: '#eef2f6',
    surface: '#ffffff',
    border: '#eef2f6',
    track: '#f3f6f9',
    hoverBand: 'rgba(22, 28, 36, 0.04)',
    shadow: '0 8px 24px rgba(22, 28, 36, 0.12)',
  },
  dark: {
    events: '#64748b',
    iot: '#38bdf8',
    vision: '#7dd3fc',
    handled: '#4fd1a5',
    active: '#f6ad55',
    textMuted: '#7a8ca3',
    textPrimary: '#edf3f8',
    textSecondary: '#9baac0',
    axisLine: 'rgba(75, 92, 114, 0.42)',
    splitLine: '#1f2935',
    surface: '#131921',
    border: '#1f2935',
    track: '#1e2733',
    hoverBand: 'rgba(148, 163, 184, 0.08)',
    shadow: '0 8px 24px rgba(0, 0, 0, 0.46)',
  },
} as const

type ChartMode = keyof typeof palette

function hasDocument() {
  return typeof window !== 'undefined' && typeof document !== 'undefined'
}

function isDarkTheme() {
  if (!hasDocument()) return false
  return document.documentElement.dataset.themeStyle === 'dark'
}

function cssVar(name: string, fallback: string) {
  if (!hasDocument()) return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

function trackColor(fallback: string) {
  if (!hasDocument()) return fallback
  const style = getComputedStyle(document.documentElement)
  return style.getPropertyValue('--shell-surface-subtle').trim()
    || style.getPropertyValue('--shell-control-bg').trim()
    || fallback
}

function useChartMode() {
  const { token } = theme.useToken()
  const dark = ref(isDarkTheme())
  if (hasDocument()) {
    const observer = new MutationObserver(() => {
      dark.value = isDarkTheme()
    })
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme-style'] })
    if (getCurrentScope()) onScopeDispose(() => observer.disconnect())
  }
  return computed<ChartMode>(() => {
    // 读取 Ant Design token，使仅切换 ConfigProvider 时图表主题也会重算。
    void token.value
    return dark.value ? 'dark' : 'light'
  })
}

/** 页面文字与图表轴文字共用的字体度量。 */
export function useAlarmTypography() {
  const chartTheme = useAlarmChartTheme()
  return computed(() => ({
    fontFamily: chartTheme.value.fontFamily,
    fontSize: chartTheme.value.fontSize,
    fontWeight: 400 as const,
    color: chartTheme.value.color,
  }))
}

/** 告警中心五张图共用的字体、色板、轴线与白瓷 Tooltip。 */
export function useAlarmChartTheme() {
  const mode = useChartMode()
  return computed(() => {
    const tone = palette[mode.value]
    const textMuted = cssVar('--shell-ink-muted', tone.textMuted)
    const textPrimary = cssVar('--shell-ink-1', tone.textPrimary)
    const textSecondary = cssVar('--shell-ink-2', tone.textSecondary)
    const axisLineColor = cssVar('--shell-divider', tone.axisLine)
    const splitLineColor = cssVar('--shell-border', tone.splitLine)
    const surface = cssVar('--shell-surface-solid', tone.surface)
    const border = cssVar('--shell-border', tone.border)
    const textStyle = { fontFamily, fontSize: 12, fontWeight: 400 as const, color: textMuted }
    return {
      fontFamily,
      fontSize: 12,
      fontWeight: 400 as const,
      color: textMuted,
      textPrimary,
      textSecondary,
      textStyle,
      colors: {
        events: tone.events,
        iot: tone.iot,
        vision: tone.vision,
        handled: tone.handled,
        active: tone.active,
      },
      axisLineColor,
      splitLineColor,
      trackBg: trackColor(tone.track),
      hoverBandColor: tone.hoverBand,
      axisPointer: { type: 'shadow' as const, z: 0, shadowStyle: { color: tone.hoverBand } },
      splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' as const } },
      tooltip: {
        backgroundColor: surface,
        borderColor: border,
        borderWidth: 1,
        padding: [10, 12] as [number, number],
        borderRadius: 10,
        textStyle: { fontFamily, fontSize: 12, fontWeight: 400 as const, color: textPrimary },
        extraCssText: `box-shadow: ${tone.shadow}; max-width: min(360px, calc(100vw - 32px)); white-space: normal; overflow-wrap: anywhere;`,
      },
      rich: {
        label: { fontFamily, fontSize: 12, fontWeight: 400, color: textMuted },
        value: { fontFamily, fontSize: 13, fontWeight: 600, color: textPrimary },
      },
    }
  })
}
