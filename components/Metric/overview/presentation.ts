import { i18nText } from '@jetlinks-web-core/components/I18n/text'
import type { RecordRow } from './api'

export const formatCount=(value:string|null|undefined,locale:string)=>value==null?'—':BigInt(value).toLocaleString(locale)
export const latencyMs=(nanos:number|null|undefined,locale:string)=>nanos==null?'—':(nanos/1e6).toLocaleString(locale,{maximumFractionDigits:3})
export const objectKey=(type:string,id:string)=>JSON.stringify([type,id])
export function observableCount(value:string|undefined,complete:boolean|undefined,locale:string):string {
  if(value===undefined || !complete && BigInt(value)===0n)return '—'
  return (complete?'':'≥ ')+formatCount(value,locale)
}
export const issueEmptyMessage=(complete:boolean,filter:string)=>complete?(filter==='all'?'noIssues':'noFilteredIssues'):'currentUnknown'
export function recordLabel(row:RecordRow,types:Record<string,string>,locale:string):string {
  return [types[row.objectType] || row.objectType,
    i18nText(row.templateName,row.texts?.name,locale) || row.templateId,
    i18nText(row.outputName,row.texts?.[`output.${row.outputId}.label`],locale) || row.outputId,
    row.valueType].filter(Boolean).join(' · ')
}
