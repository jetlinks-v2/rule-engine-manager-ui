import { confirmedPrefill } from '@jetlinks-web-core/layout/components/AiChat/confirmedPrefill'
import i18n from '@jetlinks-web-core/locales'
import { clientToolOutput, clientToolResult, defineClientTool } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import type { HomeAgentCapabilityContext } from '@jetlinks-web-core/layout/components/AiChat/homeAgentContracts'

const keys = ['name', 'targetType', 'level', 'description'] as const
type Field = typeof keys[number]
type Choice<T> = { value: T; label: string }
type Proposal = Partial<{ name: string; targetType: string; level: number; description: string }>
export type AlarmBasics = Required<Omit<Proposal, 'level'>> & { level: number | '' }

interface AlarmPrefillOptions {
  form: AlarmBasics
  targets: Choice<string>[]
  levels: Choice<number>[]
  edited: ReadonlySet<Field>
  isCurrent: (context: HomeAgentCapabilityContext) => boolean
}

const reject = (reason: 'unavailable' | 'invalid' | 'conflict') => clientToolResult.failure({
  code: 'alarm.prefill.' + reason,
  message: i18n.global.t('alarmPrefill.' + reason),
  failureDisposition: reason === 'invalid' ? 'request' : 'tool',
  recoveryAction: 'terminal',
  retryable: false,
})

const validText = (value: unknown, max: number) =>
  typeof value === 'string' && !!value.trim() && value.length <= max

/** Only the mounted new form owns these options and the lifetime of a confirmed proposal. */
export function createAlarmPrefillTool({ form, targets, levels, edited, isCurrent }: AlarmPrefillOptions) {
  const t = i18n.global.t
  const labels = {
    name: t('Base.index.021452-0'), targetType: t('Base.index.021452-2'),
    level: t('Base.index.021452-7'), description: t('Base.index.021452-8'),
  }
  const choices = (items: Choice<string | number>[]) => items.map(item => item.value + ' = ' + item.label).join(', ')
  const protectedField = (key: Field) => edited.has(key) || form[key] !== ''
  function preview(args: Proposal) {
    const fields = keys.filter(key => Object.hasOwn(args, key))
    if (!fields.length || fields.length !== Object.keys(args).length) return
    const lines: string[] = []
    for (const key of fields) {
      const value = args[key]
      const label = key === 'targetType' ? targets.find(item => item.value === value)?.label
        : key === 'level' ? levels.find(item => item.value === value)?.label
        : validText(value, key === 'name' ? 64 : 200) && value
      if (!label) return
      lines.push(labels[key] + ' · ' + JSON.stringify(label))
    }
    const content = [t('alarmPrefill.confirm'), ...lines].join('\n')
    return { fields, content }
  }

  return defineClientTool<Proposal, HomeAgentCapabilityContext, { status: 'prefilled'; fields: Field[]; saved: false }>({
    id: 'alarm_configuration_prefill',
    description: { text: t('alarmPrefill.description'), capabilities: ['alarm-configuration.prefill'] },
    presentation: { displayName: t('alarmPrefill.name') },
    inputs: [
      { id: 'name', description: labels.name, required: false, valueType: { type: 'string', minLength: 1, maxLength: 64 } },
      { id: 'targetType', description: labels.targetType + ' · ' + choices(targets), required: false, valueType: { type: 'enum', valueType: { type: 'string' }, elements: targets.map(item => ({ value: item.value, text: item.label })) } },
      { id: 'level', description: labels.level + ' · ' + choices(levels), required: false, valueType: 'int' },
      { id: 'description', description: labels.description, required: false, valueType: { type: 'string', minLength: 1, maxLength: 200 } },
    ],
    output: clientToolOutput.stateChange({
      name: 'alarm-form-prefill', shape: 'alarm.form.prefill', transition: 'MUTATION',
    }),
    owner: { module: 'rule-engine-manager-ui', group: 'alarm-configuration' },
    ...confirmedPrefill<Proposal>({
      title: t('alarmPrefill.name'), message: t('alarmPrefill.confirm'),
      okText: t('alarmPrefill.apply'), cancelText: t('Save.index.551009-1'), applied: t('alarmPrefill.applied'),
      isCurrent, preview, protectedField, reject,
      apply: proposal => { Object.assign(form, proposal) },
    }),
  })
}
