<template>
    <j-page-container>
        <a-card>
            <a-tabs :activeKey="activeKey" @change="changeTabs">
                <a-tab-pane key="1" :tab="$t('Save.index.021441-0')">
                    <Base v-if="activeKey === '1'" ref="baseRef" @change="typeChange" />
                </a-tab-pane>
                <a-tab-pane key="2" :tab="$t('Save.index.021441-1')">
                    <Scene v-if="route.name === routeName && currentId()" :key="currentId()" />
                </a-tab-pane>
                <a-tab-pane key="3" :tab="$t('Save.index.021441-2')" v-if="permissionStore.hasPermission(`${alarmLogPermissionKey}:view`)">
                    <Log v-if="activeKey === '3'" :type="type" />
                </a-tab-pane>
            </a-tabs>
        </a-card>
    </j-page-container>
</template>

<script lang="ts" setup>
import Base from './Base/index.vue';
import Scene from './Scene/index.vue';
import Log from './Log/indev.vue';
import { useRoute } from 'vue-router';
import { onlyMessage } from '@jetlinks-web/utils';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from "pinia";
import { useAlarmConfigurationStore } from "../../../../store/alarm";
import { isEqual, pick } from 'lodash-es';
import { useAuthStore, useOrganizationScopeStore, useUserStore } from '@jetlinks-web-core/store';
import { getProjectCodeFromLocation, getProjectIdFromLocation } from '@jetlinks-web-core/utils/project-runtime';
import { homeAgentCapabilityRegistry } from '@jetlinks-web-core/layout/components/AiChat/homeAgentRegistry';
import { detail } from '@rule-engine-manager-ui/api/configuration';
import { query } from '@rule-engine-manager-ui/api/scene';
import { createAlarmReadbackProvider, sceneMenu } from './alarmPageFacts';

const { t: $t } = useI18n();
const route = useRoute();
const alarmConfigurationStore = useAlarmConfigurationStore();
const { configurationData } = storeToRefs(alarmConfigurationStore);

const alarmLogPermissionKey = inject('alarmLogPermissionKey', 'rule-engine/Alarm/Log');

const baseRef = ref();
const changeTabs = (e: any) => {
    if (route.query?.id) {
        const oldValue = pick(configurationData.value?.current, ['level', 'targetType', 'name', 'description']);
        const newValue = pick(baseRef.value?.data(), ['level', 'targetType', 'name', 'description']);
        const isEq = isEqual(oldValue, newValue);
        if(!isEq && (e.key !== '1' && activeKey.value === '1')) {
            onlyMessage($t('Save.index.021441-3'), 'error');
        } else {
            activeKey.value = e;
        }
    } else {
        onlyMessage($t('Save.index.021441-3'), 'error');
    }
};
const activeKey = ref('1');
const type = ref('detail')
const permissionStore = useAuthStore();
const permissionKey = inject('alarmConfigurationPermissionKey', 'rule-engine/Alarm/Configuration');
const user = useUserStore();
const organization = useOrganizationScopeStore();
const owner = user.userInfo.id;
const projectId = () => getProjectCodeFromLocation() || getProjectIdFromLocation();
const project = projectId();
const inProject = () => projectId() === project && [route.params.projectId, route.query.projectId]
    .every(value => value === undefined || value === project);
const routeName = route.name;
const pageActive = ref(false);
onMounted(() => { pageActive.value = true });
onActivated(() => { pageActive.value = true });
onDeactivated(() => { pageActive.value = false });

// 注册仅绑定当前页。手动保存后的路由 ID 仍需由详情接口核验。
const currentId = () => {
    const id = route.query.id;
    return typeof id === 'string' && id.trim() && id !== '.' && id !== '..' ? id : undefined;
};
const canView = (menu: string) => permissionStore.hasPermission(`${menu}:view`);
watch([pageActive, () => route.fullPath, () => user.userInfo.id, () => organization.revision,
    () => canView(permissionKey), () => canView(sceneMenu)],
    ([active, path, userId], _, onCleanup) => {
        if (!active || !owner || owner !== userId || route.name !== routeName || !currentId() || !canView(permissionKey)) return;
        let mounted = true;
        const unregister = homeAgentCapabilityRegistry.register(createAlarmReadbackProvider({
            permissionKey,
            currentId,
            canRead: (menu, fullPath) => mounted && path === fullPath && route.fullPath === path
                && user.userInfo.id === owner && user.isCurrentSession() && inProject() && canView(menu),
            detail: id => detail(encodeURIComponent(id)),
            query,
        }), 'page');
        onCleanup(() => {
            mounted = false;
            unregister();
        });
    }, { immediate: true, flush: 'sync' });

const typeChange = (_type: string) => {
  type.value = _type
}
</script>
<style lang="less" scoped>
</style>
