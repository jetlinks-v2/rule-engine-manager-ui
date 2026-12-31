import { computed, onScopeDispose, ref } from 'vue'
import { useAuthStore } from '@jetlinks-web-core/store/auth'
import { useRulePermission } from '../../../hook/usePermission'
import { saveRule } from '../../../api/instance'
import { hasTemplateDeviceService, loadRuleTemplateNodes, ruleApiResult } from '../../../api/ruleTemplates'
import { buildTemplateFlow, validateTemplateParameters } from './buildFlow'
import { getRuleTemplate, missingTemplateNodes, requiresDeviceService, ruleTemplates, templateNodeLabel } from './catalog'
import { defaultTemplateParameters, type RuleTemplate, type TemplateInitialization, type TemplateParameters, type TemplateId, type Translate } from './types'

export interface CreatedTemplateRule { rule:Record<string,unknown> & {id:string}; initialization:TemplateInitialization }
export function useRuleTemplateCreation(t:Translate,locale:()=>string) {
  const available=ref(new Set<string>()),loading=ref(false),loadError=ref(false),creating=ref(false),error=ref(''),validationIssue=ref<string>()
  const permissionKey = useRulePermission()
  const auth = useAuthStore()
  const devices = ref(false)
  const templates = computed(() => ruleTemplates.filter(template => !missingComponents(template).length))
  let generation=0
  async function load() {
    const token=++generation
    loading.value=true;loadError.value=false
    const [nodes, deviceService] = await Promise.allSettled([loadRuleTemplateNodes(), hasTemplateDeviceService()])
    if (token !== generation) return
    available.value = nodes.status === 'fulfilled' ? nodes.value : new Set()
    devices.value = deviceService.status === 'fulfilled' && deviceService.value
    loadError.value = nodes.status === 'rejected' || deviceService.status === 'rejected'
    loading.value = false
  }
  function missingComponents(template: RuleTemplate, parameters?: TemplateParameters) {
    if (requiresDeviceService(template) && !devices.value) return [t('RuleTemplates.devices')]
    return missingTemplateNodes(template, available.value, parameters).map(type => templateNodeLabel(type, t))
  }
  function checkComponents(template: RuleTemplate, parameters?: TemplateParameters): boolean {
    const missing = missingComponents(template, parameters)
    if (!missing.length) return true
    error.value = t('RuleTemplates.missingNodes', { nodes: missing.join(', ') })
    return false
  }
  function validate(id:TemplateId,parameters:TemplateParameters):boolean {
    validationIssue.value=validateTemplateParameters(id,parameters)
    return !validationIssue.value
  }
  async function create(id:TemplateId,parameters:TemplateParameters,configureLater=false):Promise<CreatedTemplateRule|undefined> {
    if(creating.value)return
    // A parameter panel can remain open after its original menu authorization changes.
    if (!auth.hasPermission(`${permissionKey}:add`)) {
      error.value = t('ruleInstance.homeAgent.tool.create.noPermission')
      return
    }
    error.value=''
    validationIssue.value=undefined
    const template=getRuleTemplate(id)
    if(!template)return
    if(configureLater)parameters={...defaultTemplateParameters(),target:parameters.target}
    else if(!validate(id,parameters))return
    if(!checkComponents(template,parameters))return
    let draft:ReturnType<typeof buildTemplateFlow>
    try {draft=buildTemplateFlow(id,parameters,t,locale())}
    catch(cause){error.value=cause instanceof Error ? cause.message : t('RuleTemplates.required');return}
    creating.value=true
    try {
      const result=ruleApiResult(await saveRule(draft.payload))
      if(!result || typeof result!=='object' || !('id' in result) || typeof result.id!=='string' || !result.id)throw new Error('missing rule identity')
      return {rule:{...draft.payload,...result,id:result.id},initialization:draft.initialization}
    } catch {error.value=t('RuleTemplates.createFailed')}
    finally {creating.value=false}
  }
  onScopeDispose(()=>{generation++})
  return {available,templates,loading,loadError,creating,error,validationIssue,validate,checkComponents,load,create}
}
