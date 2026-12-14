import { notification } from 'ant-design-vue'
import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MetricContext } from './types'

/** 同一对象持续读取失败只提示一次，成功恢复或切换对象后重新提示。 */
export function useMetricReadNotification(context: () => MetricContext, readError: () => string | undefined, title: () => string) {
  const { t } = useI18n({ useScope: 'global' })
  watch([() => context().ownerType, () => context().ownerId, readError], ([type, id, failure], previous) => {
    if (!failure || (previous[2] && type === previous[0] && id === previous[1])) return
    notification.error({
      key: 'metric-result-read', placement: 'topRight', style: { zIndex: 1040 }, message: title(),
      description: /^timeout of \d+ms exceeded$/i.test(failure) ? t('comm.api.timeout') : failure,
    })
  }, { immediate: true })
}
