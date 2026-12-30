import { computed, ref, type Ref } from 'vue'
import { triggerProvider, applyMultiTriggerForm, defaultMultiTriggerForm, MULTI_TRIGGER_PROVIDERS, toMultiTriggerForm, type SceneLinkageForm, type SceneTriggerKind } from '../utils'

export const useMultiSceneTrigger = (
  form: SceneLinkageForm,
  supportedTriggers: Ref<string[]>,
  onSingleTrigger: () => void,
  isEditing: () => boolean,
  clearTrigger: () => void,
) => {
  const addingMultiTrigger = ref(false)
  const isMulti = computed(() => Boolean(form.multiTriggers?.length))
  const supported = (kind: SceneTriggerKind) => MULTI_TRIGGER_PROVIDERS.some(provider =>
    provider === triggerProvider(kind) && supportedTriggers.value.includes(provider))
  const showMultiTriggerControl = computed(() => supportedTriggers.value.includes('multi')
    && (isMulti.value || (!isEditing() && supported(form.triggerKind))))

  const addMultiTrigger = () => {
    if (showMultiTriggerControl.value) addingMultiTrigger.value = true
  }

  // 选择完成才从单触发切换为组合。之后每张卡片直接编辑叶子，根表单不再回写卡片。
  const selectTrigger = (kind: SceneTriggerKind) => {
    if (!supportedTriggers.value.includes('multi') || !supported(kind)) return false
    if (!isMulti.value && form.triggerKind && !showMultiTriggerControl.value) return false
    const next = defaultMultiTriggerForm()
    next.triggerKind = kind
    const previous = form.multiTriggers || (form.triggerKind ? [toMultiTriggerForm(form)] : [])
    form.multiTriggers = [...previous, next]
    addingMultiTrigger.value = false
    return true
  }

  const removeMultiTrigger = (index: number) => {
    const triggers = form.multiTriggers
    if (!triggers?.[index]) return
    if (triggers.length === 1) {
      clearTrigger()
      return
    }
    const remaining = triggers.filter((_, triggerIndex) => triggerIndex !== index)
    // 已保存的组合即使只剩一项，也必须保留原来的根类型。
    if (remaining.length === 1 && !isEditing()) {
      applyMultiTriggerForm(form, remaining[0])
      form.multiTriggers = undefined
      onSingleTrigger()
    } else {
      form.multiTriggers = remaining
    }
  }

  return {
    addingMultiTrigger,
    isMulti,
    showMultiTriggerControl,
    addMultiTrigger,
    cancelTriggerPicker: () => { addingMultiTrigger.value = false },
    removeMultiTrigger,
    selectTrigger,
  }
}
