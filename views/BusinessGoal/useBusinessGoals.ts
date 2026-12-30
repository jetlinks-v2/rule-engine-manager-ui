import { accessChanged } from './goalAccess'
import { computed, onMounted, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { useRoute } from 'vue-router'
import { randomString } from '@jetlinks-web/utils'
import { useAuthStore } from '@jetlinks-web-core/store/auth'
import { goalsApi } from '../../api/business-goals'
import { initialSelection } from './initialSelection'
import { messages } from './messages'
import { newDraft, readDraft, type Draft, type Progress, type Goal, type Summary } from './model'
import { onGoalReturn, useGoalResults } from './useGoalResults'
import { useGoalEditor } from './useGoalEditor'

export function useBusinessGoals() {
  const { t } = useI18n({ useScope: 'local', messages })
  const auth = useAuthStore()
  const capabilities = shallowRef<string[]>([])
  const editable = computed(() => auth.hasPermission('rule-engine/BusinessGoal:save'))
  const filters = reactive<{ mine: boolean; gap: boolean; attention?: import('./model').Focus; dueBefore?: number }>({ mine: false, gap: false })
  function focus(value?: import('./model').Focus) {
    filters.attention = value
    if (value !== 'risk') filters.dueBefore = undefined
    return load()
  }
  function toggle(key: 'mine' | 'gap') {
    filters[key] = !filters[key]
    return load()
  }
  const items = shallowRef<Summary[]>([])
  const next = ref<string>()
  const selected = shallowRef<Goal>()
  const busy = ref(false)
  const saving = ref(false)
  const error = ref('')
  const editing = ref(false)
  const previousOwner = ref('')
  const draft = ref<Draft>(newDraft())
  const trial = shallowRef<Progress>()
  const current = computed(() => editing.value ? trial.value : selected.value?.progress)
  const configuration = computed(() => {
    const goal = selected.value
    if (!goal) return
    const value = readDraft(goal.definition)
    if (value?.metric?.series || value?.metric?.source) value.outputLabel = goal.outputLabel
    return value
  })
  const source = computed(() => editing.value ? draft.value : configuration.value)
  const editor = reactive(useGoalEditor(source, editing, t))
  const attempt = ref('')
  const definition = computed(() => draft.value.responsible?.id ||
    (selected.value && attempt.value === selected.value.id && !selected.value.definition.commitment) ? editor.definition : undefined)
  const operation = computed(() => editing.value ? draft.value.operation : selected.value?.definition.requirement?.operation)
  const canSave = computed(() => editable.value && definition.value && trial.value?.publishable && trial.value.basisVersion && !trial.value.problem && !busy.value)
  let request = 0
  const editingSchedule = computed(() => attempt.value === selected.value?.id && selected.value?.scheduledAt
    ? new Date(selected.value.scheduledAt).toLocaleString() : '')
  // 仅在改责且用户未调整日期时建议下一完整期，期中分段仍可显式选择。
  watch([() => draft.value.responsible?.type, () => draft.value.responsible?.id], ([, id]) => {
    const prior = selected.value?.definition.commitment
    const end = selected.value?.progress?.periodEnd
    if (!editing.value || attempt.value !== selected.value?.id || !prior || !id || !end || end <= Date.now()) return
    if (prior.responsible.type === draft.value.responsible?.type && prior.responsible.id === id) return
    if (draft.value.effectiveFrom === prior.effectiveFrom && (!draft.value.effectiveUntil || end < draft.value.effectiveUntil))
      draft.value.effectiveFrom = end
  })
  const transfer = computed(() => {
    const prior = selected.value?.definition.commitment?.responsible
    const next = definition.value?.commitment
    if (!prior || !next || attempt.value !== selected.value?.id ||
        prior.type === next.responsible.type && prior.id === next.responsible.id) return
    return t('transferImpact', { before: previousOwner.value || t('originalOwner'), after: editor.ownerName || t('followUp'),
      when: next.effectiveFrom && next.effectiveFrom > Date.now() ? new Date(next.effectiveFrom).toLocaleString() : t('onPublish') })
  })
  const impact = computed(() => attempt.value === selected.value?.id ? selected.value.activeReferences : 0)
  let retry = () => load()

  let detail: AbortController | undefined
  onScopeDispose(() => { request++; detail?.abort() })
  let previewing = false
  watch(definition, () => {
    trial.value = undefined
    if (previewing && editing.value && busy.value && !saving.value) {
      previewing = false
      request++
      detail?.abort()
      busy.value = false
    }
  }, { flush: 'sync' })
  function clearResults() {
    items.value = []
    next.value = undefined
    selected.value = undefined
    trial.value = undefined
  }

  function stale(denied: boolean) {
    const id = selected.value?.id
    request++
    detail?.abort()
    busy.value = saving.value = false
    clearResults()
    if (denied && editing.value) {
      editing.value = false
      draft.value = newDraft()
      attempt.value = ''
    }
    error.value = denied ? 'accessChanged' : 'refreshResults'
    retry = () => load(denied ? undefined : id)
  }
  const drilldown = useGoalResults(current, selected, stale, id => load(id))
  let returnPending = false
  const locked = computed(() => busy.value || editing.value || saving.value || drilldown.state.busy)
  function returned() {
    returnPending = locked.value
    if (!returnPending) void drilldown.recheck()
  }
  watch(locked, value => { if (!value && returnPending) returned() })
  onGoalReturn(returned)

  async function run(action: (valid: () => boolean) => Promise<void>, again: () => Promise<void>, write = false) {
    if (saving.value) return
    detail?.abort()
    detail = new AbortController()
    const ticket = ++request
    const valid = () => ticket === request
    busy.value = true
    saving.value = write
    error.value = ''
    retry = again
    try {
      await action(valid)
    } catch (failure) {
      if (valid()) {
        const denied = accessChanged(failure)
        if (denied || !editing.value) {
          clearResults()
          retry = () => load()
        }
        if (denied) {
          editing.value = false
          draft.value = newDraft()
          attempt.value = ''
        }
        if (!denied && editing.value && write) {
          trial.value = undefined
          retry = preview
          error.value = 'retryPreview'
        } else error.value = denied ? 'accessChanged' : write ? 'saveError' : 'error'
      }
    } finally {
      if (valid()) busy.value = saving.value = false
    }
  }

  async function load(id?: string, append = false) {
    if (!append && !saving.value) {
      clearResults()
    }
    await run(async valid => {
      const page = await goalsApi.list(append ? next.value : undefined, !append && !id, detail?.signal, filters)
      if (!valid()) return
      capabilities.value = page.capabilities ?? []
      items.value = append ? [...items.value, ...page.items] : page.items
      next.value = page.next
      if (append) return
      editing.value = false
      selected.value = undefined
      const result = await initialSelection(page, id, detail?.signal, filters.dueBefore)
      if (valid()) selected.value = result
    }, () => load(id, append))
  }

  async function select(id: string) {
    if (saving.value || editing.value) return
    selected.value = undefined
    await run(async valid => {
      const result = await goalsApi.get(id, detail?.signal, filters.dueBefore)
      if (valid()) selected.value = result
    }, () => select(id))
  }

  async function edit(create: boolean) {
    if (!editable.value || saving.value) return
    const original = create ? undefined : configuration.value
    if (!create && !original) return
    request++
    busy.value = false
    error.value = ''
    previousOwner.value = create ? '' : editor.ownerName || ''
    draft.value = original
      ? { ...original, name: original.name === editor.autoName ? '' : original.name }
      : { ...newDraft(), confirmation: 'automatic' }
    trial.value = undefined
    attempt.value = create ? randomString(32) : selected.value!.id
    editing.value = true
  }

  async function reuse() {
    const goal = selected.value
    const original = configuration.value
    if (goal?.enabled && original?.metric?.source && original.boundary) {
      await edit(true)
      draft.value = { ...original, confirmation: 'automatic', name: '', boundary: { ...original.boundary, lower: undefined, upper: undefined } }
      return
    }
    if (!goal?.enabled || !goal.definition.requirement?.timing) return
    await edit(true)
    draft.value = { ...newDraft(), confirmation: 'automatic', name: goal.definition.name, requirementRef: goal.id,
      assessment: { groupBy: 'root', minimum: goal.definition.assessment?.minimum ?? 100 } }
  }

  function cancel() {
    if (saving.value) return
    request++
    editing.value = busy.value = false
    trial.value = undefined
    error.value = ''
  }

  async function preview() {
    const submitted = definition.value
    if (busy.value || !submitted) return
    trial.value = undefined
    await run(async valid => {
      const owner = (submitted.requirement || submitted.metric) && attempt.value === selected.value?.id ? selected.value : undefined
      previewing = true
      try {
        const result = await goalsApi.preview(submitted, owner, detail?.signal)
        if (valid() && submitted === definition.value) trial.value = result
      } finally {
        if (valid()) previewing = false
      }
    }, preview)
  }

  async function change(disable: boolean) {
    const before = selected.value
    const submitted = definition.value
    if (busy.value || !editable.value || (disable ? !before?.enabled : !canSave.value || !submitted)) return
    const id = disable ? before!.id : attempt.value
    await run(async valid => {
      const result = disable ? await goalsApi.disable(before!)
        : await goalsApi.publish(id, before?.id === id ? before.revision : 0, submitted!, trial.value?.basisVersion)
      if (!valid()) return
      selected.value = result
      editing.value = false
      trial.value = undefined
      message.success(!disable && result.scheduledAt
        ? t('scheduled', { when: new Date(result.scheduledAt).toLocaleString() })
        : t(disable ? 'stopped' : 'saved'))
      const page = await goalsApi.list(undefined, false, undefined, filters)
      if (valid()) {
        capabilities.value = page.capabilities ?? []
        items.value = page.items
        next.value = page.next
      }
    }, () => load(id), true)
  }

  const route = useRoute()
  async function enter() {
    if (saving.value || editing.value) return
    const { goalId, scopeType, scopeId } = route?.query || {}
    if (typeof goalId === 'string' && goalId) {
      selected.value = undefined
      return load(goalId)
    }
    if (editable.value && typeof scopeType === 'string' && scopeType && typeof scopeId === 'string' && scopeId) {
      await edit(true)
      draft.value = { ...newDraft(), confirmation: 'automatic', type: scopeType, id: scopeId }
      await run(async valid => {
        const page = await goalsApi.list(undefined, false, undefined, filters)
        if (valid()) {
          capabilities.value = page.capabilities ?? []
          items.value = page.items
          next.value = page.next
        }
      }, () => load())
      return
    }
    await load()
  }
  onMounted(enter)
  watch(() => [route?.query.goalId, route?.query.scopeType, route?.query.scopeId], () => {
    if (route?.query.goalId || route?.query.scopeType) void enter()
  })
  return { t, capabilities, filters, focus, toggle, stale, editingSchedule, transfer, impact, drilldown, editor, operation, editable, busy, saving, error, editing, trial, draft, selected, configuration, current,
    items, next, definition, canSave, load, select, edit, reuse, cancel, preview, change, retry: () => retry() }
}
