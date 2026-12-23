import { computed, onScopeDispose, ref, shallowRef, toRaw, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { loadMetricReferences } from '../../../../api/metricReferences'
import { metricHostMessages } from '../messages'
import { OBJECT_SELECTION_MAX_STEPS, relationSteps, relationValue } from '@jetlinks-web-core/components/RelationSelector/path'
import type { VariableObjectSpec } from '@jetlinks-web-core/types/relation'
import type { MetricRelation, MetricRelationStep, ReferenceStep } from '../../types'

/** 连续关系交给同一个公共选择器。引用步由来源类型的属性声明选择。 */
export function editRelation(root:string, value?:MetricRelation) {
  const steps:MetricRelationStep[] = []
  for (let link=value?.related;link;link=link.next) {
    const {next,...step} = link
    steps.push(step)
  }
  const endpoint = steps.at(-1)?.objectType || root
  function replace(start:number, end:number, selection?:VariableObjectSpec | ReferenceStep):MetricRelation {
    const replacement = !selection ? [] : 'options' in selection ? [selection] : relationSteps(selection)
    const sameType = replacement.length && replacement.at(-1)?.objectType === steps[end-1]?.objectType
    const fits = start + replacement.length + steps.length - end <= OBJECT_SELECTION_MAX_STEPS
    const updated = [...steps.slice(0,start),...replacement,...(sameType && fits ? steps.slice(end) : [])]
    const related = updated.reduceRight<MetricRelationStep|undefined>((next,step)=>next ? {...step,next} : step,undefined)
    return related ? {objectType:root,related} : {objectType:root}
  }
  function fields() {
    const rows:{start:number;end:number;from:string;to:string;relation?:VariableObjectSpec;reference?:ReferenceStep['options']['reference']}[] = []
    for (let start=0; start<steps.length;) {
      const from = steps[start-1]?.objectType || root
      const step = steps[start]
      if ('relation' in step) {
        let end = start+1
        while (end<steps.length && 'relation' in steps[end]) end++
        const links = steps.slice(start,end).filter(item=>'relation' in item)
        rows.push({start,end,from,to:links.at(-1)!.objectType,
          relation:relationValue({key:'current',label:from,root:{objectType:from}},links)})
        start=end
      } else {
        rows.push({start,end:start+1,from,to:step.objectType,reference:step.options?.reference})
        start++
      }
    }
    return rows
  }
  return {endpoint,steps,fields,replace,canAppend:steps.length < OBJECT_SELECTION_MAX_STEPS}
}

export interface MetricRelationProps {
  root:string
  value?:MetricRelation
  target?:string
  references:boolean
}

/** 编辑草稿只按类型读取名称和可导航的属性，不解析实例。 */
export function useMetricRelationPath(props:MetricRelationProps,change:(value:MetricRelation)=>void) {
  const {t,locale}=useI18n({useScope:'local',messages:metricHostMessages})
  const path = computed(()=>editRelation(props.root,props.value))
  const extend = ref(false)
  const more = ref<number>()
  const append = computed(()=>{
    const {steps,canAppend,endpoint}=path.value
    const last=steps.at(-1)
    return canAppend && (!last || props.references && ('relation' in last || extend.value || !!props.target && endpoint!==props.target))
  })
  const rows = computed(()=>{
    const list=path.value.fields()
    const start=path.value.steps.length
    if (append.value) list.push({start,end:start,from:path.value.endpoint,to:''})
    return list
  })
  type Choices = Awaited<ReturnType<typeof loadMetricReferences>>
  const choices = shallowRef<Record<string,Choices>>({})
  const names = shallowRef<Record<string,string>>({})
  const pending = ref(false), failed = ref(false)
  const targetHint=computed(()=>props.target && names.value[props.target] && props.target!==path.value.endpoint
    ? t('targetHint',{type:names.value[props.target]}) : '')
  const fields = computed(()=>rows.value.map(row=>{
    const reference=row.reference
    const list=choices.value[row.from] || []
    const index=reference && list.findIndex(item=>item.step.objectType===row.to
      && item.step.options.reference.providerId===reference.providerId && item.step.options.reference.property===reference.property)
    const selected=index!==undefined && index>=0 ? index : undefined
    // 同一类型可有多条合法引用。先列出能直接到达的选项，索引始终指向完整列表。
    const destination=row.to || props.target
    const all=list.map(({label,step,preferred},value)=>({label,value,type:step.objectType,preferred}))
    const direct=all.filter(option=>option.type===destination)
    const primary=direct.find(option=>option.preferred)
    const visible=primary && (selected===undefined || selected===primary.value) ? [primary] : direct
    const canExtend=!!reference && props.references && row.end===path.value.steps.length && !append.value && path.value.canAppend
    const hasMore=!!visible.length && (visible.length<all.length || canExtend)
    const expanded=more.value===row.start
    const optionsList:{label:string;value:number|string}[]=(hasMore && !expanded ? visible : all).map(option=>({
      value:option.value,
      label:option===primary && !expanded && names.value[row.from] ? t('followSource',{type:names.value[row.from]}) : option.label,
    }))
    if (canExtend && (!hasMore || expanded)) {
      optionsList.push({label:t('extendPath',{type:names.value[row.to] || t('currentObject')}),value:'extend'})
    }
    const label=row.start ? names.value[row.from] : t(props.root==='device'?'currentDevice':'currentObject')
    const appending=row.start===row.end
    const showRelation=!!row.relation || appending && (!row.start || !!rows.value.at(-2)?.reference)
    return {...row,showRelation,append:appending,optionsList,selected,hasMore,expanded,options:{
      origins:[{key:'current',label:label || t('currentObject'),root:{objectType:row.from}}],
      maxSteps:OBJECT_SELECTION_MAX_STEPS-row.start,
      ...(props.target && !props.references ? {targetTypes:[props.target]} : {}),
    }}
  }))
  // 只有用户刚选中的路径才可补全一步。重开、清空、刷新目录都不改变显式绑定。
  let newPath:MetricRelation['related']
  function chooseStep(field:{start:number;end:number},selection?:VariableObjectSpec|ReferenceStep) {
    const next=path.value.replace(field.start,field.end,selection)
    newPath=selection && field.end===path.value.steps.length ? next.related : undefined
    change(next)
  }
  function chooseReference(field:{start:number;end:number;from:string},value?:number|'extend') {
    if (value==='extend') { extend.value=true; return }
    const step=value===undefined ? undefined : choices.value[field.from]?.[value]?.step
    if(value!==undefined && !step)return
    chooseStep(field,step)
  }
  let version=0
  async function refresh(){
    const token=++version
    const current=path.value
    const target=newPath && newPath===toRaw(props.value?.related) && props.references && current.canAppend
      && current.endpoint!==props.target ? props.target : undefined
    newPath=undefined
    failed.value=false
    const sources=new Set(rows.value.filter(row=>row.reference || row.start===row.end && props.references).map(row=>row.from))
    const types=new Set(rows.value.flatMap(row=>[row.from,row.to]).filter(Boolean))
    if (props.target) types.add(props.target)
    pending.value=true
    try {
      const {loadMetricReferences,metricPathCatalog}=await import('../../../../api/metricReferences')
      const catalog=metricPathCatalog()
      const [labels,lists]=await Promise.all([
        Promise.all([...types].map(async type=>[type,await catalog.typeName(type)])),
        Promise.all([...sources].map(async type=>[type,await loadMetricReferences(type)])),
      ])
      if (token===version) {
        names.value=Object.fromEntries(labels)
        choices.value=Object.fromEntries(lists)
        const next=target && choices.value[current.endpoint]?.find(item=>item.preferred && item.step.objectType===target)
        if(next) change(current.replace(current.steps.length,current.steps.length,next.step))
      }
    } catch {
      if(token===version) { choices.value={}; failed.value=true }
    }
    finally { if(token===version) pending.value=false }
  }
  onScopeDispose(()=>{ version++ })
  watch(path,()=>{extend.value=false;more.value=undefined})
  watch([rows,locale,()=>props.target],refresh,{immediate:true})
  return {t,fields,names,targetHint,extend,more,pending,failed,chooseStep,chooseReference,refresh}
}
