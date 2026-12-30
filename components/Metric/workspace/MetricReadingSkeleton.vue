<template>
  <div class="metric-reading-loading" aria-hidden="true">
    <SkeletonText width="28%" :height="26" />
    <SkeletonText width="100%" :height="72" />
    <SkeletonText :width="108" :height="12" />
  </div>
</template>
<script setup lang="ts">
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
</script>
<style scoped lang="less">
.metric-reading-loading {
  display: flex;
  flex-direction: column;
  width: 100%;
  gap: var(--space-3);
  padding-top: var(--space-2);
}
</style>
