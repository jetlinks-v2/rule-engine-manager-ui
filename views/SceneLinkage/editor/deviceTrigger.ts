import type { SceneMultiTriggerForm } from '../utils'

type Trigger = Omit<SceneMultiTriggerForm, 'clientId'>

const kinds = {
  property: 'RiseOutlined', event: 'NotificationOutlined', online: 'LoginOutlined',
  offline: 'LogoutOutlined', state: 'SyncOutlined',
}
export type DeviceKind = keyof typeof kinds

export function isDeviceKind(value: unknown): value is DeviceKind {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(kinds, value)
}

export function deviceKinds(properties: number, events: number) {
  return (Object.keys(kinds) as DeviceKind[])
    .filter(kind => kind === 'property' ? properties : kind === 'event' ? events : true)
    .map(value => ({ value, icon: kinds[value] }))
}

export function resetDeviceFields(kind?: DeviceKind): Partial<Trigger> {
  return {
    ...(kind && { triggerKind: kind }), triggerReading: undefined,
    propertyId: undefined, propertyName: undefined, termType: 'eq', termValue: undefined,
    eventId: undefined, eventName: undefined, eventOutputId: undefined, eventOutputName: undefined,
    eventTermType: 'eq', eventTermValue: undefined,
  }
}
