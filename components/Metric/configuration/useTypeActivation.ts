import { h } from 'vue'
import { Modal } from 'ant-design-vue'
import { configurationApi } from './api'
import type { MetricConfig } from '../types'

/** 首次启用类型默认项时确认真实授权范围；旧独立配置保持原有身份。 */
export function useTypeActivation(t:(key:string,values?:Record<string,unknown>)=>string) {
  return async (configuration:MetricConfig,activate:boolean) => {
    if (configuration.scope !== 'type' || !activate || configuration.id && configuration.state === 'enabled') return true
    const [objects,independent] = await Promise.all([
      configurationApi.objects({type:configuration.targetType,configurations:[],limit:5}),
      configurationApi.query({types:[configuration.targetType],templateId:configuration.templateId,independentOnly:true,limit:1}),
    ])
    return new Promise<boolean>(resolve=>Modal.confirm({title:t('impact'),okText:t('enable'),cancelText:t('close'),
      content:h('div',[
        h('p',t('visibleRange',{count:objects.total ?? 0})),h('p',t('impactHint')),
        ...(independent.total ? [h('p',t('independentWarning',{count:independent.total}))] : []),
        h('p',objects.data.map(row=>row.name).join('、')),
      ]),onOk:()=>resolve(true),onCancel:()=>resolve(false)}))
  }
}
