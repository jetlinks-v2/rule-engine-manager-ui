<template>
  <div class="input-editor">
    <section class="input-editor__schema" :aria-label="t('inputDataType')">
      <TemplateInputSchema :model-value="input.valueType" :disabled="disabled || published" :unit-editable="false" @update:model-value="updateSchema">
        <template #heading>
          <div class="input-editor__schema-label">
            <AIcon type="TagOutlined" />{{ t('inputDataType') }}
            <a-tooltip :trigger="['hover','focus']" :title="t(published ? 'inputPublishedType' : 'inputBindingHint')">
              <button type="button" class="input-editor__help" :aria-label="t(published ? 'inputPublishedType' : 'inputBindingHint')"><AIcon :type="published ? 'LockOutlined' : 'InfoCircleOutlined'" /></button>
            </a-tooltip>
          </div>
        </template>
        <template #suffix>
          <span class="input-editor__unit-inline">
            <span class="input-editor__unit-label">{{ t('unit') }}</span>
            <Editable type="select" allow-custom :value="input.unit" :component-props="unitControl" @change="updateUnit">
              <span :title="input.unit ? unitText : undefined">{{ unitText }}</span>
            </Editable>
          </span>
        </template>
      </TemplateInputSchema>
      <p v-if="schemaIssue" class="input-editor__error" role="alert">{{ t(schemaIssue) }}</p>
    </section>
    <TemplateClause stacked icon="DatabaseOutlined" :title="t('readMode')" class="input-editor__reading">
      <template #title>{{ t('readMode') }}<a-tooltip :trigger="['hover','focus']" :title="t(input.source?.lookback ? 'inputHistoryTiming' : 'inputLatestTiming')"><button type="button" class="input-editor__help" :aria-label="t('inputReadTiming')"><AIcon type="InfoCircleOutlined" /></button></a-tooltip></template>
      <div class="input-editor__sentence">
        <Editable class="input-editor__mode" type="select" :value="input.source?.lookback ? 'history' : 'latest'" :component-props="{ disabled, bordered:false, defaultOpen:true, dropdownMatchSelectWidth:false, 'aria-label':t('readMode'), options:readModes }" @change="setReadMode($event as string)" />
      </div>
      <div v-if="input.source?.lookback" class="input-editor__sentence input-editor__continuation">
        <span>{{ t('inputLookback') }}</span><TemplateDuration :model-value="input.source.lookback" :disabled="disabled" @update:model-value="sourceField('lookback', $event)" />
      </div>
    </TemplateClause>
    <TemplateClause stacked icon="SafetyOutlined" :title="t('inputRequirements')" class="input-editor__requirements">
      <div class="input-editor__sentence"><span>{{ t('maxAge') }}</span><TemplateDuration :model-value="input.maxAge" :empty-label="t('unlimited')" :disabled="disabled" @update:model-value="emit('patch', { maxAge:$event })" /></div>
      <div class="input-editor__sentence"><span>{{ t('inputPresence') }}</span><Editable class="input-editor__presence" type="select" :value="input.presence || 'required'" :component-props="{ disabled:disabled || published, bordered:false, defaultOpen:true, dropdownMatchSelectWidth:false, 'aria-label':t('inputPresence'), options:presenceOptions }" @change="emit('patch', { presence:$event })" /></div>
      <div v-if="input.presence === 'defaultValue'" class="input-editor__sentence"><span>{{ t('defaultValue') }}</span><span class="input-editor__default"><MetricParameterValue inline :disabled="disabled" :parameter="defaultParameter" :model-value="input.defaultValue" @update:model-value="emit('patch', { defaultValue:$event })" /></span></div>
    </TemplateClause>
    <details class="input-editor__advanced"><summary><AIcon type="SettingOutlined" />{{ t('moreSettings') }}</summary>
    <section v-if="available.length" class="input-editor__available" :aria-label="t('inputAvailable')">
      <h4><AIcon type="FunctionOutlined" />{{ t('inputAvailable') }}</h4>
      <dl>
        <div v-for="(field, index) in available" :key="field.key" class="input-editor__field" :data-reference="field.key">
          <dt>{{ index === 0 ? t('inputValue') : field.label }}</dt>
          <dd><span>{{ field.type }}</span><span v-if="index > 0 && field.unit"> · {{ field.unit }}</span></dd>
          <dd v-if="field.choices.length" class="input-editor__choices">
            <span v-for="choice in field.choices" :key="`${typeof choice.value}:${choice.value}`">{{ choice.name }}<code v-if="choice.name !== String(choice.value)">{{ choice.value }}</code></span>
          </dd>
        </div>
      </dl>
    </section>
    <section v-if="consumers.length" class="input-editor__execution" :aria-label="t('calculationTrigger')">
      <h4><AIcon type="ThunderboltOutlined" />{{ t('calculationTrigger') }}</h4>
      <p>{{ t('inputTriggerHint') }}</p>
      <div v-for="consumer in consumers" :key="consumer.id" class="input-editor__consumer">
        <TemplateReference :metric-id="consumer.id" locatable>{{ consumer.name }}</TemplateReference>
        <span>{{ consumer.timing }}</span>
      </div>
    </section>
    <template v-if="input.source?.lookback">
      <div class="input-editor__sentence"><AIcon type="DotChartOutlined" /><span>{{ t('minSamples') }}</span><Editable class="input-editor__amount" type="number" :value="input.minSamples" :component-props="{ disabled, min:1, controls:false, bordered:false, 'aria-label':t('minSamples') }" @change="emit('patch', { minSamples:$event ?? undefined })" /></div>
      <div class="input-editor__sentence"><AIcon type="DatabaseOutlined" /><span>{{ t('maxPoints') }}</span><Editable class="input-editor__amount" type="number" :value="input.source.maxPoints" :component-props="{ disabled, min:1, controls:false, bordered:false, 'aria-label':t('maxPoints') }" @change="sourceField('maxPoints', $event ?? undefined)" /></div>
      <div class="input-editor__sentence"><AIcon type="DisconnectOutlined" /><span>{{ t('maxGap') }}</span><TemplateDuration :model-value="input.maxGap" :empty-label="t('unlimited')" :disabled="disabled" @update:model-value="emit('patch', { maxGap:$event })" /></div>
    </template>
    </details>
  </div>
