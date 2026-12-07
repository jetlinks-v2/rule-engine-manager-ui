<template>
  <dl class="configuration-settings" :class="{'is-compact':compact}"><div v-for="setting in visible" :key="setting.id"><dt>{{ setting.name }}</dt><dd>{{ valueText(setting) }}</dd></div><a-tooltip v-if="hidden.length" :title="hidden.map(setting=>`${setting.name}: ${valueText(setting)}`).join('；')"><span tabindex="0" class="configuration-settings__more">+{{ hidden.length }}</span></a-tooltip></dl>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { parameterValueText } from '../parameterPresentation'
import { metricMessages } from '../messages'
interface Setting {id:string;name:string;value:unknown}
const props=defineProps<{settings:Setting[];compact?:boolean}>()
const {t}=useI18n({useScope:'local',messages:metricMessages})
const visible=computed(()=>props.compact ? props.settings.slice(0,3) : props.settings)
const hidden=computed(()=>props.compact ? props.settings.slice(3) : [])
const valueText=(setting:Setting)=>parameterValueText({id:setting.id,name:setting.name,valueType:{type:typeof setting.value === 'boolean' ? 'boolean' : 'string'}},setting.value,t)
</script>
<style scoped>
.configuration-settings{margin:8px 0;font-size:13px}.configuration-settings>div{display:flex;align-items:baseline;gap:8px;line-height:1.65;min-width:0}.configuration-settings dt{color:var(--ink-3);flex:1}.configuration-settings dd{margin:0;overflow-wrap:anywhere;max-width:65%}.configuration-settings.is-compact{margin:0;font-size:12px}.is-compact>div{justify-content:flex-start}.is-compact dt{flex:none;max-width:70%}.configuration-settings__more{color:var(--accent);cursor:help}
</style>
