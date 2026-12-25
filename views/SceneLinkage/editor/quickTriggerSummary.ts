import { formatSceneDuration, type SceneMultiTriggerForm, type SceneLinkageForm } from '../utils'
import type { SceneRuleRecord } from './editorMode'
import { collectorNodeSummaryParts } from './actionNodeSummary'
import { timerNodeSummaryParts } from './timerNodeSummary'
import type { TimerCalendarTag } from '../../Scene/Save/components/Timer/useTimerCalendarTags'
import { deviceTriggerTargetParts } from './triggerNodeSummary'
import { localizedSummaryParts, summaryField, summaryPlainText, validSummaryParts, type SummaryPart, type SummaryTranslate } from './summaryParts'

export type QuickTriggerSummaryForm = Omit<SceneMultiTriggerForm, 'clientId'> & Pick<SceneLinkageForm, 'collector' | 'collectorOptions'>
type TriggerLabels = { calendarTags?: TimerCalendarTag[]; targetParts?: SummaryPart[]; target?: string; property?: string; event?: string; alarm?: string; alarmTarget?: string }

export function collectorTriggerSummaryParts(collector: SceneRuleRecord, options: SceneRuleRecord, t: SummaryTranslate, tags?: TimerCalendarTag[]): SummaryPart[] {
  const parts = collectorNodeSummaryParts(collector, options, t)
  return collector.timer ? [...timerNodeSummaryParts(collector.timer, tags), summaryPlainText('：'), ...parts] : parts
}

export function metricScopeText(metric: NonNullable<QuickTriggerSummaryForm['metric']>, t: SummaryTranslate) {
  const { scope, targetType, targetId, ownerType, ownerId, configId } = metric
  if (!targetType) return configId
  if (scope === 'type') return t('IotSceneLinkage.metric.allOfType', { type: targetType })
  if (scope === 'children' && ownerId) {
    return t('IotSceneLinkage.metric.childrenOf', { owner: [ownerType, ownerId].filter(Boolean).join(' / '), type: targetType })
  }
  return targetId && targetId !== '*' ? `${targetType} / ${targetId}` : configId
}


