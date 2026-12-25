<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { queryMetricConfigurations, loadMetricSubjectTypes } from '../../../../components/Metric/configuration/query'
import { metricSelection } from '../operations/service'
import { metricScopeText } from '../quickTriggerSummary'
import type { SceneLinkageForm } from '../../utils'

type Selection = NonNullable<SceneLinkageForm['metric']>
const props = defineProps<{ value?: Selection }>()
const emit = defineEmits<{ cancel: []; confirm: [selection: Selection] }>()
const { t } = useI18n()
const types = shallowRef<{ label: string; value: string }[]>([])
const type = ref<string>()
const keyword = ref('')
const results = shallowRef<Selection[]>([])
const selected = ref(props.value)
const busy = ref(false)
const failed = ref(false)
const cursor = ref<string>()
let active: AbortController | undefined
let disposed = false

onMounted(async () => {
  try {
    types.value = (await loadMetricSubjectTypes()).map(item => ({ label: item.name, value: item.id }))
    type.value = types.value[0]?.value
    if (!disposed && type.value) await search()
  } catch { failed.value = true }
})
onUnmounted(() => { disposed = true; active?.abort() })

async function search(more = false) {
  if (!type.value) return
  active?.abort()
  const request = new AbortController()
  active = request
  busy.value = true
  failed.value = false
  if (!more) {
    results.value = []
    cursor.value = undefined
  }
  try {
    const page = await queryMetricConfigurations({ types: [type.value], keyword: keyword.value.trim(),
      state: 'enabled', cursor: cursor.value, limit: 32 }, request.signal)
    if (request.signal.aborted) return
    const items = page.data.flatMap(item => item.templateUnavailable ? [] :
      item.outputs.map(output => metricSelection(item.configuration, output)).filter((v): v is Selection => !!v))
    results.value = [...results.value, ...items]
    cursor.value = page.nextCursor
  } catch { if (!request.signal.aborted) failed.value = true }
  finally { if (!request.signal.aborted) busy.value = false }
}
</script>

<template>
  <a-modal open :title="t('IotSceneLinkage.trigger.metric')" :mask-closable="false"
           :ok-button-props="{ disabled: !selected || busy }" @cancel="emit('cancel')" @ok="selected && emit('confirm', selected)">
    <a-space direction="vertical" style="width:100%">
      <a-typography-text type="secondary">{{ t('IotSceneLinkage.triggerDesc.metric') }}</a-typography-text>
      <a-select v-model:value="type" :options="types" style="width:100%" :placeholder="t('IotSceneLinkage.metric.type')" @change="selected = undefined; search()" />
      <a-input-search v-model:value="keyword" :maxlength="256" :placeholder="t('IotSceneLinkage.metric.search')" @search="search()" />
      <a-alert v-if="failed" type="warning" show-icon :message="t('IotSceneLinkage.metric.unavailable')" />
      <a-spin :spinning="busy">
        <div class="metric-results">
          <a-empty v-if="!busy && !results.length" :description="t('IotSceneLinkage.metric.empty')" />
          <a-radio v-for="item in results" :key="JSON.stringify([item.configId, item.outputId])"
                   :checked="selected?.configId === item.configId && selected?.outputId === item.outputId" @change="selected = item">
            {{ item.name }} · {{ item.label }} {{ item.unit }}
            <a-typography-text type="secondary">{{ metricScopeText(item, t) }}</a-typography-text>
          </a-radio>
          <a-button v-if="cursor" type="link" :disabled="busy" @click="search(true)">{{ t('IotSceneLinkage.metric.more') }}</a-button>
        </div>
      </a-spin>
      <a-typography-text v-if="selected" strong>
        {{ selected.name }} · {{ selected.label }} {{ selected.unit }} · {{ metricScopeText(selected, t) }}
      </a-typography-text>
    </a-space>
  </a-modal>
</template>

<style scoped>
.metric-results { display: grid; gap: 12px; max-height: 280px; overflow: auto; padding: 8px 0; overflow-wrap: anywhere; }
.metric-results .ant-typography { display: block; }
</style>
