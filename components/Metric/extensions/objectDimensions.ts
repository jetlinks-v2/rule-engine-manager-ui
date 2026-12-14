import { defineAsyncComponent, defineComponent, h, markRaw } from 'vue'
import type { MetricObjectType } from '../readApi'
import type { MetricObjectSelection, MetricSelectionOrigin } from '../types'
import type { RegisteredMetricDimension } from './registry'
const ObjectMetricNavigator=defineAsyncComponent(()=>import('../workspace/ObjectMetricNavigator.vue'))

/** 仅装配本地通用组件；后端类型不决定组件路径或可执行代码。 */
export function objectDimension(id:string,metadata:()=>MetricObjectType | undefined):RegisteredMetricDimension {
  return {moduleId:'objects',provider:{ownerType:id,label:()=>metadata()?.i18nName || metadata()?.name || id,
    icon:metadata()?.metricSource?.icon || metadata()?.icon || 'AppstoreOutlined',
    navigator:markRaw(defineComponent({
      props:{selectedId:String},emits:['select'],
      setup:(props,{emit,slots})=>()=>h(ObjectMetricNavigator,{objectType:id,selectedId:props.selectedId,
        icon:metadata()?.metricSource?.icon || metadata()?.icon || 'AppstoreOutlined',
        onSelect:(value:MetricObjectSelection | undefined,origin:MetricSelectionOrigin)=>emit('select',value,origin)},slots),
    })),
  }}
}
