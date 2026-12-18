<script setup lang="ts">
import { ObjectInputValue, ObjectReferenceSelect, RelationSelector } from '@jetlinks-web-core/components'
import { useI18n } from 'vue-i18n'
import ThingModelSelect from '../components/ThingModelSelect.vue'
import { toThingModelOptions } from '../thingModel'
import { acceptsReading } from './catalog'
import type { Operation, Reading } from './sequence'
import type { TriggerObject } from './service'
import { useOperationEditor } from './useOperationEditor'

const props = defineProps<{ initial?: Operation; target?: TriggerObject; reading?: Reading }>()
const emit = defineEmits<{ cancel: []; apply: [operation: Operation] }>()
const { t } = useI18n()
const { types, type, picking, pending, failed, loadTypes, target, pickTarget, options, draft, choose, active, valid, fields,
  origins, selection, subject, pickPath, loading, unavailable, refresh, changeField, setValue, useReading } = useOperationEditor(props)
</script>

<template>
  <a-modal open :width="560" :mask-closable="false" :title="t('IotSceneLinkage.operations.title')"
    :ok-button-props="{ disabled: !valid }" @cancel="emit('cancel')" @ok="valid && draft && emit('apply', draft)">
    <div class="operation-editor">
      <section>
        <h4>{{ t('IotSceneLinkage.operations.target') }}</h4>
        <div v-if="!picking && target" class="operation-target">
          <RelationSelector :value="selection" :options="origins" @change="pickPath" />
          <a-button type="link" @click="picking = true">{{ t('IotSceneLinkage.operations.changeRoot') }}</a-button>
        </div>
        <a-spin v-else-if="pending" />
        <a-button v-else-if="failed" type="link" @click="loadTypes">{{ t('IotSceneLinkage.action.retry') }}</a-button>
        <div v-else-if="types.length" class="operation-types">
          <a-button v-if="subject" type="link" @click="pickTarget(subject)">{{ subject.name }}</a-button>
          <a-select v-model:value="type" show-search option-filter-prop="label" :options="types"
            :placeholder="t('IotSceneLinkage.operations.category')" />
          <ObjectReferenceSelect v-if="type" :key="type" :reference="{ targetType: type }" required
            :label="t('IotSceneLinkage.operations.target')" @select="pickTarget" @cancel="target ? picking = false : emit('cancel')" />
        </div>
        <a-empty v-else :description="t('IotSceneLinkage.operations.emptyTargets')" />
      </section>
      <section v-if="target && !picking">
        <p v-if="target.related" class="operation-hint">{{ t('IotSceneLinkage.operations.uniqueTarget') }}</p>
        <a-spin v-if="loading" />
        <p v-else-if="unavailable" role="alert">{{ t(target.related ? 'IotSceneLinkage.operations.relationFailed' : 'IotSceneLinkage.message.metadataLoadFailed') }}
          <a-button type="link" @click="refresh">{{ t('IotSceneLinkage.action.retry') }}</a-button>
        </p>
        <a-empty v-else-if="!options.length" :description="t('IotSceneLinkage.operations.empty')" />
        <template v-else>
          <h4>{{ t('IotSceneLinkage.operations.action') }}</h4>
          <a-space wrap>
            <a-button v-for="item in options" :key="JSON.stringify([item.provider, item.capability])"
              :type="item === active ? 'primary' : 'default'" @click="choose(item)">{{ item.name }}</a-button>
          </a-space>
          <div v-if="draft && active" class="operation-inputs">
            <div v-for="(field, index) in fields" :key="field.key" class="operation-input">
              <ThingModelSelect v-if="field.nested" :model-value="field.input?.id" :options="toThingModelOptions(field.choices)"
                @change="changeField(index, $event)" />
              <strong v-else>{{ field.input?.name }}</strong>
              <template v-if="field.input && draft.args[index]">
                <a-button v-if="draft.args[index].reading" type="link" @click="setValue(draft.args[index], undefined)">
                  {{ t('IotSceneLinkage.operations.fixed') }}
                </a-button>
                <a-button v-else-if="reading && acceptsReading(field.input, reading)" type="link" @click="useReading(draft.args[index])">
                  {{ t('IotSceneLinkage.operations.use', { name: reading.name }) }}
                </a-button>
                <div class="operation-value">
                  <a-tag v-if="draft.args[index].reading" color="blue">{{ t('IotSceneLinkage.operations.current', { name: draft.args[index].reading?.name }) }}</a-tag>
                  <ObjectInputValue v-else :key="field.input.id" :field="field.input" :model-value="draft.args[index].value"
                    @update:model-value="setValue(draft!.args[index], $event)" />
                </div>
              </template>
            </div>
          </div>
          <p v-if="draft && !valid && initial" role="alert">{{ t('IotSceneLinkage.operations.check') }}</p>
        </template>
      </section>
    </div>
  </a-modal>
</template>

<style scoped>
.operation-editor, .operation-inputs, .operation-types { display: grid; gap: 16px; min-width: 0; grid-template-columns: minmax(0, 1fr); }
.operation-editor { padding-block: 12px; max-height: 62vh; overflow-y: auto; }
.operation-editor h4 { margin-bottom: 8px; font-weight: 500; }
.operation-target { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.operation-hint { color: var(--ant-color-text-secondary); font-size: 13px; }
.operation-inputs { margin-top: 16px; }
.operation-input { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; }
.operation-value { grid-column: 1 / -1; }
.operation-value :deep(.ant-input-number), .operation-value :deep(.ant-select) { width: 100%; }
@media (max-width: 540px) { .operation-input { grid-template-columns: minmax(0, 1fr); justify-items: start; } .operation-value { width: 100%; } }
</style>
