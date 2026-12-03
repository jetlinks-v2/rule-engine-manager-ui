<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore, useMenuStore } from '@jetlinks-web-core/store'
import { useProjectRouter } from '@jetlinks-web-core/hooks'
import type { ObjectCatalogEntry } from '@jetlinks-web-core/api/relation-objects'
import { ObjectTypeIcon } from '@jetlinks-web-core/components'
import { catalogHelpMessages } from './catalogHelpMessages'
import { useCatalogReferences, type MetricCatalogSource } from './useCatalogReferences'

const props = defineProps<{ entry: ObjectCatalogEntry }>()
const source = computed<MetricCatalogSource>(() => {
  const binding = props.entry.queryBinding
  const reference = binding?.source as { templateKey?: string; metadataId?: string } | undefined
  return { templateKey: reference?.templateKey || props.entry.thingId,
    outputId: reference?.metadataId || '', name: (binding?.definition as { name?: string } | undefined)?.name
      || binding?.origin || props.entry.i18nName || props.entry.name || '' }
})
const { t } = useI18n({ useScope: 'local', messages: catalogHelpMessages })
const auth = useAuthStore()
const menu = useMenuStore()
const router = useProjectRouter()
const canViewDefinition = computed(() => !!menu.getMenu('rule-engine/MetricTemplate'))
const canViewConfigurations = computed(() => !!menu.getMenu('rule-engine/Metric'))
const canEdit = computed(() => auth.hasPermission('rule-engine/Metric:save'))
const { configurations, ownerNames, loading, error, hasMore, loaded, loadMore } = useCatalogReferences(() => source.value)
const definitionRoute = computed(() => router.resolveRoute({ path: '/rule-engine/metric-templates', query: { metricTemplateId: source.value.templateKey } }))
onMounted(() => { if (canViewConfigurations.value) void loadMore() })
</script>

<template>
  <section class="metric-catalog-source">
    <p class="metric-catalog-source__hint">{{ t('hint', { rules: t('rules') }) }}</p>
    <div v-if="canViewConfigurations" class="metric-catalog-source__references">
      <div class="metric-catalog-source__heading">{{ t('configurations') }}</div>
      <ul class="metric-catalog-source__configurations">
      <li v-for="configuration in configurations" :key="configuration.id" class="metric-catalog-source__configuration">
        <div class="metric-catalog-source__object">
          <ObjectTypeIcon :type-id="configuration.ownerType" class="metric-catalog-source__icon" />
          <div class="metric-catalog-source__name">
            <span>{{ ownerNames[JSON.stringify([configuration.ownerType, configuration.ownerId])] || t('ownerUnavailable') }}</span>
            <span v-if="configuration.name && configuration.name !== source.name" class="metric-catalog-source__hint">{{ configuration.name }}</span>
          </div>
        </div>
        <a-badge :status="configuration.state === 'enabled' ? 'success' : 'default'" :text="t(configuration.state)" />
        <router-link :to="router.resolveRoute({ path: '/rule-engine/metrics', query: {
          metricOwnerType: configuration.ownerType, metricOwnerId: configuration.ownerId,
          metricConfigId: configuration.id, metricOutputId: source.outputId,
        } })">{{ t(canEdit ? 'edit' : 'view') }}</router-link>
      </li>
      </ul>
      <p v-if="error" role="status" class="metric-catalog-source__hint">{{ t('failed') }} <a-button type="link" size="small" @click="loadMore">{{ t('retry') }}</a-button></p>
      <p v-else-if="loaded && !configurations.length" class="metric-catalog-source__hint">{{ t('empty') }}</p>
      <span v-if="loading" role="status" class="metric-catalog-source__hint">{{ t('loading') }}</span>
      <a-button v-else-if="hasMore && !error" type="link" size="small" @click="loadMore">{{ t('more') }}</a-button>
    </div>
    <router-link v-if="canViewDefinition" class="metric-catalog-source__definition" :to="definitionRoute">{{ t('definition') }}</router-link>
  </section>
</template>

<style scoped>
.metric-catalog-source { display: grid; gap: 12px; }
.metric-catalog-source__hint { color: var(--ant-color-text-secondary, #666); margin: 0; font-size: 12px; line-height: 1.6; }
.metric-catalog-source__definition { justify-self: start; }
.metric-catalog-source__references { display: grid; gap: 4px; }
.metric-catalog-source__heading { color: var(--ant-color-text-secondary, #666); font-size: 12px; }
.metric-catalog-source__configurations { list-style: none; padding: 0; margin: 0; }
.metric-catalog-source__configuration { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 12px; padding: 8px 0; }
.metric-catalog-source__object { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.metric-catalog-source__icon { color: var(--ant-color-text-secondary, #666); }
.metric-catalog-source__name { display: grid; min-width: 0; overflow-wrap: anywhere; }
.metric-catalog-source__configuration > a { white-space: nowrap; }
</style>
