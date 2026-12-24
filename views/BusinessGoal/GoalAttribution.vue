<template>
  <section class="groups">
    <a-button v-if="!data" type="link" :loading="loading" @click="load">{{ t('seeGroups') }}</a-button>
    <a-alert v-if="failure" type="warning" show-icon :message="t(failure)" />
    <template v-if="data">
      <a-alert v-if="data.populationProof && !data.populationProof.complete" type="warning" show-icon :message="t('unprovenRoster')" />
      <small v-else-if="data.populationProof">{{ t('rosterProved') }}</small>
      <strong>{{ t('groupCount', { n: data.groups.length }) }}</strong>
      <a-alert v-if="data.unresolved" type="warning" show-icon :message="t('unresolvedGroup', { n: data.unresolved })" />
      <div class="row" v-for="{ assessed, output, verdict } in rows" :key="key(assessed)">
        <span>{{ names.get(key(assessed)) || assessed.id }}</span>
        <a-tag :color="verdict === 'achieved' ? 'success' : verdict === 'missed' ? 'error' : 'default'">
          {{ t(verdict === 'achieved' ? 'satisfied' : verdict === 'missed' ? 'violated' : verdict) }}
        </a-tag>
        <strong>{{ rateText(output, locale, t) }}</strong>
        <span>{{ t('counts', { s: output.satisfied, n: output.total, v: output.violated, p: output.pending, u: output.unknown, x: output.excluded }) }}</span>
      </div>
      <a-pagination v-if="data.groups.length > size" v-model:current="page" size="small" :total="data.groups.length"
                    :show-size-changer="false" :page-size="size" />
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { goalsApi } from '../../api/business-goals'
import { accessChanged } from './goalAccess'
import { messages } from './messages'
import type { Attribution, ObjectId } from './model'
import { rateText } from './reviews'

const props = defineProps<{ value?: Attribution; goal?: string; version?: string; historical?: boolean }>()
const emit = defineEmits<{ stale: [denied: boolean] }>()
const { t, locale } = useI18n({ useScope: 'local', messages })
const size = 20
const page = ref(1)
const names = shallowRef(new Map<string, string>())
const key = (item: ObjectId) => item.type + ':' + item.id
const data = shallowRef<Attribution>()
const loading = ref(false)
const failure = ref('')
let active: AbortController | undefined
watch(() => [props.value, props.goal, props.version], () => {
  active?.abort()
  data.value = props.value
  failure.value = ''
  page.value = 1
  loading.value = false
}, { immediate: true, flush: 'sync' })
onScopeDispose(() => active?.abort())

async function load() {
  if (!props.goal || !props.version || loading.value) return
  const { signal } = active = new AbortController()
  loading.value = true
  failure.value = ''
  try {
    const result = await goalsApi.attribution(props.goal, props.version, signal)
    if (!signal.aborted) data.value = result
  } catch (error) {
    if (!signal.aborted) emit('stale', accessChanged(error))
  } finally {
    if (!signal.aborted) loading.value = false
  }
}

const rows = computed(() => data.value?.groups.slice((page.value - 1) * size, page.value * size))
watch(rows, async (items, _, onCleanup) => {
  names.value = new Map()
  failure.value = ''
  if (!items?.length || props.historical) return
  let current = true
  onCleanup(() => { current = false })
  try {
    const labels = await goalsApi.names(items.map(({ assessed }) => ({ subject: assessed })))
    if (current) names.value = labels
  } catch (error) {
    if (!current) return
    if (accessChanged(error)) emit('stale', true)
    else failure.value = 'namesError'
  }
}, { immediate: true })
</script>

<style scoped>
.groups { display: grid; justify-items: start; gap: 12px; margin-top: 16px; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; overflow-wrap: anywhere; }
</style>
