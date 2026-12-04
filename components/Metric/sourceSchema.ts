import { copy } from './service'
import type { MetricInputSemantics, MetricTemplateInput } from './types'
import { sourceMatchesSemantics as metricSourceMatchesSemantics, sourceMatchesType as metricSourceMatchesType } from '@jetlinks-web-core/data-capability/sourceSchema'
export { metricSourceMatchesSemantics, metricSourceMatchesType }


/** 语义使用开放词汇，只复制来源显式声明的输入约束。 */
export function metricSourceSemantics(metadata:Record<string,unknown> = {}):MetricInputSemantics | undefined {
  const semantics:MetricInputSemantics = {
    ...(typeof metadata.semanticId === 'string' && metadata.semanticId ? {semanticId:metadata.semanticId} : {}),
    ...(typeof metadata.semanticRole === 'string' && metadata.semanticRole ? {semanticRole:metadata.semanticRole} : {}),
    ...(Array.isArray(metadata.semanticTypes) && metadata.semanticTypes.length ? {semanticTypes:metadata.semanticTypes.filter((item):item is string=>typeof item === 'string')} : {}),
  }
  return semantics.semanticId || semantics.semanticRole || semantics.semanticTypes?.length ? semantics : undefined
}
export function metricSourceHasInputConstraint(input:MetricTemplateInput):boolean {
  return !!(input.valueType?.type || input.semantics?.semanticId || input.semantics?.semanticRole || input.semantics?.semanticTypes?.length)
}
/** 来源绑定仅判断声明的类型与结构；单位和语义保留为元数据。 */
export function metricSourceMatchesInput(input:MetricTemplateInput, source:{valueType?:Record<string,unknown>;unit?:string;expands?:Record<string,unknown>}):boolean {
  return metricSourceMatchesType(input.valueType,source.valueType)
}

/** 来源目录使用 JSON Schema，编辑器使用平台 valueType；只按声明转换，不猜业务字段含义。 */
export function metricSourceSchema(schema:Record<string,unknown>):Record<string,unknown> {
  // JSON Schema 的 x- 扩展来自通用元数据映射器；转换后仍由原字段声明语义。
  const extensions = Object.fromEntries(Object.entries(schema).filter(([key])=>key.startsWith('x-')).map(([key,value])=>[key.slice(2),value]))
  schema = {...schema,...(Object.keys(extensions).length ? {expands:{...extensions,...schema.expands as Record<string,unknown>}} : {}),
    ...(typeof schema['x-unit'] === 'string' ? {unit:schema['x-unit']} : {})}
  if (Array.isArray(schema.properties) || Array.isArray(schema.elements) || schema.elementType) return copy(schema)
  if (Array.isArray(schema.enum)) return { ...schema,type:'enum',valueType:{type:schema.type === 'integer' ? 'long' : schema.type === 'number' ? 'double' : schema.type},elements:schema.enum.map((value,index)=>({value,text:Array.isArray(schema.enumNames) ? schema.enumNames[index] : String(value)})) }
  const type = schema.type === 'integer' ? 'long' : schema.type === 'number' ? 'double'
    : schema.type === 'string' && ['date','date-time'].includes(String(schema.format)) ? 'date' : schema.type
  if (type === 'object') return { ...schema,type,properties:Object.entries(schema.properties || {}).map(([id,field])=>{const valueType=metricSourceSchema(field as Record<string,unknown>);return {id,name:(field as Record<string,unknown>).title || id,expands:valueType.expands,valueType}}) }
  if (type === 'array') return { ...schema,type,elementType:metricSourceSchema((schema.items || {}) as Record<string,unknown>) }
  return { ...schema,type }
}
export function metricSourceField(schema:Record<string,unknown>,path:string):Record<string,unknown> | undefined {
  if (path === '$') return schema
  let field:Record<string,unknown> | undefined = schema
  for (const id of path.split('.')) field = Array.isArray(field?.properties) ? field.properties.find(item=>item.id === id)?.valueType : undefined
  return field
}

/** 只展开对象字段；段列表保留字段标识中的点和斜杠，不隐式展开数组。 */
export function metricSourceFields(schema:Record<string,unknown> | undefined, path:string[] = [], names:string[] = []):{path:string[];label:string;valueType:Record<string,unknown>;unit?:string}[] {
  if (!schema) return []
  const result:ReturnType<typeof metricSourceFields> = [{path,label:names.join(' / '),valueType:schema,unit:typeof schema.unit === 'string' ? schema.unit : undefined}]
  if (schema.type === 'object' && Array.isArray(schema.properties)) for (const field of schema.properties) {
    if (typeof field.id === 'string' && field.id) result.push(...metricSourceFields(field.valueType,[...path,field.id],[...names,String(field.name || field.id)]))
  }
  return result
}

export function metricSourceValue(value:unknown, path:readonly string[] = []):unknown {
  for (const field of path) value = value && typeof value === 'object' && !Array.isArray(value) && Object.prototype.hasOwnProperty.call(value,field) ? (value as Record<string,unknown>)[field] : undefined
  return value
}