/** 快速模式的单触发卡片、多触发卡片和预览使用相同语句；外部可补充异步解析的资源名称。 */
export function quickTriggerSummaryParts(form: QuickTriggerSummaryForm, t: SummaryTranslate, labels: TriggerLabels = {}): SummaryPart[] {
  if (form.triggerKind === 'collector') {
    return collectorTriggerSummaryParts(form.collector || {}, form.collectorOptions || {}, t, labels.calendarTags)
  }
  const targetParts = labels.targetParts || deviceTriggerTargetParts(form, t, undefined, labels.target)
  const target = targetParts.map(part => part.text).join('')
  const hasValue = (value: unknown) => value !== undefined && value !== null && value !== ''
  const comparison = (left: SummaryPart[], name: string | undefined, value: unknown) => {
    const unary = name === 'isnull' || name === 'notnull'
    if (!unary && !hasValue(value)) return validSummaryParts(left)
    const term = t(`IotSceneLinkage.term.${name || 'eq'}`)
    const parts = localizedSummaryParts(t, 'IotSceneLinkage.sentence.comparison',
      { left: target, term, right: unary ? '' : value }, { left, term: [summaryPlainText(term)] })
    return parts.filter((part, index) => index < parts.length - 1 || part.text.trim())
  }
  if (!form.triggerKind) return []
  if (form.triggerKind === 'property' && form.termType === 'notnull') {
    return localizedSummaryParts(t, 'IotSceneLinkage.sentence.propertyReport',
      { target, property: labels.property || form.propertyName || form.propertyId }, { target: targetParts })
  }
  if (form.triggerKind === 'property') return comparison([...targetParts, summaryPlainText(t('IotSceneLinkage.summary.deviceThingModelConnector')),
    summaryField(labels.property || form.propertyName || form.propertyId)], form.termType, form.termValue)
  if (form.triggerKind === 'event') return comparison([...targetParts, summaryPlainText(t('IotSceneLinkage.summary.report')),
    summaryField(labels.event || form.eventName || form.eventId), summaryField(form.eventOutputName || form.eventOutputId)], form.eventTermType, form.eventTermValue)
  if (form.triggerKind === 'online' || form.triggerKind === 'offline') return [...targetParts, summaryPlainText(t(`IotSceneLinkage.summary.${form.triggerKind}`))]
  if (form.triggerKind === 'state') {
    if (form.deviceState === 'any') return localizedSummaryParts(t, 'IotSceneLinkage.summary.stateAny', { product: target }, { product: targetParts })
    const state = t(`IotSceneLinkage.stateCondition.${form.deviceState}`)
    return localizedSummaryParts(t, form.deviceStateTriggerMode === 'sustained' ? 'IotSceneLinkage.summary.stateSustained' : 'IotSceneLinkage.summary.state', { product: target, state, time: form.deviceStateSustainedTime }, { product: targetParts })
  }
  if (form.triggerKind === 'repeat') {
    const days = form.repeatCustomMode === 'weekly'
      ? (form.repeatWeekdays || []).map(day => t(`IotSceneLinkage.weekday.${['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'][day - 1]}`)).join('、')
      : (form.repeatMonthDays || []).map(day => t('IotSceneLinkage.monthDay', { day })).join('、')
    const repeat = form.repeatMode === 'custom' ? `${t(`IotSceneLinkage.repeat.${form.repeatCustomMode}`)} ${days}` : t(`IotSceneLinkage.repeat.${form.repeatMode}`)
    return validSummaryParts([summaryField(repeat), summaryPlainText(' '), summaryField(form.repeatTime)])
  }
  if (form.triggerKind === 'date') return validSummaryParts([summaryField(form.dateTime)])
  if (form.triggerKind === 'interval') return localizedSummaryParts(t, 'IotSceneLinkage.summary.interval', { time: form.interval, unit: t(`IotSceneLinkage.unit.${form.intervalUnit}`) })
  if (form.triggerKind === 'manual') return [summaryPlainText(t('IotSceneLinkage.summary.manual'))]
  if (form.triggerKind === 'alarm') {
    const alarm = form.alarm
    const options = alarm.options || {}
    const modes = alarm.modes || []
    const state = modes.length ? modes.map(mode => t(`IotSceneLinkage.alarmMode.${mode}`)).join('、') : t('IotSceneLinkage.detail.previewUnconfigured')
    const resource = alarm.sourceKind === 'visual-ai' || alarm.targetType === 'aiTaskMediaTarget'
      ? [options.sceneName, options.taskTargetName, options.deviceName].filter(Boolean).join(' · ')
      : options.deviceName || options.productName || labels.alarmTarget
    return validSummaryParts([...(resource ? [summaryField(resource), summaryPlainText(t('IotSceneLinkage.alarmPhrase.ofAlarm'))] : []), summaryField(labels.alarm || options.alarmConfigName || t('IotSceneLinkage.detail.previewUnconfigured')), summaryPlainText(' '), summaryField(state)])
  }
  if (form.triggerKind === 'metric') {
    return validSummaryParts([summaryField(form.metric?.name || t('IotSceneLinkage.detail.previewUnconfigured')),
      summaryPlainText(' · '), summaryField(form.metric?.label || t('IotSceneLinkage.metric.output')),
      ...(form.metric ? [summaryPlainText(' · '), summaryField(metricScopeText(form.metric, t))] : [])])
  }
  if (form.triggerKind === 'ai-event') {
    const event = form.aiEvent
    const cameras = (event.mediaTargets || []).map(item => item.name).filter(Boolean).join('、') || ((event.mediaTargets || []).length ? t('IotSceneLinkage.aiEvent.cameraCount', { count: event.mediaTargets?.length || 0 }) : t('IotSceneLinkage.aiEvent.allCameras'))
    const parts = validSummaryParts([summaryField(event.sceneName || event.sceneId), summaryField(event.taskTargetName || event.taskTarget), summaryPlainText(t('IotSceneLinkage.aiEvent.phrase.at')), summaryField(cameras), summaryPlainText(t('IotSceneLinkage.aiEvent.phrase.resultProduced'))])
    const rule = event.recognitionRule
    if (rule) parts.push(summaryField(t(rule.type === 'hits' ? 'IotSceneLinkage.aiEvent.rule.hitsPreview' : 'IotSceneLinkage.aiEvent.rule.missedPreview', { time: formatSceneDuration(t, rule.time), count: rule.type === 'hits' ? rule.threshold : undefined })))
    else if (event.condition) {
      const condition = event.condition
      const name = t(`IotSceneLinkage.aiEvent.condition.${condition.column}`)
      parts.push(summaryField(name), summaryPlainText(t(`IotSceneLinkage.term.${condition.termType || 'eq'}`)))
      if (condition.termType !== 'isnull' && condition.termType !== 'notnull') parts.push(summaryField(condition.value))
    }
    return validSummaryParts(parts)
  }
  return [summaryPlainText(t(`IotSceneLinkage.trigger.${form.triggerKind}`))]
}
