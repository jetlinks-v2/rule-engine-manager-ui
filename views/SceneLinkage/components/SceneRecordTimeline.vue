<template>
  <JlDrawerShell
    :open="open"
    :width="760"
    icon="HistoryOutlined"
    :title="$t('IotSceneLinkage.title.records')"
    :sub="scene.name"
    @update:open="emit('update:open', $event)"
  >
    <section class="scene-record-timeline">
      <div class="scene-record-timeline__filter">
        <span>{{ $t('IotSceneLinkage.form.timeRange') }}</span>
        <a-range-picker
          show-time
          :allow-clear="false"
          :value="range"
          @change="onRangeChange"
        />
      </div>
      <a-spin :spinning="state.loading && !state.records.length">
        <a-result
          v-if="state.loadError && !state.records.length"
          status="error"
          :title="$t('IotSceneLinkage.record.loadFailed')"
        >
          <template #extra>
            <a-button type="primary" @click="emit('retry')">{{ $t('IotSceneLinkage.action.retry') }}</a-button>
          </template>
        </a-result>
        <CloudEmpty
          v-else-if="!state.records.length"
          :description="$t('IotSceneLinkage.record.empty')"
        />
        <template v-else>
          <article
            v-for="record in state.records"
            :key="record.id"
            class="scene-record-timeline__card"
            :class="{ 'scene-record-timeline__card--expanded': state.expandedContextId === record.contextId }"
          >
            <header class="scene-record-timeline__card-header">
              <div class="scene-record-timeline__card-meta">
                <j-badge-status
                  :status="recordState(record).status"
                  :text="$t(recordState(record).text)"
                />
                <time>{{ formatSceneExecutionTime(record.createTime) }}</time>
                <span class="scene-record-timeline__card-summary">{{ formatAction(record.action) }}</span>
                <span v-if="record.useNanos != null" class="scene-record-timeline__duration">
                  {{ $t('IotSceneLinkage.record.duration', { duration: formatSceneExecutionDuration(record.useNanos) }) }}
                </span>
              </div>
              <a-button
                type="link"
                :disabled="!record.contextId"
                @click="emit('toggle-record', record)"
              >
                {{ state.expandedContextId === record.contextId ? $t('IotSceneLinkage.action.collapse') : $t('IotSceneLinkage.action.viewDetail') }}
              </a-button>
            </header>

            <section v-if="state.expandedContextId === record.contextId" class="scene-record-timeline__details">
              <a-spin :spinning="state.detailLoading">
                <a-result
                  v-if="state.detailError"
                  status="error"
                  :title="$t('IotSceneLinkage.record.loadFailed')"
                >
                  <template #extra>
                    <a-button type="link" @click="emit('retry-detail')">{{ $t('IotSceneLinkage.action.retry') }}</a-button>
                  </template>
                </a-result>
                <CloudEmpty
                  v-else-if="!state.detailLoading && !state.detailRecords.length"
                  :description="$t('IotSceneLinkage.record.empty')"
                />
                <div v-else class="scene-record-timeline__nodes">
                  <section v-for="detail in state.detailRecords" :key="detail.id" class="scene-record-timeline__node">
                    <i :class="'scene-record-timeline__dot--' + recordState(detail).status" />
                    <div>
                      <header>
                        <b>{{ isProcessRecord(detail) ? $t('IotSceneLinkage.operations.title') : detail.nodeName || formatAction(detail.action) }}</b>
                        <small>{{ formatSceneExecutionTime(detail.createTime || detail.timestamp) }}</small>
                        <j-badge-status
                          :status="recordState(detail).status"
                          :text="$t(recordState(detail).text)"
                        />
                        <a-button
                          v-if="detail.hasError && detail.errorDetail"
                          type="link"
                          size="small"
                          :aria-expanded="expandedErrorIds.has(detail.id)"
                          @click="toggleErrorLog(detail.id)"
                        >
                          {{ expandedErrorIds.has(detail.id) ? $t('IotSceneLinkage.action.hideErrorLog') : $t('IotSceneLinkage.action.viewErrorLog') }}
                        </a-button>
                      </header>
                      <div
                        v-if="detail.hasError && detail.errorDetail && expandedErrorIds.has(detail.id)"
                        class="scene-record-timeline__error-log"
                      >
                        <CodeBlock variant="light" :content="detail.errorDetail" />
                      </div>
                    </div>
                  </section>
                  <a-button
                    v-if="state.detailRecords.some(canRefreshResult)"
                    type="link"
                    size="small"
                    :disabled="state.detailLoading"
                    @click="emit('retry-detail')"
                  >{{ $t('IotSceneLinkage.operations.refreshResult') }}</a-button>
                </div>
              </a-spin>
            </section>
          </article>
          <div v-if="state.records.length < state.total" class="scene-record-timeline__more">
            <a-button :loading="state.loading" @click="state.loadError ? emit('retry') : emit('load-more')">
              {{ state.loadError ? $t('IotSceneLinkage.action.retry') : $t('IotSceneLinkage.action.loadMore') }}
            </a-button>
          </div>
        </template>
      </a-spin>
    </section>
  </JlDrawerShell>
