import i18n from '@jetlinks-web-core/locales';

export const targetInputs = () => [
  { id: 'targetType', name: 'targetType', description: i18n.global.t('alarmDashboard.homeAgent.tool.targetType'), required: false, valueType: 'string' },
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
  { id: 'state', name: 'state', description: i18n.global.t('alarmDashboard.homeAgent.tool.records.state'), required: false, valueType: 'string' },
  { id: 'limit', name: 'limit', description: i18n.global.t('alarmDashboard.homeAgent.tool.records.limit'), required: false, valueType: 'number' },
  { id: 'timeColumn', name: 'timeColumn', description: i18n.global.t('alarmDashboard.homeAgent.tool.records.timeColumn'), required: false, valueType: 'string' },
  ...targetInputs(),
];
