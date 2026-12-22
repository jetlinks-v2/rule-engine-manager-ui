<template>
  <a-button :disabled="disabled" @click="show(false)">{{ t('takeOver') }}</a-button>
  <a-button v-if="recovery" :disabled="disabled" @click="show(true)">{{ t('reservation') }}</a-button>
  <a-modal :open="open" :title="t(managing ? 'reservation' : 'takeOver')" :ok-text="t(managing ? 'confirmReservation' : 'confirmTakeOver')" :cancel-text="t('cancel')"
           :confirm-loading="saving" :ok-button-props="{ disabled: !ready || !reason.trim() || busy }"
           :closable="!saving" :mask-closable="!saving" @cancel="close" @ok="accept">
    <a-space direction="vertical" style="width: 100%">
      <a-alert type="info" show-icon :message="t(managing ? 'manageHint' : 'takeOverHint')" />
      <a-select :value="id" show-search option-filter-prop="label" :placeholder="t('goalPicker')"
                :loading="busy" :disabled="saving" :options="choices" style="width: 100%" @change="select" />
      <a-button v-if="direct" type="link" :disabled="busy || saving" @click="browse">{{ t('otherReservations') }}</a-button>
      <a-button v-if="next" type="link" :disabled="busy || saving" @click="more">{{ t('continueFocus') }}</a-button>
      <a-alert v-if="error" type="warning" :message="t('refreshResults')">
        <template #action><a-button type="link" @click="more">{{ t('retry') }}</a-button></template>
      </a-alert>
      <template v-if="booking">
        <div>{{ t('liveRevision', { n: booking.activeRevision }) }} · {{ t('plannedSwitch', { when: local(booking.plannedAt) }) }}</div>
        <div v-if="booking.ownReason && booking.acceptedAt">
          {{ t('ownAcceptance', { when: local(booking.acceptedAt), reason: booking.ownReason }) }}
        </div>
        <a-alert v-if="booking.blocked || booking.due" type="warning" show-icon
                 :message="t(booking.lapsed ? 'reservationExpired' : booking.blocked ? 'blockedReservation' : 'life_switching')" />
        <template v-for="(terms, position) in [booking.current, booking.abandoned]" :key="position">
          <div v-if="terms" class="terms">
            <strong>{{ t(position ? 'reservedTerms' : 'activeTerms') }} · {{ terms.name }}</strong>
            <div v-if="terms.subject">{{ t('subject') }} · {{ terms.subject.type }} / {{ terms.subject.id }}</div>
            <div v-if="terms.commitment">
              {{ t('owner') }} · {{ terms.commitment.responsible.type }} / {{ terms.commitment.responsible.id }}
              <span v-if="terms.commitment.effectiveFrom"> · {{ t('effective') }} {{ local(terms.commitment.effectiveFrom) }}</span>
              <span v-if="terms.commitment.effectiveUntil"> {{ t('until') }} {{ local(terms.commitment.effectiveUntil) }}</span>
            </div>
            <div v-if="terms.assessment?.minimum != null">{{ t('targetMinimum', { n: terms.assessment.minimum }) }}</div>
            <details><summary>{{ t('fullTerms') }}</summary><pre>{{ JSON.stringify(terms, null, 2) }}</pre></details>
          </div>
        </template>
        <GoalClosure v-if="closure && id" :id="id" :revision="booking.revision"
                     :name="choices.find(item => item.value === id)?.label" :editable="true" :disabled="busy || saving"
                     @refresh="close(); emit('refresh')" @denied="close(); emit('denied')" />
        <a-space wrap>
          <a-button v-for="item in booking.allowedActions" :key="item" :type="action === item ? 'primary' : 'default'"
                    :disabled="busy || saving" @click="preview(item)">
            {{ t(item === 'cancel' ? 'cancelReservation' : 'replaceReservation') }}
          </a-button>
        </a-space>
        <a-alert v-if="action && booking.abandoned" type="warning"
                 :message="t('discardChange', { name: booking.abandoned.name })" />
        <div v-if="booking.at">{{ t('scheduled', { when: local(booking.at) }) }}</div>
        <a-alert v-if="booking.holdFrom || (booking.due && booking.at)" type="warning"
                 :message="t('holdHint', { when: local(booking.holdFrom ?? booking.plannedAt) })" />
      </template>
      <template v-if="plan || ready">
        <div v-if="plan">{{ plan.name }} · {{ t('scheduled', { when: new Date(plan.at).toLocaleString() }) }}</div>
        <a-textarea v-model:value="reason" :placeholder="t(managing ? 'resolutionReason' : 'handoverReason')" :maxlength="256"
                    :disabled="saving" :rows="3" show-count />
      </template>
    </a-space>
  </a-modal>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { goalsApi, type Acceptance, type Reservation, type ReservationAction } from '../../api/business-goals'
