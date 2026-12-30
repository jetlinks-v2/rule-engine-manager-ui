<template>
  <div class="metric-cards-loading" aria-busy="true">
    <div v-for="index in count" :key="index" class="metric-cards-loading__card" aria-hidden="true">
      <div class="metric-cards-loading__title">
        <SkeletonText :width="32" :height="32" />
        <SkeletonText width="42%" />
      </div>
      <SkeletonText width="32%" :height="12" />
      <MetricReadingSkeleton />
    </div>
  </div>
</template>

<script setup lang="ts">
import MetricReadingSkeleton from './MetricReadingSkeleton.vue'
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'

withDefaults(defineProps<{ count?: number }>(), { count: 6 })
</script>

<style scoped lang="less">
.metric-cards-loading {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);

  &__card {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-height: var(--metric-workspace-card-height);
    background: var(--bg);
    padding: var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--r-3);
  }

  &__title {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
}
@container (max-width: 640px) {
  .metric-cards-loading {
    grid-template-columns: minmax(0, 1fr);
  }
}
@container (min-width: 1300px) {
  .metric-cards-loading {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