</template>

<script setup lang="ts">
import { ref, watch, type PropType } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
import { useI18n } from 'vue-i18n'
import { canRefreshResult, formatSceneExecutionDuration, formatSceneExecutionTime, isProcessRecord, recordState, type SceneExecutionRecord, type SceneExecutionRecordRange, type SceneExecutionRecordState } from '../hooks/useSceneExecutionRecords'
import { enumText } from '../utils'

interface SceneInfo {
  id: string
  name?: string
}

const props = defineProps({
  open: {
    type: Boolean,
    required: true,
  },
  scene: {
    type: Object as PropType<SceneInfo>,
    required: true,
  },
  state: {
    type: Object as PropType<SceneExecutionRecordState>,
    required: true,
  },
  range: {
    type: Array as unknown as PropType<SceneExecutionRecordRange>,
    required: true,
  },
})

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
  (event: 'toggle-record', record: SceneExecutionRecord): void
  (event: 'load-more'): void
  (event: 'retry'): void
  (event: 'retry-detail'): void
  (event: 'range', value: SceneExecutionRecordRange): void
}>()

const { t: $t } = useI18n()
const expandedErrorIds = ref(new Set<string>())

watch([() => props.open, () => props.scene.id, () => props.state.expandedContextId], () => {
  expandedErrorIds.value.clear()
})

function toggleErrorLog(id: string) {
  const expanded = expandedErrorIds.value
  if (!expanded.delete(id)) expanded.add(id)
}

function formatAction(value: SceneExecutionRecord['action']) {
  if ((typeof value === 'string' ? value : value?.value) === 'execute') return $t('IotSceneLinkage.action.execute')
  return enumText(value, $t('IotSceneLinkage.action.execute'))
}

function onRangeChange(value: [Dayjs, Dayjs] | [string, string] | null) {
  if (!value) return
  emit('range', [dayjs(value[0]), dayjs(value[1])])
}
</script>

<style scoped>
.scene-record-timeline {
  display: grid;
  gap: var(--space-3);
}

.scene-record-timeline__filter {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.scene-record-timeline__filter > span {
  color: var(--ant-color-text-secondary);
}

.scene-record-timeline__card {
  padding: var(--space-3) var(--space-4);
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: var(--r-2);
}

.scene-record-timeline__card--expanded {
  border-color: var(--ant-color-primary);
}

.scene-record-timeline__card-header {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
  min-height: 2rem;
}

.scene-record-timeline__card-header > .ant-btn {
  margin-left: auto;
}

.scene-record-timeline__card-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
}

.scene-record-timeline__card-meta time,
.scene-record-timeline__node small,
.scene-record-timeline__duration {
  color: var(--ant-color-text-tertiary);
  font-size: var(--fs-12);
}

.scene-record-timeline__card-summary {
  flex: 0 0 4.5rem;
  max-width: 4.5rem;
  overflow: hidden;
  color: var(--ant-color-text-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scene-record-timeline__card-meta > .scene-record-timeline__duration {
  flex: 0 0 5rem;
}

.scene-record-timeline__details {
  padding-top: 18px;
  margin-top: 16px;
  border-top: 1px solid #f0f0f0;
}

.scene-record-timeline__nodes {
  display: grid;
  gap: 14px;
}

.scene-record-timeline__node {
  position: relative;
  display: flex;
  gap: 14px;
}

.scene-record-timeline__node:not(:last-child)::before {
  position: absolute;
  top: 18px;
  bottom: -14px;
  left: 8px;
  border-left: 1px solid #e5e6eb;
  content: '';
}

.scene-record-timeline__node > i {
  z-index: 1;
  flex: none;
  width: 16px;
  height: 16px;
  background: #00b578;
  border-radius: 50%;
  box-shadow: 0 0 0 4px #e8ffea;
}

.scene-record-timeline__node > i.scene-record-timeline__dot--default {
  background: var(--ant-color-text-tertiary);
  box-shadow: 0 0 0 4px var(--ant-color-fill-quaternary);
}
.scene-record-timeline__node > i.scene-record-timeline__dot--warning { background: var(--ant-color-warning); }
.scene-record-timeline__node > i.scene-record-timeline__dot--processing { background: var(--ant-color-primary); }
.scene-record-timeline__node > i.scene-record-timeline__dot--error {
  background: #f53f3f;
  box-shadow: 0 0 0 4px #ffece8;
}

.scene-record-timeline__node > div {
  display: grid;
  flex: 1;
  gap: 6px;
  min-width: 0;
}

.scene-record-timeline__node header {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.scene-record-timeline__error-log {
  min-width: 0;
  max-height: 15rem;
  overflow: auto;
}

.scene-record-timeline__more {
  padding-top: var(--space-1);
  text-align: center;
}

@media (max-width: 640px) {
  .scene-record-timeline__card-summary {
    max-width: 100%;
  }
}
</style>