import GoalClosure from './GoalClosure.vue'
import { messages } from './messages'
import { accessChanged } from './goalAccess'

const props = defineProps<{ disabled: boolean; recovery?: boolean; closure?: boolean; selected?: { id: string; revision: number; scheduledAt?: number; definition: { name: string } } }>()
const emit = defineEmits<{ (event: 'refresh' | 'denied'): void }>()
const { t } = useI18n({ useScope: 'local', messages })
const open = ref(false)
const busy = ref(false)
const error = ref(false)
const saving = ref(false)
const choices = shallowRef<{ label: string; value: string; revision?: number }[]>([])
const managing = ref(false)
const direct = ref(false)
const action = ref<ReservationAction>()
const booking = shallowRef<Reservation>()
const local = (at?: number) => at == null ? '' : new Date(at).toLocaleString()
const id = ref<string>()
const next = ref<string>()
const plan = shallowRef<Acceptance>()
const reason = ref('')
const ready = computed(() => managing.value ? !!(action.value && booking.value?.basisVersion &&
  booking.value.allowedActions.includes(action.value) && (action.value === 'cancel' || booking.value.at)) : !!plan.value)
watch(() => [props.selected?.id, props.selected?.revision, props.recovery], () => { if (open.value) close() })
let active: AbortController | undefined

function clearSelection() {
  direct.value = false
  booking.value = action.value = undefined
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
function show(pending: boolean) {
  managing.value = pending
  open.value = true
  const selected = props.selected
  if (pending && selected?.scheduledAt) {
    direct.value = true
    choices.value = [{ label: selected.definition.name, value: selected.id, revision: selected.revision }]
    select(selected.id)
    return
  }
  return more()
}
function browse() {
  clearSelection()
  return more()
}
function more() {
  return run(async signal => {
    const result = await goalsApi.candidates(next.value, signal, managing.value)
    if (signal.aborted) return
    const all = new Map(choices.value.map(item => [item.value, item]))
    for (const item of result.items) all.set(item.id, { label: item.name, value: item.id, revision: item.revision })
    choices.value = [...all.values()]
    next.value = result.next
  })
}
function select(value: string) {
  id.value = value
  if (managing.value) return preview()
  plan.value = undefined
  reason.value = ''
  return run(async signal => {
    const result = await goalsApi.previewHandover(value, signal)
    if (!signal.aborted) plan.value = result
  })
}
function preview(selected?: ReservationAction) {
  const goal = id.value
  const revision = choices.value.find(choice => choice.value === goal)?.revision
  booking.value = undefined
  action.value = selected
  reason.value = ''
  if (!goal || !revision) return
  return run(async signal => {
    const result = await goalsApi.reservation(goal, revision, selected, signal)
    if (!signal.aborted) booking.value = result
  })
}
function accept() {
  const goal = id.value
  const current = booking.value
  const operation = action.value
  if (managing.value && goal && current && operation && ready.value && reason.value.trim() && !busy.value && !saving.value) {
    return run(async signal => {
      saving.value = true
      try {
        const result = await goalsApi.resolve(goal, current, operation, reason.value.trim())
        if (!signal.aborted) message.success(result.plannedAt ? t('scheduled', { when: local(result.plannedAt) }) : t('reservationCancelled'))
      } finally { saving.value = false }
      if (!signal.aborted) { close(); emit('refresh') }
    })
  }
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

<style scoped>
.terms { overflow-wrap: anywhere; }
.terms pre { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 12rem; overflow: auto; }
</style>
