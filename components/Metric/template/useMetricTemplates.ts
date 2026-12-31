import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { metricApi } from '../api'
import { createUuid } from '../../../utils/uuid'
import { copy, errorText } from '../service'
import { configurationObject, configurationSnapshot, encodeConfiguration, type ConfigurationFormat } from './configurationText'
import type { ValueTranslate } from '../valueSemantics'
import { captureTemplateExample, exampleFacts, templateAuthoring } from './templateAuthoring'
import type { MetricApi, MetricCalculatorDescriptor, MetricAggregationDescriptor, MetricConfig, MetricSimulationRequest, MetricSimulationResponse, MetricTemplate, MetricTemplateCategory, MetricTemplateEntity, MetricTemplateStarter } from '../types'

const defaultTemplateVersion = '1'
const emptyTemplate = (withInput:boolean): MetricTemplate => ({
  id: '', version: defaultTemplateVersion, name: '', enabled: true, inputDefinitions: withInput ? [{id:'input1',presence:'required'}] : [], parameterDefinitions: [],
  parameters: {}, definitions: [], outputs: [], options: {}
})
export type TemplateIdentityErrors = {
  name?: 'templateNameRequired'
  id?: 'templateIdRequired' | 'templateIdInvalid'
  version?: 'templateVersionRequired' | 'templateVersionExists'
}
const templateIdPattern = /^[A-Za-z0-9_-]+$/
const identityText = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
const numericVersion = /^([vV]?)([0-9]+)$/
function nextTemplateVersion(current: string, versions: string[]): string {
  const prefix = numericVersion.exec(current)?.[1] || ''
  let max = 0n
  for (const version of [current, ...versions]) {
    const parts = numericVersion.exec(version)
    if (parts && parts[1] === prefix) {
      const number = BigInt(parts[2])
      if (number > max) max = number
    }
  }
  return `${prefix}${max + 1n}`
}
type TemplateRequestError = { isAxiosError?: boolean; response?: { data?: { message?: unknown; code?: string } } }
function templateActionError(cause: unknown, fallback: string): string {
  const requestError = cause as TemplateRequestError | undefined
  const message = requestError?.response?.data?.message
  if (typeof message === 'string' && message.trim()) return message
  if (requestError?.isAxiosError || requestError?.response) return fallback
  return cause instanceof Error && cause.message.trim() ? cause.message : fallback
}
export function useMetricTemplates(editable: Ref<boolean>, api: MetricApi = metricApi, t: ValueTranslate = key => key,
  notifyActionError: (description: string) => void = () => {}) {
  const entities = ref<MetricTemplateEntity[]>([])
  const categories = ref<MetricTemplateCategory[]>([])
  const discoveredStarters = ref<MetricTemplateStarter[]>([])
  const startersLoading = ref(false)
  const starterError = ref('')
  const categoriesLoading = ref(false)
  const categoryError = ref('')
  const calculators = ref<MetricCalculatorDescriptor[]>([])
  const calculatorError = ref('')
  const aggregations = ref<MetricAggregationDescriptor[]>([])
  const aggregationError = ref('')
  const selected = ref<MetricTemplateEntity>()
  const draft = ref<MetricTemplate>()
  const mode = ref<'form' | 'full'>('form')
  const format = ref<ConfigurationFormat>('yaml')
  const fullText = ref('')
  const simulationText = ref('')
  const keepExample = ref(false)
  const simulationResponse = ref<MetricSimulationResponse>()
  const simulationResults = computed(() => simulationResponse.value?.results || [])
  const loadError = ref('')
  const error = ref('')
  const simulationError = ref('')
  const loading = ref(false)
  const saving = ref(false)
  const simulating = ref(false)
  const savedText = ref<string>()
  const identityErrors = ref<TemplateIdentityErrors>({})
  // 创建新版本时也保留原模板标识；只对新标识应用新格式。
  let identityBaselineId: string | undefined
  watch(() => draft.value?.name, () => { delete identityErrors.value.name }, { flush: 'sync' })
  watch(() => draft.value?.id, () => {
    delete identityErrors.value.id
    if (identityErrors.value.version === 'templateVersionExists') delete identityErrors.value.version
  }, { flush: 'sync' })
  watch(() => draft.value?.version, () => { delete identityErrors.value.version }, { flush: 'sync' })
  function templateIdError(value: string): TemplateIdentityErrors['id'] {
    const id = identityText(value)
    if (!id) return 'templateIdRequired'
    if (value !== identityBaselineId && !templateIdPattern.test(id)) return 'templateIdInvalid'
  }
  function validateCommittedId() {
    if (!editable.value || saving.value || mode.value !== 'form' || selected.value?.released || !draft.value) return
    const issue = templateIdError(draft.value.id)
    if (issue) identityErrors.value.id = issue
    else delete identityErrors.value.id
  }
  function rejectIdentity(errors: TemplateIdentityErrors) {
    // 完整配置中实际编辑的是 YAML/JSON，不在未同步的页头字段上标错。
    if (mode.value === 'form') identityErrors.value = errors
    notifyActionError(Object.values(errors).map(key => t(key)).join(' · '))
  }
  const readOnly = computed(() => !editable.value)
  const hasChanges = computed(() => {
    if (!draft.value) return false
    try { return configurationSnapshot(prepared()) !== savedText.value }
    catch { return true }
  })
  let generation = 0
  let starterGeneration = 0
  let categoryGeneration = 0
  let calculatorGeneration = 0
  let aggregationGeneration = 0
  let simulationGeneration = 0
  let simulationRequest = 0
  // 规则或样本变化即作废旧结果，也截断已发出的试算响应。
  function invalidateSimulation() {
    simulationGeneration++
    simulationResponse.value = undefined
    simulationError.value = ''
  }
  watch([draft, fullText, simulationText, editable], invalidateSimulation, { deep: true, flush: 'sync' })
  async function load() {
    const token = ++generation
    loading.value = true
    loadError.value = ''
    try {
      // 分类目录需要完整集合，不能把一页数据当成全部场景。
      const result = await api.queryTemplates({ paging: false, sorts: [{ name: 'modifyTime', order: 'desc' }] })
      if (token === generation) entities.value = result.data
    } catch (cause) { if (token === generation) loadError.value = errorText(cause) }
    finally { if (token === generation) loading.value = false }
  }
  /** 目录只读且独立于用户草稿；失败清空发现结果，不能回落为过时内置代码。 */
  async function loadStarters() {
    const token = ++starterGeneration
    startersLoading.value = true
    starterError.value = ''
    try {
      const values = await api.templateStarters?.() || []
      if (token === starterGeneration) discoveredStarters.value = values
    } catch (cause) {
      if (token === starterGeneration) { discoveredStarters.value = []; starterError.value = errorText(cause) }
    } finally { if (token === starterGeneration) startersLoading.value = false }
  }
  /** 字典维护和语言切换后重新读取；失败不覆盖分类，更不重置编辑中的模板。 */
  async function loadCategories() {
    const token = ++categoryGeneration
    categoriesLoading.value = true
    categoryError.value = ''
    try {
      const values = await api.templateCategories()
      if (token === categoryGeneration) categories.value = values
    } catch (cause) { if (token === categoryGeneration) categoryError.value = errorText(cause) }
    finally { if (token === categoryGeneration) categoriesLoading.value = false }
  }
  /** 元数据失败不阻断模板读取；未知算法保持原声明，在高级模式中继续编辑。 */
  async function loadCalculators() {
    const token = ++calculatorGeneration
    calculatorError.value = ''
    try {
      const values = await api.calculators()
      if (token === calculatorGeneration) calculators.value = values
    } catch (cause) { if (token === calculatorGeneration) calculatorError.value = errorText(cause) }
  }
  async function loadAggregations() {
    const token = ++aggregationGeneration
    aggregationError.value = ''
    try {
      const values = await api.aggregations()
      if (token === aggregationGeneration) aggregations.value = values
    } catch (cause) { if (token === aggregationGeneration) aggregationError.value = errorText(cause) }
  }
  function open(entity?: MetricTemplateEntity, starter?: MetricTemplateStarter) {
    if (saving.value) return
    simulationGeneration++
    simulating.value = false
    selected.value = entity ? copy(entity) : undefined
    identityBaselineId = entity?.template.id
    // 默认输入只属于空白新建，不推断已存模板、业务起点或只读内容。
    draft.value = entity ? copy(entity.draft || entity.template) : starter ? { ...copy(starter.template), id: `${starter.template.id}-${createUuid().slice(0, 8)}` } : emptyTemplate(editable.value)
    if (!entity && starter) draft.value.options = { ...draft.value.options, ...(starter.groupId ? { category:starter.groupId } : {}), ...(starter.icon ? { icon:starter.icon } : {}) }
    if (!entity && starter && !templateAuthoring(draft.value).reference) {
      draft.value.options = { ...draft.value.options,authoring:{ ...templateAuthoring(draft.value),reference:{ id:starter.template.id,version:starter.template.version,
        name:starter.template.name,nameI18n:(starter.template.options?.i18nMessages as Record<string,Record<string,string>> | undefined)?.name,builtin:true,
        ...(starter.providerId ? {providerId:starter.providerId,providerName:starter.providerName} : {}) } } }
    }
    mode.value = 'form'
    error.value = ''
    identityErrors.value = {}
    simulationResponse.value = undefined
    simulationError.value = ''
    const template = draft.value
    const example = templateAuthoring(template).example
    const facts = starter?.simulation ? copy(starter.simulation) : exampleFacts(template,example)
    facts.configuration.templateId = template.id
    facts.configuration.templateVersion = template.version
    simulationText.value = encodeConfiguration(facts, format.value)
    keepExample.value = !!example || !!starter?.simulation && !!captureTemplateExample(template,facts)
    fullText.value = encodeConfiguration(prepared(), format.value)
    savedText.value = configurationSnapshot(prepared())
  }
  function prepared(): MetricTemplate {
    if (!draft.value) throw new Error(t('templateRequired'))
    if (mode.value === 'full') {
      const value = configurationObject(fullText.value, format.value, t('invalidObject'))
      // 仅检查可视编辑需要的容器结构；计算语义仍由服务端编译。
      const sections = { inputDefinitions:'inputs', parameterDefinitions:'parameters', definitions:'rules', outputs:'outputs' }
      for (const [key, section] of Object.entries(sections)) {
        const items = value[key]
        if (items !== undefined && (!Array.isArray(items) || items.some(item => !item || typeof item !== 'object' || Array.isArray(item)))) {
          throw new Error(t('templateConfigurationArray', { section:t(section), field:key }))
        }
      }
      if (value.parameters !== undefined && (!value.parameters || typeof value.parameters !== 'object' || Array.isArray(value.parameters))) throw new Error(t('templateConfigurationParameters'))
      const defaults: Record<string, unknown> = { id: '', version: '', name: '', inputDefinitions: [], parameterDefinitions: [], parameters: {}, definitions: [], outputs: [] }
      for (const key of Object.keys(defaults)) if (value[key] === undefined) value[key] = defaults[key]
      const result = value as unknown as MetricTemplate
      if (selected.value?.released && (result.id !== selected.value.template.id || result.version !== selected.value.template.version)) {
        throw new Error(t('publishedTemplateIdentityLocked'))
      }
      return result
    }
    return withAuthoring(copy(draft.value))
  }
  /** 开关与样本共享保存/脏状态；无效高级样本不能静默丢失。 */
  function withAuthoring(template:MetricTemplate):MetricTemplate {
    const authoring = { ...templateAuthoring(template) }
    if (keepExample.value) {
      const example = captureTemplateExample(template,configurationObject(simulationText.value,format.value))
      if (!example) throw new Error(t('completeSample'))
      authoring.example = example
    } else delete authoring.example
    if (Object.keys(authoring).length || template.options?.authoring) template.options = { ...template.options,authoring }
    return template
  }
  /** 关闭编辑会话同时作废迟到的试算反馈，首页列表及滚动容器保持不变。 */
  function close() {
    if (saving.value) return
    invalidateSimulation()
    simulating.value = false
    selected.value = undefined
    identityBaselineId = undefined
    draft.value = undefined
    fullText.value = ''
    error.value = ''
    identityErrors.value = {}
  }
  function switchMode(next: 'form' | 'full') {
    if (next === mode.value) return
    try {
      const previousExample = configurationSnapshot(templateAuthoring(draft.value!).example)
      draft.value = prepared()
      if (next === 'form' && previousExample !== configurationSnapshot(templateAuthoring(draft.value).example)) {
        const example = templateAuthoring(draft.value).example
        keepExample.value = !!example
        simulationText.value = encodeConfiguration(exampleFacts(draft.value, example), format.value)
      }
      fullText.value = encodeConfiguration(draft.value, format.value)
      mode.value = next
      identityErrors.value = {}
      error.value = ''
    } catch (cause) { error.value = errorText(cause) }
  }
  function switchFormat(next: ConfigurationFormat) {
    if (next === format.value) return
    try {
      const template = prepared()
      const facts = configurationObject(simulationText.value, format.value)
      fullText.value = encodeConfiguration(template, next)
      simulationText.value = encodeConfiguration(facts, next)
      draft.value = template
      format.value = next
      error.value = ''
    } catch (cause) { error.value = errorText(cause) }
  }
  function restoreSavedExample(template:MetricTemplate) {
    const example = templateAuthoring(template).example
    keepExample.value = !!example
    if (example) simulationText.value = encodeConfiguration(exampleFacts(template, example), format.value)
  }
  function listedVersions(templateId: string): string[] {
    return entities.value.filter(entity => entity.template.id === templateId).map(entity => entity.template.version)
  }
  async function save(): Promise<MetricTemplateEntity | undefined> {
    if (readOnly.value || saving.value) return
    saving.value = true
    error.value = ''
    identityErrors.value = {}
    try {
      const template = prepared()
      const errors: TemplateIdentityErrors = {}
      const current = selected.value
      const name = typeof template.name === 'string' ? template.name.trim() : ''
      const id = identityText(template.id)
      const version = identityText(template.version)
      const unchangedId = template.id === identityBaselineId
      if (!name) errors.name = 'templateNameRequired'
      const idError = templateIdError(template.id)
      if (idError) errors.id = idError
      if (!version) errors.version = 'templateVersionRequired'
      if (Object.keys(errors).length) {
        rejectIdentity(errors)
        return
      }

      template.name = name
      // 不改写历史标识；但新值及 YAML 中未加引号的数字版本统一为字符串。
      template.id = unchangedId ? template.id : id
      template.version = template.version === current?.template.version ? template.version : version
      const matches = (item: MetricTemplateEntity) =>
        item.template.id === template.id && item.template.version === template.version
      const sameTarget = current && matches(current)
      if (current?.released && !sameTarget) throw new Error(t('publishedTemplateIdentityLocked'))
      // 标识和版本共同确定保存目标。新建、复制和改名都不能覆盖目录中的另一份草稿。
      if (entities.value.some(item => item.id !== current?.id && matches(item))) {
        rejectIdentity({ version: 'templateVersionExists' })
        return
      }
      const entity = await api.saveTemplate(template, sameTarget ? current.editRevision : undefined)
      selected.value = entity
      identityBaselineId = entity.template.id
      draft.value = copy(entity.draft || entity.template)
      restoreSavedExample(draft.value)
      fullText.value = encodeConfiguration(draft.value, format.value)
      savedText.value = configurationSnapshot(draft.value)
      await load()
      return entity
    } catch (cause) { notifyActionError(templateActionError(cause, t('saveFailed'))) }
    finally { saving.value = false }
  }
  async function release(): Promise<boolean> {
    if (readOnly.value || saving.value) return false
    const entity = await save()
    if (!entity || readOnly.value) return false
    saving.value = true
    try {
      const published = await api.releaseTemplate(entity.id, entity.editRevision)
      selected.value = published || { ...entity, released: true, draft: null }
      draft.value = copy(selected.value.template)
      restoreSavedExample(draft.value)
      fullText.value = encodeConfiguration(draft.value, format.value)
      savedText.value = configurationSnapshot(draft.value)
      await load()
      return true
    } catch (cause) { notifyActionError(templateActionError(cause, t('templateReleaseFailed'))); return false }
    finally { saving.value = false }
  }
  function newVersion() {
    if (!selected.value || !editable.value || saving.value) return
    try {
      const template = prepared()
      template.version = nextTemplateVersion(template.version, listedVersions(template.id))
      open({ ...selected.value, template, draft: null, released: false })
      selected.value = undefined
      // 复制的内容可能包含上一版本的本地修改，新版本首次保存前没有已保存的快照。
      savedText.value = undefined
    } catch (cause) { error.value = errorText(cause) }
  }
  function manageTarget(id?: string) {
    if (!id || readOnly.value || saving.value) return
    return selected.value?.id === id ? selected.value : entities.value.find(entity => entity.id === id)
  }
  async function setAvailable(available: boolean, id = selected.value?.id) {
    const entity = manageTarget(id)
    if (!entity?.released) return
    saving.value = true
    error.value = ''
    try {
      await api.setAvailable(entity.id, available)
      if (selected.value?.id === entity.id) selected.value.available = available
      entities.value = entities.value.map(item => item.id === entity.id ? { ...item, available } : item)
      await load()
    } catch (cause) {
      if (selected.value?.id === entity.id) error.value = errorText(cause)
      else notifyActionError(templateActionError(cause, t('saveFailed')))
    }
    finally { saving.value = false }
  }
  /** 列表和编辑页共用删除；只关闭被删除模板的编辑会话。 */
  async function removeEntity(id: string) {
    // 是否允许删除以服务端的完整引用检查为准。
    await api.removeTemplate(id)
    if (selected.value?.id === id) {
      selected.value = undefined
      draft.value = undefined
      invalidateSimulation()
    }
    entities.value = entities.value.filter(entity => entity.id !== id)
    await load()
  }
  async function removeDraft(id = selected.value?.id): Promise<boolean> {
    const entity = manageTarget(id)
    if (!entity || entity.released) return false
    saving.value = true
    error.value = ''
    try { await removeEntity(entity.id); return true }
    catch (cause) {
      if (selected.value?.id === entity.id) error.value = errorText(cause)
      else notifyActionError(templateActionError(cause, t('deleteFailed')))
      return false
    }
    finally { saving.value = false }
  }
  async function removePublishedVersion(id: string): Promise<boolean> {
    if (!manageTarget(id)?.released) return false
    saving.value = true
    error.value = ''
    try { await removeEntity(id); return true }
    catch (cause) {
      const code = (cause as TemplateRequestError | undefined)?.response?.data?.code
      notifyActionError(code === 'error.metric_template_referenced'
        ? t('templateDeleteReferenced') : templateActionError(cause, t('deleteFailed')))
      return false
    } finally { saving.value = false }
  }
  async function discardDraft() {
    if (readOnly.value || saving.value || !selected.value?.draft) return
    saving.value = true
    error.value = ''
    try {
      const entity = await api.discardTemplateDraft(selected.value.id, selected.value.editRevision || 0)
      selected.value = entity
      draft.value = copy(entity.template)
      const example = templateAuthoring(draft.value).example
      keepExample.value = !!example
      simulationText.value = encodeConfiguration(exampleFacts(draft.value,example),format.value)
      fullText.value = encodeConfiguration(draft.value, format.value)
      savedText.value = configurationSnapshot(draft.value)
      await load()
    } catch (cause) { error.value = errorText(cause) }
    finally { saving.value = false }
  }
  async function simulate() {
    if (!editable.value) return
    const token = ++simulationGeneration
    const request = ++simulationRequest
    simulating.value = true
    simulationError.value = ''
    simulationResponse.value = undefined
    try {
      const facts = configurationObject(simulationText.value, format.value)
      const template = prepared()
      // 试算直接执行随请求提交的模板。仅在请求副本中补齐缺失身份，不写回草稿或样本。
      const templateId = identityText(template.id) ? String(template.id) : `simulation-${createUuid()}`
      const templateVersion = identityText(template.version) ? String(template.version) : defaultTemplateVersion
      template.id = templateId
      template.version = templateVersion
      // 编辑参考资料不随每轮试算传输，也不参与执行。
      if (template.options) delete template.options.authoring
      const response = await api.simulate({ ...facts, template, configuration: { ...(facts.configuration as MetricConfig), templateId, templateVersion }, includeIntermediate: true, includeRecords: true } as unknown as MetricSimulationRequest)
      if (token === simulationGeneration) {
        simulationResponse.value = response
        simulationError.value = response.error || ''
      }
    } catch (cause) { if (token === simulationGeneration) simulationError.value = errorText(cause) }
    finally { if (request === simulationRequest) simulating.value = false }
  }
  onScopeDispose(() => { generation++; categoryGeneration++; simulationGeneration++; calculatorGeneration++; aggregationGeneration++; starterGeneration++ })
  return { discoveredStarters, startersLoading, starterError, loadStarters, categories, categoriesLoading, categoryError, loadCategories, calculators, calculatorError, loadCalculators, aggregations, aggregationError, loadAggregations, entities, selected, draft, mode, format, fullText, simulationText, keepExample,
    simulationResults, simulationResponse, loadError, error, simulationError, loading, saving, simulating, readOnly, hasChanges, identityErrors, validateCommittedId,
    load, open, close, switchMode, switchFormat, save, release, newVersion, setAvailable, removeDraft, removePublishedVersion, discardDraft, simulate, invalidateSimulation }
}
