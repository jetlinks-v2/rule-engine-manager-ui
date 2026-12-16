<template>
  <div ref="marker" class="metric-panel__stream" role="status">
    <span v-if="state.loading"><a-spin size="small" /> {{ t('loadingMore') }}</span>
    <MetricRequestFailure v-else-if="state.error" :description="state.error"><template #action><a-button type="link" size="small" @click="emit('loadMore')">{{ t('retry') }}</a-button></template></MetricRequestFailure>
    <a-button v-else-if="state.hasMore" type="link" @click="emit('loadMore')">{{ t('loadMore') }}</a-button>
    <span v-else>{{ t('allLoaded') }}</span>
  </div>
</template>
<script setup lang="ts">
import MetricRequestFailure from './MetricRequestFailure.vue'
import { computed,ref,watch } from 'vue'
import { useIntersectionObserver } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { metricMessages } from './messages'
const props=defineProps<{viewport?:HTMLElement;state:{loading:boolean;hasMore:boolean;error?:string;count:number;blocked:boolean}}>()
const emit=defineEmits<{loadMore:[]}>()
const {t}=useI18n({useScope:'local',messages:metricMessages})
const marker=ref<HTMLElement>(),nearEnd=ref(false)
useIntersectionObserver(marker,([entry])=>{nearEnd.value=!!entry?.isIntersecting},{root:computed(()=>props.viewport),rootMargin:'160px'})
let loadedAt=-1
watch([nearEnd,()=>props.state.loading,()=>props.state.hasMore,()=>props.state.error,()=>props.state.blocked,()=>props.state.count],()=>{
  if(!props.state.count || props.state.blocked || props.state.error){loadedAt=-1;return}
  if(!nearEnd.value || !props.state.hasMore || props.state.loading || loadedAt===props.state.count)return
  loadedAt=props.state.count
  emit('loadMore')
},{flush:'post'})
</script>
<style scoped>
.metric-panel__stream{color:var(--ink-3);font-size:12px;text-align:center;padding-block:8px}.metric-panel__stream>span{display:inline-flex;align-items:center;gap:8px}
</style>
