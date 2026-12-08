import type { MetricApi, MetricConfig, MetricLatest } from '../types'

/** 目录保留真实配置身份；范围配置没有一个可代表所有对象的当前值。 */
export function typePanelApi(api:MetricApi, load:()=>Promise<MetricConfig[]>, runtime:(id:string)=>MetricLatest['runtime']):MetricApi {
  let configurations:MetricConfig[]=[]
  const individual=(ids:string[])=>ids.filter(id=>configurations.some(config=>config.id===id && !['children','type'].includes(config.scope || '')))
  return {...api,
    byOwner:async()=>configurations=await load(),
    configTemplate:id=>api.configTemplate(id),
    latest:async(ids,target)=>{
      const singles=individual(ids)
      return [...(singles.length ? await api.latest(singles,target) : []),
        ...ids.filter(id=>!singles.includes(id)).map(configId=>({configId,outputs:{},runtime:runtime(configId)}))]
    },
    watchResults:api.watchResults,
    // 可见卡片已有结果通道，不能再按对象打开长期HTTP流占用同源连接。
    watchLatest:!api.watchResults && api.watchLatest ? (ids,target,interval,onValue,onError)=>{
      const singles=individual(ids)
      return singles.length ? api.watchLatest!(singles,target,interval,onValue,onError) : ()=>{}
    } : undefined,
    setFeatured:undefined,orderConfigs:undefined,
  }
}
