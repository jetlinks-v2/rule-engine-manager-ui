<template>
  <a-button v-if="goal" :disabled="disabled" @click="show(false)">{{ t('closure') }}</a-button>
  <a-button v-if="editable && (!goal || goal.enabled)" :disabled="disabled" @click="show(true)">{{ t('disable') }}</a-button>
  <a-modal :open="visible" :title="t(stopping ? 'stopPreview' : 'closure')" :closable="!saving"
           :mask-closable="!saving" :keyboard="!saving" @cancel="close">
    <a-spin :spinning="busy">
      <a-alert v-if="error" show-icon type="warning" :message="t('refreshResults')" />
      <a-space v-if="result" direction="vertical" style="width:100%">
        <strong>{{ goal?.definition.name ?? name }}</strong>
        <a-tag v-if="result.stage">{{ t('life_' + result.stage) }}</a-tag>
        <div v-if="!stopping && result.stage === 'active'">{{ t('closureOngoing') }}</div>
        <div>{{ t('closureAsOf', { at: local(result.asOf), end: local(result.through) }) }}</div>
        <a-alert show-icon :type="result.complete && result.state === 'settled' ? 'success' : 'info'"
                 :message="t(closureLabel(result))" />
        <div v-if="result.periods && result.complete">{{ t('closureCounts', result.periods) }}</div>
        <p v-if="result.openDeviations">
          {{ t('openDeviation') }}
          <a-button v-if="goal?.progress?.resultVersion && !stopping" type="link" @click="details()">{{ t('reviews') }}</a-button>
        </p>
        <p v-if="result.tails != null">{{ t('pendingTail', { at: local(result.tails) }) }}</p>
        <a-alert v-if="!result.complete" type="warning" show-icon :message="t('closureLimited')" />
        <div v-for="item in result.restrictions" :key="item">{{ t('closure_' + item) }}</div>
        <template v-if="stopping && result.impact">
          <a-alert v-if="result.impact.referenced" type="error" show-icon :message="t('stopBlocked')" />
          <div v-if="result.impact.cancelReservation">{{ t('stopReservation') }}</div>
          <a-alert v-if="!result.impact.referenced" type="warning" show-icon :message="t('stopEffect')" />
        </template>
        <template v-if="!stopping && goal">
          <a-button v-if="fullEnabled && !result.full && result.restrictions.includes('more')" :disabled="busy"
                    @click="load(undefined, true)">{{ t('fullClosure') }}</a-button>
          <a-button v-if="result.full" :disabled="busy" @click="load()">{{ t('closure') }}</a-button>
          <strong v-if="result.full && result.complete && result.items.length">{{ t('earliestOpen') }}</strong>
          <div v-for="row in result.items" :key="row.start + '/' + row.end">
            <strong>{{ local(row.start) }} – {{ local(row.end) }}</strong>
            <div v-for="part in row.parts" :key="[part.revision,part.sourceRevision,part.from].join('/')">
              <a-tag v-for="reason in part.reasons" :key="reason">{{ t('focus_' + reason) }}</a-tag>
              <a-tag v-if="part.settled">{{ t('settled') }}</a-tag>
              <a-button type="link" size="small" :disabled="busy" @click="details(row, part)">{{ t('openOriginal') }}</a-button>
            </div>
          </div>
          <a-button v-if="result.next" :disabled="busy" @click="load(result.next)">{{ t('continueFocus') }}</a-button>
        </template>
      </a-space>
    </a-spin>
    <template #footer>
      <a-button :disabled="saving" @click="close">{{ t('cancel') }}</a-button>
      <a-button v-if="error" :loading="busy" @click="load()">{{ t('retry') }}</a-button>
      <a-button v-if="stopping" type="primary" danger :loading="saving" :disabled="busy || !proof" @click="stop">{{ t('confirm') }}</a-button>
    </template>
  </a-modal>
  <GoalReviews v-if="goal && drill" :key="drill.sequence" :goal="goal" :original="drill.original" :deviations="!drill.original"
               :busy="false" :editable="editable" :follow-enabled="followEnabled" @follow="follow" @denied="deny" @refresh="refresh" />
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { goalsApi } from '../../api/business-goals'
import { messages } from './messages'
import { accessChanged } from './goalAccess'
import { closureLabel, disableProof, type Closure, type OriginalPeriod, type PeriodPage, type PeriodPart } from './reviews'
import type { Goal } from './model'
import type { ActionReview, ReviewReturn } from './reviews'
import GoalReviews from './GoalReviews.vue'

const props = defineProps<{ id: string; revision: number; goal?: Goal; name?: string; editable: boolean; disabled: boolean; fullEnabled?: boolean; followEnabled?: boolean }>()
const emit = defineEmits<{ refresh: [location?: ReviewReturn]; denied: []; follow: [action: ActionReview] }>()
const { t, locale } = useI18n({ useScope: 'local', messages })
const local = (at: number) => new Date(at).toLocaleString(locale.value)
const visible = ref(false)
const busy = ref(false)
const saving = ref(false)
const stopping = ref(false)
const error = ref(false)
const result = shallowRef<Closure>()
const proof = computed(() => stopping.value && props.editable && disableProof(result.value, props.revision))
const drill = shallowRef<{ sequence: number; original?: OriginalPeriod }>()
let sequence = 0
let active: AbortController | undefined

function close() {
  active?.abort()
  result.value = drill.value = undefined
  visible.value = busy.value = error.value = false
}
function deny() { close(); emit('denied') }
function follow(input: ActionReview) { close(); emit('follow', input) }
function refresh(location?: ReviewReturn) { close(); emit('refresh', location) }
watch(() => [props.id, props.revision, props.editable, props.goal, props.fullEnabled], close)
onScopeDispose(close)
function show(disable: boolean) {
  close()
  stopping.value = disable
  visible.value = true
  return load()
}
async function load(cursor?: string, full = false) {
  if (full && (stopping.value || cursor || !props.fullEnabled)) return
  active?.abort()
  const { signal } = active = new AbortController()
  busy.value = true
  error.value = false
  result.value = undefined
  try {
    const page = await goalsApi.closure(props.id, stopping.value ? 'disable' : 'summary', cursor, signal, full)
    if (signal.aborted) return
    if (page.revision !== props.revision || (stopping.value && !page.impact)) { refresh(); return }
    if (full !== !!page.full || (full && (page.impact || page.next))) { error.value = true; return }
    result.value = page
  } catch (failure) {
    if (!signal.aborted) {
      if (accessChanged(failure)) deny()
      else error.value = true
    }
  } finally { if (!signal.aborted) busy.value = false }
}
async function stop() {
  const token = proof.value
  if (!token || busy.value || saving.value || !visible.value) return
  const signal = active?.signal
  saving.value = true
  try {
    await goalsApi.disable({ id: props.id, revision: props.revision }, token)
    if (!signal?.aborted) refresh()
  } catch (failure) {
    if (signal?.aborted) return
    result.value = undefined
    if (accessChanged(failure)) deny()
    else error.value = true
  } finally { saving.value = false }
}
function details(row?: PeriodPage['items'][number], part?: PeriodPart) {
  close()
  drill.value = { sequence: ++sequence, original: row && part ? {
    start: row.start, end: row.end, revision: part.revision, sourceRevision: part.sourceRevision,
    from: part.from, until: part.until, reviewId: part.reviewId ?? undefined,
  } : undefined }
}
</script>
