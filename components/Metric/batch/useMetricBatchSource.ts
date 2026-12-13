import { onScopeDispose, ref, watch } from 'vue'
import { errorText } from '../service'
import { supportsSnapshotSource } from '../sourcePolicy'
import { metricInputHint } from '../builtinReading'
import type { MetricContext, MetricInputMapping, MetricSourcePicker, MetricSourceSelection, MetricTemplate, MetricTemplateInput } from '../types'

export interface MetricBatchSourceProps {
  context:MetricContext; input:MetricTemplateInput; template:MetricTemplate; mapping?:MetricInputMapping
  picker?:MetricSourcePicker; disabled?:boolean; label?:string; error?:string; loading?:boolean
}

export function useMetricBatchSource(props:MetricBatchSourceProps, selected:(value:MetricSourceSelection)=>void) {
  const open = ref(false), failure = ref('')
  let generation = 0
  function close() {
    generation++
    if (open.value) props.picker?.cancel?.()
    open.value = false
  }
  async function choose() {
    if (props.disabled || !props.picker) return
    const token = ++generation
    open.value = true; failure.value = ''
    try {
      const value = await props.picker({context:props.context,input:props.input,mapping:props.mapping,
        inline:!!props.picker.editor,scheduled:supportsSnapshotSource(props.template,props.input),hint:metricInputHint(props.template, props.input)})
      if (value && token === generation && !props.disabled) selected(value)
    } catch (cause) { if (token === generation) failure.value = errorText(cause) }
    finally { if (token === generation) open.value = false }
  }
  watch(()=>props.disabled,value=>{if(value)close()})
  onScopeDispose(close)
  return {open,failure,choose,close}
}
