<template>
  <div class="scene-condition-row-wrapper" :class="{ 'is-inline': $slots.default }">
    <slot v-if="$slots.default" :edit="openEditor" :parts="conditionParts" />
    <article v-else :class="['scene-condition-row', { 'scene-condition-row--invalid': invalid }]">
      <header><span :class="['scene-condition-row__icon', `scene-condition-row__icon--${condition.type}`]"><AIcon :type="condition.type === 'timeRange' ? 'ClockCircleOutlined' : condition.type === 'alarmState' ? 'AlertOutlined' : 'BarChartOutlined'" /></span><span class="scene-condition-row__identity"><strong>{{ conditionTitle }}</strong><small>{{ $t('IotSceneLinkage.editor.conditionNumber', { index: index + 1 }) }}</small></span><span class="scene-condition-row__actions"><a-tooltip :title="$t('IotSceneLinkage.action.edit')"><a-button type="text" @click="openEditor"><AIcon type="EditOutlined" /></a-button></a-tooltip><a-button type="text" danger @click="$emit('remove')"><AIcon type="DeleteOutlined" /></a-button></span></header>
      <div class="scene-condition-row__description"><SceneSummaryParts :parts="conditionParts" /></div>
    </article>
    <p v-if="invalid && !$slots.default" class="scene-condition-row__error">{{ errorMessage }}</p>

    <DeviceScopeModal
      v-if="condition.type === 'deviceProperty'"
      :open="deviceEditorVisible"
      :title="$t('IotSceneLinkage.condition.deviceProperty')"
      :width="1180"
      :product-id="condition.productId"
      :model-value="{ selector: condition.selector, selectorValues: condition.selectorValues, options: condition.options, productId: condition.productId, productName: condition.options?.productName }"
      :validate="validateDeviceCondition"
      @cancel="cancelDeviceEditor"
      @select-device="selectDevice"
      @save="saveScope"
    >
      <template #configuration="{ hasSelection }">
        <div class="scene-condition-row__config">
          <a-form layout="vertical">
            <a-form-item v-if="hasSelection" :label="$t('IotSceneLinkage.condition.currentProperty')">
              <a-space direction="vertical" class="scene-condition-row__config-fields">
                <ThingModelSelect :model-value="condition.propertyId || undefined" :options="propertyOptions" :placeholder="$t('IotSceneLinkage.placeholder.property')" @change="updateProperty" />
                <a-select :value="condition.termType" :options="termOptions" @change="updateTermType" />
                <ThingModelValueInput :model-value="condition.value" :value-type="selectedProperty?.valueType" :unit="selectedProperty?.unit" @update:model-value="updateValue" />
              </a-space>
            </a-form-item>
          </a-form>
        </div>
      </template>
      <template #preview><span v-if="!condition.propertyId || (!['isnull', 'notnull'].includes(condition.termType) && (condition.value === undefined || condition.value === ''))">{{ $t('IotSceneLinkage.message.propertyRequired') }}</span><SceneSummaryParts v-else :parts="conditionParts" /></template>
    </DeviceScopeModal>
    <AlarmStateConditionModal
      v-else-if="condition.type === 'alarmState'"
      :open="conditionEditorVisible"
      :source-kind="condition.alarm.sourceKind === 'visual-ai' ? 'visual-ai' : 'iot-device'"
      :model-value="condition.alarm"
      @update:model-value="updateAlarm"
      @cancel="cancelConditionEditor"
      @save="saveConditionEditor"
    />
    <a-modal v-else-if="condition.type !== 'deviceProperty'" :open="conditionEditorVisible" :title="conditionTitle" :mask-closable="false" @cancel="cancelConditionEditor" @ok="saveConditionEditor">
      <TimeRangeConditionEditor v-if="condition.type === 'timeRange' && conditionEditorVisible" ref="timeRangeEditor" :model-value="condition.ranges" @update:model-value="updateTimeRanges" @draft-change="updateTimeRangeDraft" />
      <p v-if="timeRangeInvalid" class="scene-condition-row__error" role="alert">{{ $t(timeRangeEditor?.getError() || (condition.type === 'timeRange' && condition.ranges.some(range => range.start && range.start === range.end) ? 'IotSceneLinkage.message.timeRangeInvalid' : 'IotSceneLinkage.message.timeRangeRequired')) }}</p>
      <SceneConfigPreview :hint="previewCondition.type === 'timeRange' && !previewCondition.ranges.length ? $t('IotSceneLinkage.message.timeRangeRequired') : undefined"><SceneSummaryParts :parts="previewParts" /></SceneConfigPreview>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import SceneConfigPreview from './SceneConfigPreview.vue'
