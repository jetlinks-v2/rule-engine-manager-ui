<template>
  <a-button :disabled="disabled" @click="show">{{ t('takeOver') }}</a-button>
  <a-modal :open="open" :title="t('takeOver')" :ok-text="t('confirmTakeOver')" :cancel-text="t('cancel')"
           :confirm-loading="saving" :ok-button-props="{ disabled: !plan || !reason.trim() || busy }"
           :closable="!saving" :mask-closable="!saving" @cancel="close" @ok="accept">
    <a-space direction="vertical" style="width: 100%">
      <a-alert type="info" show-icon :message="t('takeOverHint')" />
      <a-select :value="id" show-search option-filter-prop="label" :placeholder="t('goalPicker')"
                :loading="busy" :disabled="saving" :options="choices" style="width: 100%" @change="select" />
      <a-button v-if="next" type="link" :disabled="busy || saving" @click="more">{{ t('continueFocus') }}</a-button>
      <a-alert v-if="error" type="warning" :message="t('refreshResults')">
        <template #action><a-button type="link" @click="more">{{ t('retry') }}</a-button></template>
      </a-alert>
      <template v-if="plan">
        <div>{{ plan.name }} · {{ t('scheduled', { when: new Date(plan.at).toLocaleString() }) }}</div>
        <a-textarea v-model:value="reason" :placeholder="t('handoverReason')" :maxlength="256"
                    :disabled="saving" :rows="3" show-count />
      </template>
    </a-space>
  </a-modal>
</template>

<script setup lang="ts">
import { onScopeDispose, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { goalsApi, type Acceptance } from '../../api/business-goals'
import { messages } from './messages'
import { accessChanged } from './goalAccess'

defineProps<{ disabled: boolean }>()
const emit = defineEmits<{ (event: 'refresh' | 'denied'): void }>()
const { t } = useI18n({ useScope: 'local', messages })
const open = ref(false)
const busy = ref(false)
const error = ref(false)
const saving = ref(false)
const choices = shallowRef<{ label: string; value: string }[]>([])
const id = ref<string>()
const next = ref<string>()
const plan = shallowRef<Acceptance>()
const reason = ref('')
let active: AbortController | undefined

function clearSelection() {
  choices.value = []
  next.value = id.value = plan.value = undefined
  reason.value = ''
}
function close() {
  if (saving.value) return
  active?.abort()
  clearSelection()
  open.value = error.value = busy.value = false
}
onScopeDispose(() => { active?.abort() })

async function run(action: (signal: AbortSignal) => Promise<void>) {
  active?.abort()
  const { signal } = active = new AbortController()
  busy.value = true
  error.value = false
  try { await action(signal) }
  catch (failure) {
    if (signal.aborted) return
    if (accessChanged(failure)) { close(); emit('denied') }
    else {
      clearSelection()
      error.value = true
    }
  } finally { if (!signal.aborted) busy.value = false }
}
function show() {
  open.value = true
  return more()
}
function more() {
  return run(async signal => {
    const result = await goalsApi.candidates(next.value, signal)
    if (signal.aborted) return
    choices.value = [...choices.value, ...result.items.map(item => ({ label: item.name, value: item.id }))]
    next.value = result.next
  })
}
function select(value: string) {
  id.value = value
  plan.value = undefined
  reason.value = ''
  return run(async signal => {
    const result = await goalsApi.previewHandover(value, signal)
    if (!signal.aborted) plan.value = result
  })
}
function accept() {
  const goal = id.value
  const offer = plan.value
  if (!goal || !offer || !reason.value.trim() || busy.value || saving.value) return
  return run(async signal => {
    saving.value = true
    try { await goalsApi.handover(goal, offer, reason.value.trim()) }
    finally { saving.value = false }
    if (signal.aborted) return
    close()
    message.success(t('scheduled', { when: new Date(offer.at).toLocaleString() }))
    emit('refresh')
  })
}
</script>
