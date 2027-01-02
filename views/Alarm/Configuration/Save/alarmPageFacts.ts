import type { HomeAgentCapabilityProvider } from '@jetlinks-web-core/layout/components/AiChat/homeAgentContracts'
import type { detail } from '@rule-engine-manager-ui/api/configuration'
import type { query } from '@rule-engine-manager-ui/api/scene'

interface AlarmReadback {
  permissionKey: string
  currentId: () => string | undefined
  canRead: (menu: string, fullPath?: string) => boolean
  detail: typeof detail
  query: typeof query
}

export const sceneMenu = 'rule-engine/Scene'

export const createAlarmReadbackProvider = (page: AlarmReadback): HomeAgentCapabilityProvider => ({
  id: 'alarm-configuration-readback',
  async getPageFacts(context) {
    const id = page.currentId()
    const visible = (menu: string) => page.canRead(menu, context.currentRoute?.fullPath)
      && context.findCurrentMenu?.(menu)?.code === menu
    const current = () => page.currentId() === id && visible(page.permissionKey)
    if (!id || !current()) return

    const result = await page.detail(id).catch(() => undefined)
    if (!current() || result?.status !== 200 || result.success === false || result.result?.id !== id) return
    const saved = result.result
    const state = saved.state?.value
    const facts = {
      queriedAt: Date.now(),
      basicInfoSaved: true,
      modifiedAt: Number.isFinite(saved.modifyTime) ? saved.modifyTime : null,
      alarmEnabled: state === 'enabled' ? true : state === 'disabled' ? false : null,
      visibleLinkedSceneCount: null as number | null,
      startedVisibleSceneCount: null as number | null,
      notificationDelivered: null,
    }
    if (!visible(sceneMenu)) return facts

    // 沿用关联场景页的过滤条件，部分返回时不把当前页的启用数当作总数。
    const response = await page.query({
      terms: [{ type: 'and', terms: [{ column: 'id', termType: 'alarm-bind-rule', value: id }] }],
      includes: ['id', 'state'],
      pageIndex: 0,
      pageSize: 12,
    }).catch(() => undefined)
    if (!current() || !visible(sceneMenu)) return
    const { total, data } = response?.status === 200 && response.success !== false ? response.result ?? {} : {}
    if (!Array.isArray(data) || !Number.isSafeInteger(total) || total < data.length) return facts
    facts.visibleLinkedSceneCount = total
    if (total === data.length && data.every(row => ['started', 'disable'].includes(row?.state?.value))) {
      facts.startedVisibleSceneCount = data.filter(row => row.state.value === 'started').length
    }
    return facts
  },
})