import SceneSummaryParts from './SceneSummaryParts.vue'
import { conditionNodeSummaryParts } from '../conditionNodeSummary'
import { computed, ref, watch, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { getProduct } from '../../../../api/scene-linkage'
import { formatSceneTimeRange, type SceneConditionForm, type SceneTimeRange } from '../../utils'
import type { IotAlarmTargetSelectOption } from '../alarm/IotAlarmTargetSelect.vue'
import AlarmStateConditionModal from './AlarmStateConditionModal.vue'
import DeviceScopeModal, { type DeviceScope } from './DeviceScopeModal.vue'
import TimeRangeConditionEditor from './TimeRangeConditionEditor.vue'
import ThingModelValueInput from './ThingModelValueInput.vue'
import ThingModelSelect from './ThingModelSelect.vue'
import { formatDeviceScopeText } from '../deviceScopeLabel'
import { getTermTypes, toThingModelOptions } from '../thingModel'

const props = defineProps({ condition: { type: Object as PropType<SceneConditionForm>, required: true }, index: { type: Number, required: true }, autoOpen: Boolean, invalid: Boolean, errorMessage: { type: String, default: '' } })
const emit = defineEmits<{ (event: 'update', value: SceneConditionForm): void; (event: 'remove'): void; (event: 'opened'): void; (event: 'cancel-new'): void }>()
const { t } = useI18n()
const deviceEditorVisible = ref(false)
const conditionEditorVisible = ref(false)
const timeRangeInvalid = ref(false)
const timeRangeEditor = ref<InstanceType<typeof TimeRangeConditionEditor>>()
const timeRangeDraft = ref<SceneTimeRange[]>()
const originalCondition = ref<SceneConditionForm>()
const createdByPicker = ref(false)
const selectedProduct = ref<IotAlarmTargetSelectOption>()
const properties = ref<any[]>([])
const propertyOptions = computed(() => toThingModelOptions(properties.value, 'property'))
const selectedProperty = computed(() => propertyOptions.value.find(item => item.value === (props.condition.type === 'deviceProperty' ? props.condition.propertyId : '')))
const termOptions = computed(() => getTermTypes(selectedProperty.value?.valueType).map(value => ({ value, label: t(`IotSceneLinkage.term.${value}`) })))
const conditionTitle = computed(() => {
  if (props.condition.type === 'timeRange') return t('IotSceneLinkage.condition.timeRange')
  if (props.condition.type === 'deviceProperty') return t('IotSceneLinkage.condition.deviceProperty')
  return props.condition.alarm.sourceKind === 'visual-ai'
    ? t('IotSceneLinkage.condition.visualAlarmState')
    : t('IotSceneLinkage.condition.iotAlarmState')
})
const conditionParts = computed(() => conditionNodeSummaryParts(props.condition, t, { property: selectedProperty.value?.label, valueType: selectedProperty.value?.valueType }))
const previewCondition = computed(() => props.condition.type === 'timeRange' && timeRangeDraft.value
  ? { ...props.condition, ranges: timeRangeDraft.value } : props.condition)
const previewParts = computed(() => conditionNodeSummaryParts(previewCondition.value, t, { property: selectedProperty.value?.label, valueType: selectedProperty.value?.valueType }))
function updateTimeRangeDraft(ranges?: SceneTimeRange[]) { timeRangeDraft.value = ranges; timeRangeInvalid.value = false }
function update(value: SceneConditionForm) { emit('update', value) }
function updateAlarm(alarm: Extract<SceneConditionForm, { type: 'alarmState' }>['alarm']) { if (props.condition.type === 'alarmState') update({ ...props.condition, alarm }) }
function updateTimeRanges(ranges: Extract<SceneConditionForm, { type: 'timeRange' }>['ranges']) { timeRangeInvalid.value = false; if (props.condition.type === 'timeRange') update({ ...props.condition, ranges }) }

/** 非设备条件也在确认弹窗中编辑，取消时还原快照，和设备条件使用同一提交边界。 */
function openEditor() {
  timeRangeInvalid.value = false
  timeRangeDraft.value = undefined
  if (props.condition.type === 'deviceProperty') openDeviceEditor()
  else { originalCondition.value = JSON.parse(JSON.stringify(props.condition)) as SceneConditionForm; conditionEditorVisible.value = true }
}
function cancelConditionEditor() {
  if (originalCondition.value) update(originalCondition.value)
  originalCondition.value = undefined
  conditionEditorVisible.value = false
  if (createdByPicker.value) emit('cancel-new')
}
function saveConditionEditor() {
  // 时间范围允许跨夜；缺少任何完整时段时留在当前弹窗，不能推迟到整页保存才校验。
  if (props.condition.type === 'timeRange') {
    const ranges = timeRangeEditor.value ? timeRangeEditor.value.getRanges() : props.condition.ranges
    if (!ranges?.length || ranges.some(range => !range.start || !range.end || range.start === range.end)) {
      timeRangeInvalid.value = true
      return
    }
    updateTimeRanges(ranges)
  }
  originalCondition.value = undefined
  conditionEditorVisible.value = false
  createdByPicker.value = false
}

/** 设备附加条件与设备触发保持相同的确认边界，取消不保留临时产品或物模型选择。 */
function openDeviceEditor() {
  originalCondition.value = JSON.parse(JSON.stringify(props.condition)) as SceneConditionForm
  deviceEditorVisible.value = true
}

function cancelDeviceEditor() {
  if (originalCondition.value) update(originalCondition.value)
  deviceEditorVisible.value = false
  originalCondition.value = undefined
  if (createdByPicker.value) emit('cancel-new')
}

async function loadMetadata(productId?: string) {
  if (!productId) { properties.value = []; return }
  const response: any = await getProduct(productId)
  const product = response?.result ?? response
  const metadata = typeof product?.metadata === 'string' ? JSON.parse(product.metadata) : product?.metadata || {}
  properties.value = metadata.properties || []
}

async function loadSelectedProduct(productId?: string) {
  if (!productId || selectedProduct.value?.value === productId) return
  const response: any = await getProduct(productId)
  const product = response?.result ?? response
  if (!product?.id) return
  selectedProduct.value = { label: product.name || product.id, value: String(product.id), data: product }
  if (props.condition.type === 'deviceProperty' && props.condition.options?.productName !== selectedProduct.value.label) update({ ...props.condition, options: { ...props.condition.options, productName: selectedProduct.value.label } })
}

/** 设备选择决定产品；跨产品切换时同步清空旧物模型条件，避免把错误属性保存到新产品。 */
function selectDevice(device: { productId: string; productName: string }) {
  if (props.condition.type !== 'deviceProperty') return
  if (props.condition.productId !== device.productId) {
    update({ ...props.condition, productId: device.productId, selector: 'fixed', selectorValues: [], propertyId: '', termType: 'eq', value: '', options: { productName: device.productName } })
  }
  selectedProduct.value = { label: device.productName, value: device.productId, data: {} }
  void loadMetadata(device.productId)
}

function updateProperty(value: unknown) {
  if (props.condition.type !== 'deviceProperty' || typeof value !== 'string') return
  const property = propertyOptions.value.find(item => item.value === value)
  const termTypes = getTermTypes(property?.valueType)
  update({ ...props.condition, propertyId: value, termType: termTypes.includes(props.condition.termType) ? props.condition.termType : termTypes[0], value: '', options: { ...props.condition.options, propertiesName: property?.label || value } })
}
function updateTermType(value: unknown) { if (props.condition.type === 'deviceProperty' && typeof value === 'string') update({ ...props.condition, termType: value }) }
function updateValue(value: unknown) { if (props.condition.type === 'deviceProperty') update({ ...props.condition, value: value as string | number | boolean }) }
/** A device has already been selected here; require the remaining property condition before committing it. */
function validateDeviceCondition() {
  if (props.condition.type !== 'deviceProperty') return true
  if (!props.condition.propertyId || props.condition.value === undefined || props.condition.value === '') {
    onlyMessage(t('IotSceneLinkage.message.conditionValueRequired'), 'warning')
    return false
  }
  return true
}
function saveScope(scope: DeviceScope) {
  if (props.condition.type !== 'deviceProperty') return
  update({ ...props.condition, ...scope, productId: scope.productId || props.condition.productId, options: { ...props.condition.options, ...scope.options, productName: scope.productName || props.condition.options?.productName, name: scope.selectorValues.map(item => item.name || item.value).join('、') } })
  deviceEditorVisible.value = false
  originalCondition.value = undefined
  createdByPicker.value = false
}

watch(() => props.condition.type === 'deviceProperty' ? props.condition.productId : '', productId => {
  if (!productId) { selectedProduct.value = undefined; properties.value = []; return }
  void loadMetadata(productId)
  void loadSelectedProduct(productId)
}, { immediate: true })

watch(() => props.autoOpen, value => {
  if (!value || deviceEditorVisible.value || conditionEditorVisible.value) return
  createdByPicker.value = true
  openEditor()
  emit('opened')
}, { immediate: true })
</script>

<style scoped>
.scene-condition-row__identity { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
.scene-condition-row-wrapper { margin-bottom: var(--space-3, 12px); }
.scene-condition-row { overflow: hidden; width: 100%; border: 1px solid #eceff3; border-radius: var(--radius-jet-sm, 10px); background: var(--jet-theme-bg-container); }.scene-condition-row > header { display: flex; gap: var(--space-3, 12px); align-items: center; min-height: 48px; padding: 0 var(--space-4, 16px); background: #fafbfc; }.scene-condition-row > header small { color: var(--ant-color-text-tertiary); }.scene-condition-row__actions { display: inline-flex; gap: 2px; margin-left: auto; }.scene-condition-row__description { padding: var(--space-4, 16px); overflow-wrap: anywhere; }
.scene-condition-row--invalid { border-color: var(--ant-color-error); box-shadow: 0 0 0 2px rgba(245, 34, 45, .08); }
.scene-condition-row__error { margin: 6px 0 0; color: #f5222d; font-size: 12px; line-height: 18px; }
.scene-condition-row__index, .scene-condition-row__icon { display: grid; flex: none; place-items: center; width: 28px; height: 28px; border-radius: var(--radius-jet-sm, 10px); }
.scene-condition-row__index { width: 22px; height: 22px; color: var(--ant-color-success); background: var(--ant-color-fill-secondary); border-radius: 50%; font-size: 12px; font-weight: 600; }
.scene-condition-row__icon { color: var(--ant-color-text-secondary); background: var(--ant-color-fill-secondary); }
.scene-condition-row__icon--timeRange { color: #6c4fe0; background: #efebff; }
.scene-condition-row__icon--deviceProperty { color: #1e5eff; background: #e8f0ff; }
.scene-condition-row__icon--alarmState { color: #ff4d4f; background: #fff1f0; }
.scene-condition-row__summary { display: flex; gap: var(--space-3, 12px); align-items: center; min-width: 0; }
.scene-condition-row__summary > span { min-width: 0; overflow: hidden; color: var(--ant-color-text-secondary); text-overflow: ellipsis; white-space: nowrap; }
.scene-condition-row__config { min-height: 0; }
.scene-condition-row__config-fields { width: 100%; }
.scene-condition-row__config-fields :deep(.ant-select), .scene-condition-row__config-fields :deep(.thing-model-select) { width: 100%; }
.scene-condition-row__config-empty { margin: var(--space-4, 16px) 0 0; color: var(--ant-color-text-secondary); }
.scene-condition-row-wrapper.is-inline { display: contents; }
</style>
