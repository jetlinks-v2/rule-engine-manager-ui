import i18n from '@jetlinks-web-core/locales'
import { useAuthStore } from '@jetlinks-web-core/store/auth'
import type { HomeAgentCapabilityContext } from '@jetlinks-web-core/layout/components/AiChat/homeAgentContracts'

const configurationMenu = 'rule-engine/Alarm/Configuration'

/** Shared by the dashboard and project hosts without granting either one a form action. */
export const getAlarmConfigurationGuidance = (context: HomeAgentCapabilityContext) => (
  context.menus.some(menu => menu.code === configurationMenu)
  && (!context.findCurrentMenu || context.findCurrentMenu(configurationMenu)?.code === configurationMenu)
  && useAuthStore().hasPermission(configurationMenu + ':add')
    ? [i18n.global.t('alarmPrefill.guidance')]
    : []
)
