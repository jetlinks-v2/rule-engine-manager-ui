<template>
  <ul class="overview-rows">
    <li v-for="(row, index) in rows.slice(0, previewSize)" :key="index">
      <slot :row="row" :index="index" :close="close" />
    </li>
  </ul>
  <footer>
    <span>{{ t('returnedRows', { count: rows.length }) }}</span>
    <a-button v-if="rows.length > previewSize" type="link" size="small" aria-haspopup="dialog" @click="open = true">
      {{ t('showAllRows') }} <AIcon type="ArrowRightOutlined" />
    </a-button>
  </footer>
  <JlDrawerShell v-if="rows.length > previewSize" v-model:open="open" :title="title" :width="600">
    <ul v-if="open" class="overview-rows">
      <li v-for="(row, index) in rows" :key="index"><slot :row="row" :index="index" :close="close" /></li>
    </ul>
  </JlDrawerShell>
</template>
<script setup lang="ts" generic="T">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import { runtimeMessages } from './runtimeMessages'

defineProps<{ title: string; rows: T[]; previewSize: number }>()
const { t } = useI18n({ useScope: 'local', messages: runtimeMessages })
const open = ref(false)
function close() { open.value = false }
</script>
<style scoped lang="less">
.overview-rows {
  list-style: none;
  padding: 0;
  margin: 0;
  li { border-top: 1px solid var(--line); }
}
footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: auto;
  min-height: 40px;
  border-top: 1px solid var(--line);
  font-size: var(--fs-13);
  color: var(--text-color-secondary);
}
</style>
