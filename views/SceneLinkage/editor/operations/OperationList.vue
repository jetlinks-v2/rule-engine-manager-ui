<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { operationText, type Operation } from './sequence'
defineProps<{ steps?: Operation[]; available: boolean; reliable: boolean; validForMillis?: number; issue?: { reason: string; index?: number; name?: string }; checking: boolean }>()
defineEmits<{ edit: [index: number]; remove: [index: number]; move: [index: number, by: number]; reliability: [checked: boolean]; validity: [seconds?: number | null] }>()
const { t } = useI18n()
</script>

<template>
  <a-alert v-if="!steps || !available" type="warning" show-icon :message="t('IotSceneLinkage.operations.unavailable')" />
  <ol v-if="steps" class="operation-list">
    <li v-for="(step, index) in steps" :key="index">
      <span class="operation-index">{{ index + 1 }}</span>
      <button type="button" class="operation-text" :disabled="!available" @click="$emit('edit', index)">
        {{ operationText(step, t) }}
      </button>
      <div v-if="available" class="operation-controls">
        <a-button v-if="steps.length > 1" type="text" :disabled="!index" :aria-label="t('IotSceneLinkage.operations.up')" @click="$emit('move', index, -1)"><AIcon type="ArrowUpOutlined" /></a-button>
        <a-button v-if="steps.length > 1" type="text" :disabled="index === steps.length - 1" :aria-label="t('IotSceneLinkage.operations.down')" @click="$emit('move', index, 1)"><AIcon type="ArrowDownOutlined" /></a-button>
        <a-button type="text" :aria-label="t('IotSceneLinkage.action.edit')" @click="$emit('edit', index)"><AIcon type="EditOutlined" /></a-button>
        <a-button type="text" danger :aria-label="t('IotSceneLinkage.action.delete')" @click="$emit('remove', index)"><AIcon type="DeleteOutlined" /></a-button>
      </div>
    </li>
  </ol>
  <section v-if="steps && (available || reliable)" class="operation-reliable">
    <a-checkbox :checked="reliable" :disabled="!available || (!reliable && !!issue)" @update:checked="$emit('reliability', $event)">
      {{ t('IotSceneLinkage.operations.reliable') }}
    </a-checkbox>
    <a-alert v-if="reliable && issue && !checking" show-icon type="warning"
      :message="t('IotSceneLinkage.operations.' + issue.reason, issue)"
      :description="t('IotSceneLinkage.operations.reliableUnavailable')" />
    <small v-else-if="issue">{{ t('IotSceneLinkage.operations.' + issue.reason, issue) }}</small>
    <small v-else>{{ t('IotSceneLinkage.operations.reliableHelp') }}</small>
    <label v-if="available && reliable" class="operation-validity">
      {{ t('IotSceneLinkage.operations.validity') }}
      <a-input-number :value="validForMillis === undefined ? null : validForMillis / 1000" :min="0.001" :precision="3"
        :placeholder="t('IotSceneLinkage.operations.noDeadline')" @update:value="$emit('validity', $event)" />
    </label>
    <small v-if="available && reliable">{{ t('IotSceneLinkage.operations.validityHelp') }}</small>
  </section>
</template>

<style scoped>
.operation-list { display: grid; gap: 8px; list-style: none; padding: 0; margin: 0; }
.operation-list li { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; border: 1px solid var(--jet-theme-border-color-1, #e4e7ec); border-radius: 6px; padding: 12px; }
.operation-index { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; color: var(--ant-color-primary); background: var(--ant-color-primary-bg); }
.operation-text { flex: 1 1 180px; text-align: start; min-width: 0; background: none; border: 0; cursor: pointer; overflow-wrap: anywhere; line-height: 1.7; }
.operation-text:hover { color: var(--ant-color-primary); }
.operation-controls { margin-inline-start: auto; }
.operation-controls :deep(.ant-btn) { padding: 0; width: 32px; }
.operation-reliable { display: grid; gap: 6px; margin-block: 12px; }
.operation-validity { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.operation-validity :deep(.ant-input-number) { width: 150px; }
.operation-reliable small { color: var(--ant-color-text-secondary, #667085); line-height: 1.6; }
</style>
