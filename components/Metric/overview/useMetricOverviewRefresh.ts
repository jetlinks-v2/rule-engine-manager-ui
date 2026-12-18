import { onActivated, onDeactivated, onMounted, onScopeDispose, ref } from 'vue'

const refreshDelay = 15_000

/** Keep one snapshot refresh in flight and stop scheduling when the overview is off screen. */
export function useMetricOverviewRefresh(read: () => Promise<void>, canRefresh: () => boolean) {
  const refreshing = ref(false)
  let active = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function stopTimer() {
    clearTimeout(timer)
    timer = undefined
  }

  function schedule() {
    stopTimer()
    if (active && !document.hidden) timer = setTimeout(() => { void refreshNow() }, refreshDelay)
  }

  async function refreshNow() {
    if (!active || document.hidden) return
    if (refreshing.value || !canRefresh()) { schedule(); return }
    refreshing.value = true
    try { await read() } finally {
      refreshing.value = false
      schedule()
    }
  }

  onMounted(() => {
    active = true
    document.addEventListener('visibilitychange', schedule)
    schedule()
  })
  onActivated(() => { active = true; schedule() })
  onDeactivated(() => { active = false; stopTimer() })
  onScopeDispose(() => {
    active = false
    stopTimer()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', schedule)
  })

  return { refreshing, refreshNow }
}
