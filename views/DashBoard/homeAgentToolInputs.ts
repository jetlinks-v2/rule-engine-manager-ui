import i18n from '@jetlinks-web-core/locales';
import { domainAgentEnumValueType } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools';
import { ALARM_RECORD_STATE_FILTER, resolveAlarmRecordTargetType } from '../../agentCapabilities/alarmAnalysis/alarmData.service';
import { ALARM_RECORD_SOURCES } from '../../agentCapabilities/alarmAnalysis/constants';

export const recordStates = Object.values(ALARM_RECORD_STATE_FILTER);
export const recordTimeColumns = ['alarmTime', 'lastAlarmTime'];

export const targetInputs = () => [
  {
    id: 'targetType', name: 'targetType', required: false, valueType: 'string',
    description: i18n.global.t('alarmDashboard.homeAgent.tool.targetType', {
      types: ALARM_RECORD_SOURCES.map(source =>
        `${i18n.global.t(`VisionAlarmDataCapability.source.${source}`)}/${i18n.global.t(`AlarmGeneralAgent.values.source.${source}`)}=${resolveAlarmRecordTargetType(source)}`).join(', '),
    }),
  },
  { id: 'targetId', name: 'targetId', description: i18n.global.t('alarmDashboard.homeAgent.tool.targetId'), required: false, valueType: 'string' },
  { id: 'alarmConfigId', name: 'alarmConfigId', description: i18n.global.t('alarmDashboard.homeAgent.tool.alarmConfigId'), required: false, valueType: 'string' },
];

export const metricInputs = () => [
  { id: 'time', name: 'time', description: i18n.global.t('alarmDashboard.homeAgent.tool.timeRange.time'), required: false, valueType: 'string' },
  { id: 'format', name: 'format', description: i18n.global.t('alarmDashboard.homeAgent.tool.timeRange.format'), required: false, valueType: 'string' },
  { id: 'limit', name: 'limit', description: i18n.global.t('alarmDashboard.homeAgent.tool.limit'), required: false, valueType: 'number' },
  ...targetInputs(),
];

export const recordInputs = () => [
  ...targetInputs(),
  { id: 'state', name: 'state', description: i18n.global.t('alarmDashboard.homeAgent.tool.records.state'), required: false, valueType: domainAgentEnumValueType(recordStates) },
  { id: 'limit', name: 'limit', description: i18n.global.t('alarmDashboard.homeAgent.tool.records.limit'), required: false, valueType: 'number' },
  { id: 'timeColumn', name: 'timeColumn', description: i18n.global.t('alarmDashboard.homeAgent.tool.records.timeColumn'), required: false, valueType: domainAgentEnumValueType(recordTimeColumns) },
];
