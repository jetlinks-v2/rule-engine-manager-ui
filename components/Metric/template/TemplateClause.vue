<template>
  <section class="template-clause" :class="{ 'is-stacked':stacked }">
    <AIcon v-if="icon" :type="icon" class="template-clause__icon" />
    <div class="template-clause__body"><div v-if="title || $slots.title" class="template-clause__title"><slot name="title">{{ title }}</slot></div><div class="template-clause__content"><slot /></div><small v-if="hint">{{ hint }}</small></div>
  </section>
</template>
<script setup lang="ts">
defineProps<{ icon?: string; title?: string; hint?: string; stacked?:boolean }>()
</script>
<style scoped lang="less">
.template-clause {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-3) 0;
}
.template-clause__icon {
  color: var(--text-color-secondary);
  margin-top: 0.3125rem;
}
.template-clause__body {
  min-width: 0;
  flex: 1;
}
.template-clause__title {
  display: block;
  margin-bottom: var(--space-2);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
}
.template-clause__content {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.template-clause__content > * {
  max-width: 100%;
}
.template-clause__body > small {
  display: block;
  color: var(--text-color-secondary);
  margin-top: var(--space-2);
}
.template-clause.is-stacked {
  display: grid;
  grid-template-columns: 1rem minmax(0, 1fr);
  align-items: center;
  gap: 0 var(--space-2);
  padding: 0;
  margin-bottom: var(--space-4);
}
.template-clause.is-stacked > .template-clause__icon {
  grid-column: 1;
  grid-row: 1;
  width: 1rem;
  margin: 0;
  font-size: var(--fs-14);
}
.template-clause.is-stacked > .template-clause__body {
  display: contents;
}
.template-clause.is-stacked > .template-clause__body > .template-clause__title {
  grid-column: 2;
  grid-row: 1;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 2rem;
  margin: 0;
  color: var(--text-color-secondary);
  font-size: var(--fs-13);
  font-weight: 500;
}
.template-clause.is-stacked > .template-clause__body > .template-clause__content {
  grid-column: 1/-1;
  display: block;
  margin-top: var(--space-2);
  min-width: 0;
}
.template-clause.is-stacked > .template-clause__body > small {
  grid-column: 1/-1;
  font-size: var(--fs-12);
  line-height: 1.6;
}
</style>
