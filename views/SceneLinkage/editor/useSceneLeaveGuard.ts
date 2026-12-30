import { computed, onActivated, onDeactivated, onScopeDispose, ref } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { Modal } from 'ant-design-vue'
import { sceneDraftSnapshot } from './sceneDraftSnapshot'

/** 每次加载完成后记录基线；取消编辑并恢复原值时自动回到未修改状态。 */
export function useSceneDraftChanges(draft: () => unknown) {
  const baseline = ref<string>()
  const snapshot = computed(() => sceneDraftSnapshot(draft()))
  return {
    snapshot,
    dirty: computed(() => baseline.value !== undefined && snapshot.value !== baseline.value),
    markClean: () => { baseline.value = snapshot.value },
  }
}

/** 由路由统一拦截页内返回、取消、菜单和浏览器后退，避免同一次离开重复确认。 */
export function useSceneLeaveGuard(dirty: () => boolean, saving: () => boolean, t: (key: string) => string, saveChanges: () => Promise<boolean>, canSave: () => boolean) {
  let active = true
  let pending: { promise: Promise<boolean>; finish: (accepted: boolean) => void; dialog?: ReturnType<typeof Modal.confirm> } | undefined

  function confirmLeave(): boolean | Promise<boolean> {
    if (saving()) return false
    if (!dirty()) return true
    if (pending) return pending.promise
    let resolve!: (accepted: boolean) => void
    const promise = new Promise<boolean>(done => { resolve = done })
    const decision = { promise, finish: (accepted: boolean) => {
      if (pending !== decision) return
      pending = undefined
      resolve(accepted)
    }, dialog: undefined as ReturnType<typeof Modal.confirm> | undefined }
    pending = decision
    const offerSave = canSave()
    decision.dialog = Modal.confirm({
      content: t('IotSceneLinkage.confirm.leaveContent'),
      okText: t(offerSave ? 'IotSceneLinkage.confirm.saveChanges' : 'IotSceneLinkage.confirm.discardChanges'),
      cancelText: t(offerSave ? 'IotSceneLinkage.confirm.discardChanges' : 'IotSceneLinkage.action.cancel'),
      closable: true,
      maskClosable: false,
      zIndex: 1300,
      onOk: async () => {
        if (!offerSave) return decision.finish(true)
        if (!canSave()) return decision.finish(false)
        // 保存期间禁用其他退出入口；成功后继续原导航，失败则回到字段修正。
        decision.dialog?.update({ closable: false, keyboard: false, cancelButtonProps: { disabled: true } })
        try { decision.finish(await saveChanges()) }
        catch { decision.finish(false) }
      },
      // 只有明确点击“不保存”才能丢弃修改，关闭图标、取消和 Escape 均留在当前页。
      onCancel: (close?: (() => void) | { triggerCancel?: boolean }) => {
        if (typeof close === 'function') {
          close()
          decision.finish(offerSave)
        } else decision.finish(offerSave && !close?.triggerCancel)
      },
      afterClose: () => decision.finish(false),
    })
    return promise
  }

  onBeforeRouteLeave(confirmLeave)
  onBeforeRouteUpdate((to, from) => to.path === from.path && JSON.stringify(to.params) === JSON.stringify(from.params) || confirmLeave())
  onActivated(() => { active = true })
  onDeactivated(() => { active = false })
  function beforeUnload(event: BeforeUnloadEvent) {
    if (active && (dirty() || saving())) { event.preventDefault(); event.returnValue = '' }
  }
  window.addEventListener('beforeunload', beforeUnload)
  onScopeDispose(() => {
    window.removeEventListener('beforeunload', beforeUnload)
    const decision = pending
    decision?.finish(false)
    decision?.dialog?.destroy()
  })
  return { confirmLeave }
}
