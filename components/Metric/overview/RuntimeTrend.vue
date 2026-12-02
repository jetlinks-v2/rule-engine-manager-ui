<template><Echarts :option="option" :library="library" class="runtime-trend" /></template>
<script setup lang="ts">
import {LineChart,BarChart} from 'echarts/charts'
import {GridComponent,TooltipComponent,LegendComponent} from 'echarts/components'
import Echarts from '@jetlinks-web-core/components/Echarts'
import type {RuntimeResult} from './api'
import {useRuntimeTrend} from './useRuntimeTrend'
const props=defineProps<{data:RuntimeResult;latency?:boolean}>()
const library=[LineChart,BarChart,GridComponent,TooltipComponent,LegendComponent]
const option=useRuntimeTrend(props)
</script>
<style scoped>
.runtime-trend{height:148px}
</style>
