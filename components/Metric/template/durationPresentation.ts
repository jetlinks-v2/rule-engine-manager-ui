import { durationParts } from './window'

/** 仅翻译模板声明中的已知时间单位，保留自定义单位和原始配置。 */
export function templateUnitText(unit: string | undefined, t: (key: string) => string): string {
  switch (unit) {
    case '天': return t('days')
    case '次/天': return t('timesPerDay')
    case '小时': return t('hours')
    case '分钟': return t('minutes')
    case '秒': return t('seconds')
    default: return unit || ''
  }
}

/** 单位名称由语言包决定；数值与保存的 ISO 时长不参与文案转换。 */
export function durationUnitText(unit:string, amount:number|undefined, t:(key:string)=>string):string {
  return t(amount === 1 ? `${unit}Singular` : unit)
}

export function durationText(value:string | undefined, t:(key:string)=>string):string {
  const duration = durationParts(value)
  return duration ? `${duration.amount} ${durationUnitText(duration.unit, duration.amount, t)}` : value || '—'
}
