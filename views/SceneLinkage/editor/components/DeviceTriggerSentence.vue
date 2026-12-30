<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ObjectReferenceList, ProcessPhrase } from '@jetlinks-web-core/components'
import { onClickOutside, useEventListener } from '@vueuse/core'
import { getDeviceDetail } from '../../../../api/scene-linkage'
import { fixedTriggerDevice, type SceneMultiTriggerForm } from '../../utils'
import { deviceKinds, resetDeviceFields, type DeviceKind } from '../deviceTrigger'
import { parseProductMetadata, type ProductMetadata } from '../useProductMetadata'
import { toThingModelOptions, type ThingModelOption } from '../thingModel'
import { eventOutputs, triggerFieldOptions } from '../operations/service'
import DeviceStateTriggerRow from './DeviceStateTriggerRow.vue'

type Trigger = Omit<SceneMultiTriggerForm, 'clientId'>
type Part = 'device' | 'kind' | 'field' | 'output' | 'state'
const props = defineProps<{ trigger: Trigger; disabled?: boolean }>()
const emit = defineEmits<{ apply: [change: Partial<Trigger>, metadata: ProductMetadata]; cancel: [] }>()
const { t } = useI18n()
const label = (key: string) => t('IotSceneLinkage.source.' + key)
const anchor = ref<HTMLElement>(), panel = ref<HTMLElement>()
const part = ref<Part>()
const draft = ref<Partial<Trigger>>({})
const current = computed(() => ({ ...props.trigger, ...draft.value }))
const meta = shallowRef(parseProductMetadata())
const properties = computed(() => triggerFieldOptions(meta.value.properties))
const events = computed(() => toThingModelOptions(meta.value.events, 'event'))
const outputs = computed(() => triggerFieldOptions(eventOutputs(meta.value.events.find(e => e.id === current.value.eventId))))
const kinds = computed(() => deviceKinds(properties.value.length, events.value.length))
const fields = computed(() => part.value === 'output' ? outputs.value : current.value.triggerKind === 'property' ? properties.value : events.value)
const query = ref('')
const visible = computed(() => fields.value.filter(field => field.label.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())))
const device = computed(() => fixedTriggerDevice(current.value) && (current.value.scopeOptions.names?.[0] || fixedTriggerDevice(current.value)))
const verb = computed(() => {
  const item = current.value
  if (item.triggerKind !== 'state') return label(item.triggerKind)
  const state = label(item.deviceState === 'any' ? 'state' : item.deviceState)
  return item.deviceStateTriggerMode === 'sustained'
    ? t('IotSceneLinkage.source.sustained', { state, seconds: item.deviceStateSustainedTime }) : state
})
const field = computed(() => current.value.triggerKind === 'property' ? current.value.propertyName || current.value.propertyId
  : current.value.triggerKind === 'event' ? current.value.eventName || current.value.eventId : undefined)
const busy = ref(false), failed = ref(false)
let generation = 0

function close() {
  generation++
  part.value = undefined
  draft.value = {}
  busy.value = failed.value = false
  query.value = ''
}
function cancel() {
  close()
  if (!fixedTriggerDevice(props.trigger)) emit('cancel')
}
function apply(change: Partial<Trigger> = {}) {
  const patch = { ...draft.value, ...change }
  close()
  emit('apply', patch, meta.value)
}
function open(next: Part) {
  close()
  part.value = next
  if (next !== 'device') void load()
}
async function load(item?: { id: string; name?: string }) {
  const id = item?.id || fixedTriggerDevice(current.value)
  if (!id) { part.value = 'device'; return }
  const request = ++generation
  busy.value = true
  failed.value = false
  try {
    const response: any = await getDeviceDetail(id)
    if (request !== generation) return
    const detail = response?.result ?? response
    if (response?.success === false || detail?.id !== id || !detail.productId) throw new Error('Unavailable device')
    meta.value = parseProductMetadata(detail.metadata)
    if (item) {
      draft.value = { productId: detail.productId, productName: detail.productName, deviceIds: [id],
        scopeOptions: { names: [detail.name || item.name || id] }, groupIds: [], allDevices: false, dynamicScope: false }
      part.value = 'kind'
    }
  } catch { if (request === generation) failed.value = true }
  finally { if (request === generation) busy.value = false }
}
function chooseKind(kind: DeviceKind) {
  draft.value = { ...draft.value, ...resetDeviceFields(kind) }
  if (kind === 'online' || kind === 'offline') apply()
  else part.value = kind === 'state' ? 'state' : 'field'
}
function chooseField(option: ThingModelOption) {
  query.value = ''
  const { value, label } = option
  if (part.value === 'output') return apply({ eventOutputId: value, eventOutputName: label, triggerReading: undefined })
  if (current.value.triggerKind === 'property')
    return apply({ ...resetDeviceFields('property'), propertyId: value, propertyName: label, termType: 'notnull' })
  draft.value = { ...draft.value, ...resetDeviceFields('event'), eventId: value, eventName: label }
  if (outputs.value.length) part.value = 'output'
  else apply()
}
onClickOutside(panel, () => { if (part.value) cancel() }, { ignore: [anchor, '.ant-select-dropdown'] })
useEventListener('keydown', event => {
  if (part.value && event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) cancel()
})
onMounted(() => { if (!fixedTriggerDevice(props.trigger)) open('device') })
onBeforeUnmount(() => generation++)
</script>

