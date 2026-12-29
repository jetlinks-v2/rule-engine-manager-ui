import type { BusinessCommand, BusinessEvent, ObjectSourceCapability } from '../../../../api/metricBusinessSources'
import type { MetricPropertyOption } from '../metricSources'
import type { MetricInputMapping, MetricTemplate, MetricTemplateOutput, MetricValue, MetricSourceReference } from '../../types'

export type SourceKind = 'property'|'event'|'builtin'|'metric'|'businessEvent'|'businessQuery'
/** 来源目录与建议来源使用同一套图标，只影响展示。 */
export const sourceKindIcon = (kind:string) => ({property:'DatabaseOutlined',event:'ThunderboltOutlined',builtin:'ApiOutlined',metric:'NodeIndexOutlined',businessEvent:'ThunderboltOutlined',businessQuery:'SearchOutlined'}[kind] || 'DatabaseOutlined')

/** Remove a unit suffix from a source label so the unit is rendered exactly once. */
export function sourceNameWithoutUnit(name:string | undefined, unit:string | undefined):string {
  const value = String(name || '').trim()
  const suffix = unit?.trim()
  if (!value || !suffix) return value
  const bracketed = [`(${suffix})`, `（${suffix}）`].find(candidate => value.endsWith(candidate))
  const start = value.length - suffix.length
  const attachedToWord = /[A-Za-z0-9]/.test(value.charAt(start - 1)) && /^[A-Za-z0-9]/.test(suffix)
  const matched = bracketed || (value.endsWith(suffix) && !attachedToWord ? suffix : undefined)
  const result = matched ? value.slice(0, -matched.length).trimEnd() : value
  return result || value
}
export interface SourceMethod {
  key:string
  kind:SourceKind
  id:string
  name:string
  group?:string
  description?:string
  unit?:string
  preview?:{template:MetricTemplate;output:MetricTemplateOutput;value?:MetricValue}
  icon?:string
  modelProperty?:boolean
  valueType?:Record<string,unknown>
  expands?:Record<string,unknown>
  capabilities:('current'|'history'|'subscribe')[]
  service?:string
  event?:BusinessEvent
  command?:BusinessCommand
  capability?:ObjectSourceCapability
  valuePath?:string
}
export interface SourceItem { key:string; name:string; group?:string; methods:SourceMethod[] }
interface QueryOutput {
  path:string
  name:string
  schema:Record<string,unknown>
  expands?:Record<string,unknown>
  description?:string
}

/** 保留字段自己的用途说明与语义分组；身份、时间和可用性不会混进数值指标组。 */
export function queryOutputs(schema:Record<string,unknown>, name:string, path='$', expands?:Record<string,unknown>, description?:string):QueryOutput[] {
  const result:QueryOutput[] = [{path,name,schema,expands,description}]
  if (Array.isArray(schema.properties)) for (const field of schema.properties) {
    result.push(...queryOutputs(field.valueType || {},field.name || field.id,path === '$' ? field.id : `${path}.${field.id}`,field.expands,field.description))
  }
  return result
}

export function sourceFieldGroup(name:string, expands?:Record<string,unknown>) {
  const group = (expands?.metricSource as {group?:unknown} | undefined)?.group
  return typeof group === 'string' && group ? `${name} / ${group}` : name
}

/** 原生来源保留原交互；扩展来源由管理目录反显，具体匹配仍使用完整引用。 */
export function mappingSourceKind(mapping?:MetricInputMapping):SourceKind|'unsupported' {
  const source = mapping?.providerSource
  if (source) {
    if ((source.provider === 'things' || source.provider === 'device-events') && source.sourceType === 'event') return 'event'
    if (source.provider === 'events') return 'businessEvent'
    if (mapping.kind === 'provider') return 'businessQuery'
    return 'unsupported'
  }
  return mapping?.kind === 'metric' ? 'metric' : mapping?.kind === 'builtin' || mapping?.id?.startsWith('$') ? 'builtin' : 'property'
}

/** 属性、事件和平台数据共享一种目录投影，读取能力仍来自各自的真实契约。 */
export function propertyMethod(item:MetricPropertyOption, event=false):SourceMethod {
  const kind = event ? 'event' : item.platform ? 'builtin' : 'property'
  const declaration = item.expands?.metricSource as {capabilities?:SourceMethod['capabilities']} | undefined
  return {...item,key:`${kind}:${item.id}`,kind,modelProperty:!event,capabilities:declaration?.capabilities || (event ? ['subscribe','history'] : item.platform ? ['current',...(item.history ? ['history' as const] : [])] : ['current','subscribe','history'])}
}

/** 查询须显式声明对应事件且取值路径相同才合并；不同字段不能成为同一数据的读取方式。 */
export function sourceItems(methods:SourceMethod[]):SourceItem[] {
  const groups = new Map<string,SourceItem>()
  const eventIds = new Set(methods.filter(item=>item.kind === 'businessEvent').map(item=>item.id))
  for (const method of methods) {
    const declaration = method.command?.expands?.metricSource as {eventType?:string;group?:string} | undefined
    const eventId = method.kind === 'businessEvent' ? method.id : declaration?.eventType
    const key = eventId && eventIds.has(eventId) ? `businessEvent:${eventId}:${method.valuePath || '$'}` : method.key
    let item = groups.get(key)
    if (!item) { item = {key,name:method.name,group:method.group || declaration?.group,methods:[]}; groups.set(key,item) }
    item.methods.push(method)
  }
  return [...groups.values()]
}

