import assert from 'node:assert/strict'
import test from 'node:test'
import { createMetricLoader } from './helpers/metricRuntime.mjs'
const {metricConfigurationFromQuery,metricConfigurationQuery,metricWorkspaceSelectionFromQuery,metricTaskQuery,metricNavigationKey}=createMetricLoader()('components/Metric/location.ts')
test('配置视图保留类型、列及原有结果上下文，支持刷新与返回',()=>{
  const query={metricOwnerType:'space',metricOwnerId:'S1',metricTask:'configuration'}
  const location={type:'space',view:'object',configurations:['application-1','application-2']}
  const result=metricConfigurationQuery(query,location)
  assert.deepEqual(metricConfigurationFromQuery(result),location)
  assert.equal(result.metricOwnerId,'S1');assert.equal(result.metricTask,'configuration')
})
test('默认结果与业务对象保持，旧配置深链接恢复同一业务类型',()=>{
  const legacy={metricTask:'configuration',metricConfigurationType:'device'}
  assert.deepEqual(metricWorkspaceSelectionFromQuery(legacy),{ownerType:'device',ownerId:''})
  const selection={ownerType:'device',ownerId:'A'}
  const query={metricOwnerType:'device',metricOwnerId:'A',metricConfigurationType:'space',metricConfigurationColumns:['old-space']}
  assert.deepEqual(metricConfigurationFromQuery(query),{type:'device',view:'configuration',configurations:[]})
  const result=metricTaskQuery(query,'configuration',selection)
  assert.equal(result.metricOwnerId,'A');assert.equal(result.metricConfigurationType,undefined)
  assert.equal(metricTaskQuery(result,'results',selection).metricTask,undefined)
  assert.deepEqual(metricWorkspaceSelectionFromQuery({metricConfigurationType:'device'}),{ownerType:'device',ownerId:''})
  assert.deepEqual(metricWorkspaceSelectionFromQuery({metricOwnerType:'device'}),{ownerType:'device',ownerId:''})
  const overview=metricConfigurationQuery({metricTask:'configuration'},{type:'device',view:'configuration',configurations:[]})
  assert.equal(metricWorkspaceSelectionFromQuery(overview),undefined,'overview filtering does not navigate to the device workspace')
})
test('配置列按服务端上限去重，非法查看方式回到配置目录',()=>{
  const value=metricConfigurationFromQuery({metricConfigurationView:'invalid',metricConfigurationColumns:['one','one',null,'','two','three','four','five','six','seven']})
  assert.equal(value.view,'configuration');assert.deepEqual(value.configurations,['one','two','three','four','five','six'])
})
test('旧模式和列记忆不触发离开检查，切换对象或业务类型才触发',()=>{
  const query={metricTask:'configuration',metricOwnerType:'device',metricOwnerId:'A'}
  assert.equal(metricNavigationKey(query),metricNavigationKey({...query,metricConfigurationColumns:['new'],metricConfigurationView:'object'}))
  assert.notEqual(metricNavigationKey(query),metricNavigationKey({...query,metricOwnerId:'B'}))
  assert.equal(metricNavigationKey(query),metricNavigationKey({...query,metricTask:undefined}))
  assert.notEqual(metricNavigationKey(query),metricNavigationKey({...query,metricOwnerType:'space'}))
})