<template>
  <a-popover :open="!!part" placement="bottomLeft" trigger="click" :destroy-tooltip-on-hide="true">
    <template #content>
      <div v-if="part" ref="panel" class="source-menu" @keydown.esc.prevent.stop="cancel">
        <a-spin v-if="busy" size="small" />
        <template v-else-if="part === 'device'">
          <ObjectReferenceList type="device" :label="t('IotSceneLinkage.title.selectDevices')" :selected="fixedTriggerDevice(trigger)" @select="load" />
          <small v-if="failed" role="alert">{{ t('IotSceneLinkage.message.metadataLoadFailed') }}</small>
        </template>
        <a-button v-else-if="failed" type="link" @click="load()">{{ t('components.ProcessEditor.retry') }}</a-button>
        <template v-else-if="part === 'kind'">
          <button v-for="option in kinds" :key="option.value" type="button" @click="chooseKind(option.value)">
            <AIcon :type="option.icon" />{{ t('IotSceneLinkage.trigger.' + option.value) }}
          </button>
        </template>
        <template v-else-if="part === 'state'">
          <DeviceStateTriggerRow :state="current.deviceState" :mode="current.deviceStateTriggerMode"
            :sustained-time="current.deviceStateSustainedTime" :removable="false" @update:state="draft.deviceState = $event"
            @update:mode="draft.deviceStateTriggerMode = $event" @update:sustained-time="draft.deviceStateSustainedTime = $event" />
          <a-button type="link" @click="apply()">{{ t('IotSceneLinkage.action.confirm') }}</a-button>
        </template>
        <template v-else>
          <a-input v-if="fields.length > 6" v-model:value="query" allow-clear :placeholder="t('IotSceneLinkage.compare.search')" />
          <button v-if="part === 'output'" type="button" @click="apply({ eventOutputId: undefined, eventOutputName: undefined, triggerReading: undefined })">{{ label('wholeEvent') }}</button>
          <button v-for="option in visible" :key="option.value" type="button" @click="chooseField(option)">
            {{ option.label }}<small v-if="option.unit">{{ option.unit }}</small>
          </button>
          <small v-if="!visible.length && part !== 'output'">{{ t('IotSceneLinkage.compare.noMatch') }}</small>
        </template>
      </div>
    </template>
    <span ref="anchor" class="source-sentence">
      <I18nT keypath="IotSceneLinkage.source.sentence" scope="global">
        <template #device>
          <ProcessPhrase :text="device || t('IotSceneLinkage.title.selectDevices')" :disabled="disabled" :expanded="part === 'device'" @edit="open('device')" />
        </template>
        <template #verb>
          <ProcessPhrase v-if="device" :text="verb" :disabled="disabled" :expanded="part === 'kind'" @edit="open('kind')" />
        </template>
        <template #field>
          <ProcessPhrase v-if="device && ['property', 'event'].includes(current.triggerKind)" :text="field || label('data')" :disabled="disabled" :expanded="part === 'field'" @edit="open('field')" />
          <ProcessPhrase v-if="current.triggerKind === 'event' && current.eventOutputId" :text="current.eventOutputName || current.eventOutputId" :disabled="disabled" @edit="open('output')" />
        </template>
      </I18nT>
    </span>
  </a-popover>
</template>

<style scoped>
.source-sentence { display: inline-flex; align-items: baseline; gap: 3px; flex-wrap: wrap; min-width: 0; }
.source-menu { width: min(304px, 72vw); max-height: min(360px, 50vh); overflow: auto; }
.source-menu > button:not(.ant-btn) {
  display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 8px; overflow-wrap: anywhere;
  border: 0; border-radius: var(--ant-border-radius, 6px); background: transparent; cursor: pointer; font: inherit; color: inherit;
}
.source-menu > button:hover, .source-menu > button:focus-visible { background: var(--jet-theme-primary-soft, var(--ant-color-primary-bg)); }
.source-menu small { margin-inline-start: auto; color: var(--jet-theme-text-secondary, var(--ant-color-text-secondary)); }
</style>