/** 建议范围只过滤展示；显式对象属性沿属性语义推荐，仍保留原业务查询映射。已有选择始终保留。 */
export function sourceGroups(items:SourceItem[], keyword:string, suggestions:string[], all:boolean, selectedKey:string) {
  const groups = new Map<string,SourceItem[]>()
  const search = keyword.trim().toLocaleLowerCase()
  for (const item of items) {
    if (!all && suggestions.length && item.key !== selectedKey && !item.methods.some(method=>suggestions.includes(method.kind) || method.capability?.kind === 'property' && suggestions.includes('property'))) continue
    if (search && !`${item.name} ${item.group || ''} ${item.methods.map(method=>`${method.id} ${method.description || ''}`).join(' ')}`.toLocaleLowerCase().includes(search)) continue
    const key = item.group || ''
    if (!groups.has(key)) groups.set(key,[])
    groups.get(key)!.push(item)
  }
  return [...groups].map(([name,items])=>({name,items}))
}

export interface SourceTreeNode {
  key:string
  title:string
  selectable:boolean
  item?:SourceItem
  fieldPath?:string[]
  unit?:string
  aliases?:{itemKey:string;fieldPath:string[]}[]
  children?:SourceTreeNode[]
}
export const sourceTreeKey = (itemKey:string,path:readonly string[] = []) => JSON.stringify([itemKey,path])
const sameCapability=(left:SourceMethod,right:SourceMethod)=>!!left.capability && !!right.capability && left.kind === right.kind
  && left.capability.id === right.capability.id
  && left.capability.reference.provider === right.capability.reference.provider
  && left.capability.reference.sourceType === right.capability.reference.sourceType

/** Fields follow metadata IDs, including literal dots/slashes; labels never define hierarchy. */
export function sourceTree(groups:{name:string;items:SourceItem[]}[], accepts:(schema:Record<string,unknown>)=>boolean):SourceTreeNode[] {
  const items=groups.flatMap(group=>group.items), methods=items.flatMap(item=>item.methods)
  const hasRoot=(method:SourceMethod)=>method.valuePath !== '$' && methods.some(root=>sameCapability(root,method) && root.valuePath === '$')
  function field(item:SourceItem,schema:Record<string,unknown> | undefined,path:string[],title:string):SourceTreeNode | undefined {
    const children:SourceTreeNode[]=schema?.type === 'object' && Array.isArray(schema.properties) ? schema.properties
      .filter(value=>typeof value.id === 'string' && value.id)
      .flatMap(value=>{const node=field(item,value.valueType,[...path,value.id],String(value.name || value.id));return node ? [node] : []}) : []
    const selectable=!schema || accepts(schema)
    if(!selectable && !children.length)return
    const aliases=[{itemKey:item.key,fieldPath:path}]
    // Alias only declared metadata prefixes. Old provider paths are never rewritten for display.
    for(const candidate of items)for(const method of candidate.methods){
      if(!item.methods.some(root=>sameCapability(root,method) && root.valuePath === '$') || !method.valuePath || method.valuePath === '$')continue
      for(let length=1;length<=path.length;length++)if(path.slice(0,length).join('.')===method.valuePath)
        aliases.push({itemKey:candidate.key,fieldPath:path.slice(length)})
    }
    return {key:sourceTreeKey(item.key,path),title,item,fieldPath:path,selectable,aliases,
      ...(typeof schema?.unit === 'string' ? {unit:schema.unit} : {}),...(children.length ? {children} : {})}
  }
  return groups.flatMap(group=>{
    const children=group.items.filter(item=>!item.methods.every(hasRoot)).flatMap(item=>{const node=field(item,item.methods[0].valueType,[],item.name);return node ? [node] : []})
    if(children.length===1 && group.name===children[0].title)return children
    return children.length ? [{key:JSON.stringify(['group',group.name]),title:group.name,selectable:false,children}] : []
  })
}
export function sourceTreeSelectedKey(nodes:SourceTreeNode[],itemKey:string,fieldPath:readonly string[]):string | undefined {
  for(const node of nodes){
    if(node.aliases?.some(alias=>alias.itemKey===itemKey && JSON.stringify(alias.fieldPath)===JSON.stringify(fieldPath)))return node.key
    const child=node.children && sourceTreeSelectedKey(node.children,itemKey,fieldPath)
    if(child)return child
  }
}
export const sourceTreeSearchText=(node:{title?:unknown;item?:SourceItem;fieldPath?:string[]})=>
  [node.title,...(node.fieldPath || []),...(node.item?.methods.map(method=>`${method.id} ${method.description || ''}`) || [])].join(' ')

/** Fallback identifiers are useful for identity/search, not explanatory copy. */
export function sourceMethodDescription(method?:SourceMethod):string | undefined {
  const description=method?.description?.trim()
  if(!description || !method)return
  const identifiers=[method.id,method.name,method.command?.id,method.capability?.metadata.id,
    method.capability?.reference.configuration.commandId]
  return identifiers.some(value=>value===description) ? undefined : description
}

/** Match published source identity only; parameters and object bindings are configuration, not identity. */
export function sourceReferenceMatches(left:MetricSourceReference | undefined,right:MetricSourceReference | undefined):boolean {
  return !!left && !!right && left.provider===right.provider && left.sourceType===right.sourceType
    && ['providerId','commandId','commandService','property'].every(key=>left.configuration[key]===right.configuration[key])
}
export function sourceMethodMatches(method:SourceMethod,reference:MetricSourceReference):boolean {
  return sourceReferenceMatches(method.capability?.reference,reference)
    && (method.valuePath || '$')===(reference.configuration.valuePath || '$')
}
