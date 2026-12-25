import type { SceneProviderInfo } from '../../../api/scene-linkage'
import type { TriggerPickerOption } from './components/TriggerPickerModal.vue'

/** 快速、详细模式共享触发入口的顺序和文案，详细模式独有 Provider 接在这些入口之后。 */
const SCENE_TRIGGER_CATEGORIES = {
  device: { icon: 'ApiOutlined', label: 'IotSceneLinkage.triggerCategory.device', description: 'IotSceneLinkage.triggerCategoryDesc.device' },
  metric: { icon: 'LineChartOutlined', label: 'IotSceneLinkage.trigger.metric', description: 'IotSceneLinkage.triggerDesc.metric' },
  timer: { icon: 'ClockCircleOutlined', label: 'IotSceneLinkage.triggerCategory.timer', description: 'IotSceneLinkage.triggerCategoryDesc.timer' },
  'iot-alarm': { icon: 'AlertOutlined', label: 'IotSceneLinkage.triggerCategory.iotAlarm', description: 'IotSceneLinkage.triggerCategoryDesc.iotAlarm' },
  'visual-alarm': { icon: 'EyeOutlined', label: 'IotSceneLinkage.triggerCategory.visualAlarm', description: 'IotSceneLinkage.triggerCategoryDesc.visualAlarm' },
  'ai-event': { icon: 'RadarChartOutlined', label: 'IotSceneLinkage.triggerCategory.aiEvent', description: 'IotSceneLinkage.triggerCategoryDesc.aiEvent' },
  manual: { icon: 'ThunderboltOutlined', label: 'IotSceneLinkage.triggerCategory.manual', description: 'IotSceneLinkage.triggerCategoryDesc.manual' },
  collector: { icon: 'DatabaseOutlined', label: 'IotSceneLinkage.triggerType.collector', description: 'IotSceneLinkage.triggerTypeDesc.collector' },
} as const

const SCENE_TRIGGER_CATEGORY_ORDER: string[] = Object.keys(SCENE_TRIGGER_CATEGORIES)

/** 两类告警共用 alarm，需要同时具备相应来源。视觉告警目标和 ai-event 由同一后端配置注册。 */
export function isTriggerCategorySupported(category: string, providers: readonly string[]): boolean {
  if (category === 'iot-alarm') return providers.includes('alarm') && providers.includes('device')
  if (category === 'visual-alarm') return providers.includes('alarm') && providers.includes('ai-event')
  return providers.includes(category)
}

type Category = keyof typeof SCENE_TRIGGER_CATEGORIES

/** 由后端触发器生成入口。设备和定时的子类型在各自弹窗中选择，告警按可用来源拆分。 */
export function sceneTriggerOptions(
  providers: SceneProviderInfo[], locked: string[], t: (key: string) => string, mode: 'quick' | 'detail',
): TriggerPickerOption[] {
  const supported = providers.map(item => item.provider)
  const text = (value: string | undefined, fallback: string) => value?.startsWith('IotSceneLinkage.') ? t(value) : value || t(fallback)
  const options = providers.flatMap<TriggerPickerOption>(({ provider, name, description }) => {
    if (provider === 'multi') return []
    const categories = provider === 'alarm'
      ? ['iot-alarm', 'visual-alarm'].filter(key => isTriggerCategorySupported(key, supported))
      : [provider]
    return categories.flatMap<TriggerPickerOption>(category => {
      const entry = Object.hasOwn(SCENE_TRIGGER_CATEGORIES, category) ? SCENE_TRIGGER_CATEGORIES[category as Category] : undefined
      // 详细配置保留后端扩展，快速配置只展示能编辑并保存的类型。
      if (!entry && mode === 'quick') return []
      const label = entry ? t(entry.label) : text(name, `IotSceneLinkage.triggerType.${provider}`)
      const hint = entry ? t(entry.description) : text(description, `IotSceneLinkage.triggerTypeDesc.${provider}`)
      const quickKind = provider === 'device' ? 'property' : provider === 'timer' ? 'repeat' : category
      return [{
        provider, category, value: mode === 'quick' ? quickKind : category,
        label, description: hint, categoryLabel: label, categoryDescription: hint,
        icon: entry?.icon || 'ThunderboltOutlined',
        disabled: Boolean(locked.length && !locked.includes(provider)),
        disabledReason: 'IotSceneLinkage.message.triggerProviderLocked',
      }]
    })
  })
  const rank = (option: TriggerPickerOption) => {
    const index = SCENE_TRIGGER_CATEGORY_ORDER.indexOf(option.category || option.provider)
    return index < 0 ? SCENE_TRIGGER_CATEGORY_ORDER.length : index
  }
  return options.sort((a, b) => rank(a) - rank(b))
}
