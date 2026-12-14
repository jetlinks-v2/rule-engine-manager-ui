<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useSceneProcessProgress } from '../hooks/useSceneProcessProgress'

const props = defineProps<{ executionId: string }>()
const { t } = useI18n()
const { progress, busy, problem, reason, editing, canSubmit, refresh, cancel, recover } = useSceneProcessProgress(props.executionId)
</script>

<template>
  <div class="process-progress">
    <a-typography-text type="secondary" :copyable="{ text: executionId }">
      {{ t('IotSceneLinkage.operations.receipt', { id: executionId }) }}
    </a-typography-text>
    <div>
      <a-button type="link" size="small" :loading="busy" @click="refresh">
        {{ t(progress ? 'IotSceneLinkage.operations.refresh' : 'IotSceneLinkage.operations.viewResult') }}
      </a-button>
      <template v-if="progress">
        <strong>{{ t('IotSceneLinkage.operations.' + (progress.state === 'accepted' ? 'sourceAccepted' : progress.state)) }}</strong>
        <span v-if="progress.step && progress.state === 'failed'"> · {{ progress.step }}</span>
        <span v-if="progress.reason && progress.state === 'failed'"> · {{ progress.reason }}</span>
        <span v-if="progress.expired && ['attention', 'pending', 'failed'].includes(progress.state)"> · {{ t('IotSceneLinkage.operations.expired') }}</span>
        <a-button v-if="progress.canRedrive && !editing" type="link" size="small" :disabled="busy" @click="editing = true">
          {{ t('IotSceneLinkage.operations.recover') }}
        </a-button>
      </template>
    </div>
    <div v-if="editing" class="process-recovery">
      <a-textarea v-model:value="reason" :disabled="busy" :maxlength="512" :rows="2" :placeholder="t('IotSceneLinkage.operations.reason')" />
      <a-button size="small" :disabled="busy" @click="cancel">{{ t('IotSceneLinkage.action.cancel') }}</a-button>
      <a-button type="primary" size="small" :disabled="!canSubmit" :loading="busy" @click="recover">{{ t('IotSceneLinkage.operations.recover') }}</a-button>
    </div>
    <a-alert v-if="problem" show-icon type="warning" :message="t('IotSceneLinkage.operations.' + problem)" />
  </div>
</template>

<style scoped>
.process-progress { display: grid; gap: 4px; overflow-wrap: anywhere; }
.process-progress :deep(.ant-btn-link) { padding-inline-start: 0; }
.process-recovery { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
</style>