</template>
<script setup lang="ts">
import { computed, watch } from 'vue'
import TemplateInputSchema from './TemplateInputSchema.vue'
import TemplateClause from './TemplateClause.vue'
import { inputSchemaIssue } from './inputSchema'
import { useI18n } from 'vue-i18n'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import { useValueUnits } from '@jetlinks-web-core/hooks/useValueUnit'
import MetricParameterValue from '../MetricParameterValue.vue'
import TemplateDuration from './TemplateDuration.vue'
import TemplateReference from './TemplateReference.vue'
import { ruleDependencies, type TemplateRule } from './designer'
import { ruleTriggerSummary } from './graphPresentation'
import { dataFormulaReferences } from './formula'
import { schemaValueLabels } from '../valueSemantics'
import { parameterTypeKeys } from '../parameterPresentation'
import { metricMessages } from '../messages'
import type { MetricTemplate, MetricTemplateInput } from '../types'
const props = defineProps<{ input: MetricTemplateInput; template?:MetricTemplate; disabled?: boolean; published?: boolean }>()
const emit = defineEmits<{ (event:'patch', fields:Record<string, unknown>):void; (event:'invalid',value:boolean):void }>()
const { t, locale } = useI18n({ useScope:'local', messages:metricMessages })
const units = useValueUnits()
const unitDisabled = computed(() => props.disabled || props.published)
watch(unitDisabled, disabled => { if (!disabled) void units.load() }, { immediate: true })
// 字典只提供预设文本；通常使用符号，计数的 count 则使用其单位名称。
const unitOptions = computed(() => {
  const options = new Map<string, { value: string; label: string; title: string }>()
  for (const { value: id, label, symbol } of units.options.value) {
    const value = id === 'count' && symbol === 'count' ? label : symbol || label
    if (options.has(value)) continue
    const text = symbol && label !== symbol && !label.endsWith(`(${symbol})`) && !label.endsWith(`（${symbol}）`) ? `${label} (${symbol})` : label
    options.set(value, { value, label: text, title: value })
  }
  return [...options.values()]
})
const unitText = computed(() => props.input.unit || t('noUnit'))
const unitControl = computed(() => ({
  disabled: unitDisabled.value,
  bordered: false,
  allowClear: true,
  placeholder: t('noUnit'),
  'aria-label': t('unit'),
  options: unitOptions.value,
}))
function updateUnit(value: unknown) {
  if (!unitDisabled.value) emit('patch', { unit: typeof value === 'string' ? value.trim() || undefined : undefined })
}
const schemaIssue = computed(()=>props.disabled || props.published ? undefined : inputSchemaIssue(props.input.valueType))
watch(schemaIssue,value=>emit('invalid',!!value),{immediate:true})
function updateSchema(valueType:Record<string,unknown>) { if (!props.disabled && !props.published) emit('patch',{valueType}) }
const available = computed(() => {
  const template = props.template
  if (!template) return []
  const input = template.inputDefinitions.find(item => item.id === props.input.id) || props.input
  const references = dataFormulaReferences(template, {id:input.id, label:input.name || input.id}, [], String(locale.value))
  return references.map((field, index) => {
    const type = String(field.schema?.type || '')
    return { key:field.key, label:index === 0 ? field.label : field.label.slice(references[0].label.length + 3),
      type:t(type === 'date' ? 'inputDateType' : parameterTypeKeys[type] || (type ? 'inputUnknownType' : 'inputUndeclaredType')),
      unit:field.unit, choices:schemaValueLabels(field.schema) }
  })
})
const consumers=computed(()=>(props.template?.definitions || []).flatMap(item=>{
  const rule=item as TemplateRule
  return ruleDependencies(rule).includes(props.input.id) ? [{id:rule.id || '',name:rule.name || rule.id || '',timing:ruleTriggerSummary(rule,t)}] : []
}))
const readModes = computed(() => [{ value:'latest', label:t('latestReading'), icon:'ThunderboltOutlined', description:t('latestReadingHint') }, { value:'history', label:t('historySeries'), icon:'HistoryOutlined', description:t('historySeriesHint') }])
const presenceOptions = computed(() => [{value:'required',label:t('inputRequired'),icon:'SafetyOutlined',description:t('inputRequiredHint')},{value:'optional',label:t('inputOptional'),icon:'MinusCircleOutlined',description:t('inputOptionalHint')},{value:'defaultValue',label:t('inputDefault'),icon:'RollbackOutlined',description:t('inputDefaultHint')}])
const defaultParameter = computed(() => ({ ...props.input, valueType:{ ...props.input.valueType, type:String(props.input.valueType?.type || 'double') } }))
function sourceField(field:string, value:unknown) { if (!props.disabled) emit('patch', { source:{ ...props.input.source, [field]:value } }) }
function setReadMode(mode:string) {
  if (props.disabled) return
  if (mode === 'history') sourceField('lookback', 'PT1H')
  // 单值不携带已隐藏的序列约束；来源扩展和其他输入要求保留。
  else emit('patch', { source:{ ...props.input.source, lookback:undefined, maxPoints:undefined }, minSamples:undefined, maxGap:undefined })
}
</script>
<style scoped lang="less">
.input-editor {
  display: grid;
  min-width: 0;
  font-size: var(--fs-13);
  line-height: 1.6;
}
.input-editor__schema {
  margin: 0 0 var(--space-4);
}
.input-editor__schema-label {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  white-space: nowrap;
  margin-block-end: var(--space-1);
}
.input-editor__schema-label > .anticon {
  flex: none;
  width: 1rem;
  font-size: var(--fs-14);
}
.input-editor__unit-inline {
  display: inline-flex;
  align-items: center;
  flex: 1 1 9rem;
  gap: var(--space-2);
  font-size: var(--fs-12);
  min-inline-size: min(100%, 9rem);
}
.input-editor__unit-label {
  flex: none;
  white-space: nowrap;
  color: var(--text-color-secondary);
}
.input-editor__unit-inline :deep(.editable-field) {
  flex: 1;
  min-inline-size: 0;
  color: var(--primary-color);
}
.input-editor__help {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 1.25rem;
  height: 1.5rem;
  border: 0;
  padding: 0;
  color: var(--text-color-secondary);
  background: transparent;
  cursor: help;
}
.input-editor__help:focus-visible {
  outline: 2px solid var(--primary-color);
  border-radius: 3px;
}
.input-editor__error {
  margin: var(--space-1) 0;
  color: var(--danger);
  font-size: var(--fs-12);
}
.input-editor__sentence {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  min-height: 2rem;
  min-width: 0;
}
.input-editor__sentence > .anticon {
  flex: none;
  width: 1rem;
  color: var(--text-color-secondary);
}
.input-editor__sentence > span:not(.editable-field):not(.template-duration) {
  flex: none;
}
.input-editor__continuation {
  padding-left: 0;
}
.input-editor__muted {
  color: var(--text-color-secondary);
}
.input-editor__mode {
  width: 6.5rem;
  color: var(--primary-color);
}
.input-editor__presence {
  width: 7.5rem;
  color: var(--primary-color);
}
.input-editor__unit,
.input-editor__amount {
  width: 6rem;
  color: var(--primary-color);
}
.input-editor__default {
  width: 8rem;
  max-width: 100%;
}
.input-editor h4 {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--fs-13);
  font-weight: 500;
}
.input-editor h4 > .anticon {
  width: 1rem;
  color: var(--text-color-secondary);
}
.input-editor__available dl {
  margin: 0.375rem 0 0 var(--space-6);
  font-size: var(--fs-12);
  line-height: 1.6;
}
.input-editor__field {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 2px var(--space-3);
  padding: 0.1875rem 0;
}
.input-editor__field dt {
  min-width: 0;
  font-weight: 400;
  overflow-wrap: anywhere;
}
.input-editor__field dd {
  margin: 0;
  color: var(--text-color-secondary);
}
.input-editor__field .input-editor__choices {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 2px var(--space-3);
  color: var(--text-color-secondary);
}
.input-editor__choices > span {
  overflow-wrap: anywhere;
}
.input-editor__choices code {
  margin-left: var(--space-1);
  font-size: var(--fs-12);
  color: var(--text-color-secondary);
}
.input-editor__execution p {
  margin: var(--space-1) 0 var(--space-2) var(--space-6);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  line-height: 1.6;
}
.input-editor__consumer {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
  padding: var(--space-1) 0 var(--space-1) var(--space-6);
  font-size: var(--fs-12);
}
.input-editor__consumer > :first-child {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.input-editor__consumer > span {
  flex: 0 1 50%;
  color: var(--text-color-secondary);
  text-align: right;
}
.input-editor__advanced > summary {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  font-size: var(--fs-13);
  color: var(--text-color-secondary);
  cursor: pointer;
}
.input-editor__advanced > section {
  margin: var(--space-2) 0 var(--space-4);
}
.input-editor :deep(.ant-input-number) {
  width: 8rem;
  max-width: 100%;
}
</style>
