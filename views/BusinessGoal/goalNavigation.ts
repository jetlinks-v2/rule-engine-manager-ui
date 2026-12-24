import type { ObjectGoalNavigation } from '@jetlinks-web-core/types/object-presentation'
import type { ObjectReference } from '@jetlinks-web-core/object-capability/types'
import { useAuthStore } from '@jetlinks-web-core/store/auth'
import { messages } from './messages'

const code = 'rule-engine/BusinessGoal'

/** Only the owning application knows its menu, permissions and how to open the existing editor. */
export function goalNavigation(target: ObjectReference, locale: string, menu: {
  getMenu: (code: string) => unknown
  jumpPage: (code: string, options: { query: Record<string, string> }) => unknown
}): ObjectGoalNavigation {
  const auth = useAuthStore()
  const language = locale.split(/[-_]/)[0]
  const label = messages[language === 'en' || language === 'ja' ? language : 'zh'].dynamicGoals
  const enabled = () => !!menu.getMenu(code)
  const canSave = () => enabled() && auth.hasPermission(code + ':save')
  const canView = () => canSave() || (enabled() && auth.hasPermission(code + ':view'))
  async function visit(query: Record<string, string>, allowed: () => boolean) {
    if (!allowed() || await menu.jumpPage(code, { query })) throw new Error('Goal navigation unavailable')
  }
  return {
    label,
    get open() {
      return canView() ? (owner: ObjectReference) => visit({ goalId: owner.id }, canView) : undefined
    },
    get create() {
      return canSave() ? () => visit({ scopeType: target.type, scopeId: target.id }, canSave) : undefined
    },
  }
}
