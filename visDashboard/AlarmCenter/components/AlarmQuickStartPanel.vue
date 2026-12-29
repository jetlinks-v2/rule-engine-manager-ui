<template>
  <CloudEmpty v-if="!actions.length" :description="t('alarmDashboard.noQuickActions')" />
  <div v-else class="alarm-quick-grid" :style="gridStyle">
    <div v-for="action in actions" :key="action.key" class="alarm-quick-action" :class="{ 'is-disabled': action.disabled }">
      <button type="button" class="alarm-quick-navigation" :aria-label="t('alarmDashboard.action.' + action.key)"
        :disabled="action.disabled" @click="$emit('open', action.key)" />
      <span class="alarm-quick-icon" :class="'alarm-quick-icon-' + action.key" aria-hidden="true"><AIcon :type="action.icon" /></span>
      <span class="alarm-quick-copy">
        <strong><JEllipsis :tooltip="false">{{ t('alarmDashboard.action.' + action.key) }}</JEllipsis><span class="alarm-quick-help" @pointerdown.stop @mousedown.stop><DocumentHelp code="rule-engine/DashBoard" :help-key="`quickStart.${action.key}`" /></span></strong>
        <small><JEllipsis :tooltip="false">{{ t('alarmDashboard.actionDescription.' + action.key) }}</JEllipsis></small>
      </span>
      <RightOutlined class="alarm-quick-arrow" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { Ellipsis as JEllipsis } from '@jetlinks-web/components'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RightOutlined } from '@ant-design/icons-vue'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import type { AlarmQuickAction } from '../dashboard.types'
const props = defineProps<{ actions: AlarmQuickAction[] }>()
defineEmits<{ open: [key: string] }>()
const { t } = useI18n()
const gridStyle = computed(() => ({
  '--alarm-action-rows': Math.max(1, Math.ceil(props.actions.length / 2)),
  '--alarm-action-narrow-rows': Math.max(1, props.actions.length),
}))
</script>
<style scoped lang="less">
.alarm-quick-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: repeat(var(--alarm-action-rows), minmax(0, 1fr));
  gap: var(--space-3);
  height: 100%;
  min-height: 0;
}

.alarm-quick-action:last-child:nth-child(odd) {
  grid-column: 1 / -1;
}

.alarm-quick-action {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  white-space: normal;
  text-align: left;
  box-sizing: border-box;
  background-color: var(--shell-surface-subtle);
  border: 1px solid var(--shell-border);
  border-radius: var(--r-5);
  box-shadow: none;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out),
    box-shadow var(--duration-fast) var(--ease-out);
}

.alarm-quick-action:not(.is-disabled):hover {
  background-color: var(--shell-surface-solid);
  border-color: var(--shell-control-border-hover);
}

.alarm-quick-action:not(.is-disabled):has(.alarm-quick-navigation:active) {
  background-color: var(--shell-control-bg);
}

.alarm-quick-action:has(.alarm-quick-navigation:focus-visible) {
  border-color: var(--shell-input-focus-border);
  box-shadow: var(--shell-focus-ring);
}

.alarm-quick-action.is-disabled {
  color: var(--text-color-disabled);
  opacity: 0.6;
}

/* 导航铺满卡片，帮助为兄弟按钮；文本穿透点击，帮助独立接收事件。 */
.alarm-quick-navigation {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: inherit;
  background-color: transparent;
  box-shadow: none;
  appearance: none;
  cursor: pointer;
}

.alarm-quick-navigation:disabled {
  cursor: not-allowed;
}

.alarm-quick-navigation:focus-visible {
  outline: 2px solid var(--shell-input-focus-border);
  outline-offset: -2px;
}

@supports selector(:has(*)) {
  .alarm-quick-navigation:focus-visible {
    outline: none;
  }
}

.alarm-quick-icon,
.alarm-quick-copy,
.alarm-quick-arrow {
  position: relative;
  pointer-events: none;
}

.alarm-quick-help {
  display: inline-flex;
  flex: none;
  pointer-events: auto;
}

.alarm-quick-icon {
  display: grid;
  place-items: center;
  flex: 0 0 2.5rem;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: var(--r-4);
  font-size: var(--fs-18);
  box-sizing: border-box;
  background-color: var(--shell-surface-solid);
  border: 1px solid var(--shell-border);
  color: var(--shell-ink-2);
  transition:
    background-color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}

.alarm-quick-action:not(.is-disabled):hover .alarm-quick-icon {
  background-color: var(--shell-accent-sky-bg);
  border-color: color-mix(in srgb, var(--shell-accent-sky-ink) 24%, transparent);
  color: var(--shell-accent-sky-ink);
}

.alarm-quick-copy {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  justify-content: center;
  gap: var(--space-1);
}

strong {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  font-size: var(--fs-14);
  font-weight: 600;
  line-height: 1.4;
  color: var(--shell-ink-1);
  transition: color var(--duration-fast) var(--ease-out);
}

.alarm-quick-action:not(.is-disabled):hover strong {
  color: var(--shell-accent-sky-ink);
}

small {
  font-size: var(--fs-12);
  line-height: 1.5;
  color: var(--shell-ink-muted);
}

.alarm-quick-arrow {
  flex: none;
  color: var(--shell-ink-placeholder);
  font-size: var(--fs-12);
  transition:
    color var(--duration-fast) var(--ease-out),
    transform var(--duration-fast) var(--ease-out);
}

.alarm-quick-action:not(.is-disabled):hover .alarm-quick-arrow {
  color: var(--shell-accent-sky-ink);
  transform: translateX(2px);
}

@container alarm-widget (max-width: 480px) {
  .alarm-quick-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: repeat(var(--alarm-action-narrow-rows), minmax(0, 1fr));
    gap: var(--space-2);
  }

  .alarm-quick-action {
    padding: var(--space-2) var(--space-3);
    gap: var(--space-2);
    border-radius: var(--r-4);
  }

  .alarm-quick-icon {
    flex-basis: 2rem;
    width: 2rem;
    height: 2rem;
    border-radius: var(--r-3);
    font-size: var(--fs-16);
  }

  .alarm-quick-arrow {
    display: none;
  }
}
</style>
