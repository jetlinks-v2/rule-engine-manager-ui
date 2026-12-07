import { createApp, defineComponent, h, ref } from 'vue'
import { createRouter, createWebHashHistory, RouterView } from 'vue-router'
import { createPinia } from 'pinia'
import Antd, { Button } from 'ant-design-vue'
import JetLinksComponents, { ConfigProvider } from '@jetlinks-web/components'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import componentsZhCN from '@jetlinks-web/components/es/locale/zh-CN'
import { setToken } from '@jetlinks-web/utils'
import { crateAxios } from '@jetlinks-web/core'
import i18n from '/__fixture/i18n.js'
import FullPage from '@jetlinks-web-core/layout/FullPage.vue'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import MetricBatchWorkspace from '@rule-engine-manager-ui/components/Metric/batch/MetricBatchWorkspace.vue'
import 'ant-design-vue/dist/reset.css'
import '@jetlinks-web-core/style.css'

setToken('metric-batch-fixture-token')
crateAxios({filter_url:['/'],code:200,codeKey:'status',requestOptions:()=>({baseURL:'/__api'}),
  handleResponse:response=>{if(response.data.success === false)throw new Error(response.data.message);return response.data},
})
const Page = defineComponent({setup(){
  const open = ref(true)
  return ()=>open.value ? h(JlDrawerShell,{open:true,fullscreen:true,hideHead:true},()=>h(MetricBatchWorkspace,{
    context:{ownerType:'device',ownerId:'batch-a',targetType:'device',targetId:'batch-a',label:'一号冷库',editable:true},
    provider:{ownerType:'device',label:'设备',icon:'DesktopOutlined',navigator:{}},onClose:()=>{open.value = false},
  })) : h(Button,{onClick:()=>{open.value = true}},()=> '批量配置')
}})
const router = createRouter({history:createWebHashHistory(),routes:[{path:'/',component:Page}]})
const app = createApp({render:()=>h(ConfigProvider,{locale:zhCN,componentsLocale:componentsZhCN},()=>h(RouterView))})
app.use(Antd).use(JetLinksComponents).use(createPinia()).use(router).use(i18n).component('FullPage',FullPage)
app.mount('#app')
