import { computed, ref, type Ref } from 'vue'
import { useConfigurationWorkbench } from './useConfigurationWorkbench'
import type { MetricConfig, MetricContext } from '../types'

/** 卡片来源详情复用原有授权投影、单独调整与恢复继承流程。 */
export function useMetricObjectConfiguration(typeLabel:Ref<string>) {
  const context=ref<MetricContext>(),open=ref(false),selected=ref<MetricConfig>()
  const types=computed(()=>context.value ? [{id:context.value.ownerType,name:typeLabel.value}] : [])
  const work=useConfigurationWorkbench(types,computed(()=>!!context.value?.editable),computed(()=>context.value?.preferenceScope || ''),computed(()=>context.value?.ownerType),ref(undefined),()=>{},context,false)
  async function inspect(config:MetricConfig,owner:MetricContext){
    selected.value=config;context.value={...owner};open.value=true
    await work.loadConfiguration(config)
    const item=work.objectConfigurations.value.find(item=>item.configuration.id===config.id)
    if(open.value && item)work.inspectObject(item)
  }
  function close(){open.value=false;work.saved()}
  function retry(){if(selected.value && context.value)void inspect(selected.value,context.value)}
  return {context,open,work,inspect,close,retry}
}
