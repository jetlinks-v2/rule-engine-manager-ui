<template>
  <FullPage>
    <div>
      <a-form layout="vertical" :rules="rule" :model="form" ref="formRef">
        <a-row :gutter="24">
          <a-col :span="12">
            <a-form-item :label="$t('Base.index.021452-0')" name="name">
              <a-input
                :placeholder="$t('Base.index.021452-1')"
                v-model:value="form.name"
              @update:value="edited.add('name')"
              ></a-input> </a-form-item
          ></a-col>
          <a-col :span="12">
            <a-form-item name="targetType">
              <template #label>
                <a-space>
                  {{ $t("Base.index.021452-2") }}
                  <a-tooltip>
                    <template #title>
                      <div>
                        {{ $t("Base.index.021452-3") }}
                      </div>
                      <div>
                        {{ $t("Base.index.021452-4") }}
                      </div>
                      <div v-if="isNoCommunity">
                        {{ $t("Base.index.021452-5") }}
                      </div>
                      <div>
                        {{ $t("Base.index.021452-6") }}
                      </div>
                      <div v-if="isNoCommunity">
                        {{ $t("Base.index.021452-15") }}
                      </div>
                    </template>
                    <AIcon
                      type="QuestionCircleOutlined"
                      style="color: rgb(136, 136, 136); font-size: 12px"
                    />
                  </a-tooltip>
                </a-space>
              </template>
              <a-select
                :options="options"
                v-model:value="form.targetType"
              @update:value="edited.add('targetType')"
                :disabled="selectDisable"
              ></a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item :label="$t('Base.index.021452-7')" name="level">
          <a-radio-group v-model:value="form.level" class="levelSelect" @update:value="edited.add('level')">
            <a-radio-button
              v-for="(item, index) in levelOption"
              :key="index"
              :value="item.value"
            >
              <j-ellipsis
                style="
                  text-align: center;
                  margin-top: 10px;
                  font-size: 15px;
                  width: 90%;
                "
              >
                <img
                  :src="configImages.alarm[index]"
                  style="height: 40px"
                  alt=""
                />{{ item.label }}
              </j-ellipsis>
            </a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item :label="$t('Base.index.021452-8')" name="description">
          <a-textarea
            v-model:value="form.description"
            @update:value="edited.add('description')"
            showCount
            :maxlength="200"
          ></a-textarea>
        </a-form-item>
        <j-permission-button
          type="primary"
          v-if="!route.query?.id"
          :loading="loading"
          @click="handleSave"
          :hasPermission="`${permissionKey}:add`"
          >{{ $t("Base.index.021452-9") }}</j-permission-button
        >
        <j-permission-button
          type="primary"
          v-else
          :loading="loading"
          @click="handleSave"
          :hasPermission="`${permissionKey}:update`"
          >{{ $t("Base.index.021452-9") }}</j-permission-button
        >
      </a-form>
    </div>
  </FullPage>
</template>

<script lang="ts" setup>
import {
  save,
  detail,
  update,
} from "@rule-engine-manager-ui/api/configuration";
import { queryLevel } from "@rule-engine-manager-ui/api/config";
import { query } from "@rule-engine-manager-ui/api/scene";
import { onlyMessage } from "@jetlinks-web/utils";
import { useMenuStore } from "@jetlinks-web-core/store/menu";
import { useRoute } from "vue-router";
import { useAlarmConfigurationStore } from "@rule-engine-manager-ui/store/alarm";
import { storeToRefs } from "pinia";
import { configImages } from "@rule-engine-manager-ui/assets";
import { isNoCommunity } from "@jetlinks-web-core/utils/utils";
import { useI18n } from "vue-i18n";
import { useAlarmConfigType } from "@rule-engine-manager-ui/hook/useAlarmConfigType";
import { cloneDeep } from "lodash-es";
import { useAuthStore, useOrganizationScopeStore, useUserStore } from '@jetlinks-web-core/store';
import { getProjectCodeFromLocation, getProjectIdFromLocation } from '@jetlinks-web-core/utils/project-runtime';
import { homeAgentCapabilityRegistry } from '@jetlinks-web-core/layout/components/AiChat/homeAgentRegistry';
import type { HomeAgentCapabilityContext } from '@jetlinks-web-core/layout/components/AiChat/homeAgentContracts';
import { useAgentPageFields } from '@jetlinks-web-core/layout/components/AiChat/useAgentPageFields';
import { createAlarmPrefillTool, type AlarmBasics } from './alarmPrefill';

const { t: $t, locale } = useI18n();
const route = useRoute();
let selectDisable = ref(false);
const alarmConfigurationStore = useAlarmConfigurationStore();
let { configurationData } = storeToRefs(alarmConfigurationStore);

const permissionKey = inject('alarmConfigurationPermissionKey', 'rule-engine/Alarm/Configuration')


const emit = defineEmits(["change"]);

const queryData = () => {
  const id = route.query?.id;
  if (id) {
    detail(id).then((res) => {
      if (res.status === 200 && route.query.id === id) {
        emit("change", res?.result?.targetType);
        form.value = cloneDeep(res?.result);
        configurationData.value.current = res.result;
        query({
          terms: [
            {
              terms: [
                {
                  column: "id",
                  termType: "alarm-bind-rule",
                  value: route.query?.id,
                },
              ],
              type: "and",
            },
          ],
          sorts: [
            {
              name: "createTime",
              order: "desc",
            },
          ],
        }).then((resq) => {
          if (resq.status === 200 && route.query.id === id) {
            selectDisable.value = !!resq.result.data?.length;
          }
        });
      }
    });
  }
};
const rule = {
  name: [
    {
      required: true,
      message: $t("Base.index.021452-1"),
    },
    {
      max: 64,
      message: $t("Base.index.021452-10"),
    },
  ],
  targetType: [
    {
      required: true,
      message: $t("Base.index.021452-11"),
    },
  ],
  level: [
    {
      required: true,
      message: $t("Base.index.021452-12"),
    },
  ],
  description: [
    {
      max: 200,
      message: $t("Base.index.021452-13"),
    },
  ],
};
const form = ref<AlarmBasics>({
  level: "",
  targetType: "",
  name: "",
  description: "",
});
const { supports: options } = useAlarmConfigType(['networkCardPool']);
const levelOption = ref<{ label: string; value: number }[]>([]);
let loading = ref(false);
const formRef = ref();
const menuStory = useMenuStore();
const edited = new Set<keyof AlarmBasics>();
const auth = useAuthStore();
const user = useUserStore();
const owner = user.userInfo.id;
const organization = useOrganizationScopeStore();
const revision = organization.revision;
const currentProject = () => getProjectCodeFromLocation() || getProjectIdFromLocation();
const project = currentProject();
const path = route.fullPath;
const mounted = ref(false);
const saved = ref(false);
onMounted(() => { mounted.value = true });
onActivated(() => { mounted.value = true });
onDeactivated(() => { mounted.value = false });

const typeHelp = computed<Record<string, string>>(() => ({
  product: $t("Base.index.021452-3"),
  device: $t("Base.index.021452-4"),
  ...(isNoCommunity ? { organization: $t("Base.index.021452-5") } : {}),
  scene: $t("Base.index.021452-6"),
  ...(isNoCommunity ? { collector: $t("Base.index.021452-15") } : {}),
}));
const isNew = () => !Object.hasOwn(route.query, 'id') && !('id' in form.value) && !saved.value;
const inScope = () => mounted.value && !!owner && user.userInfo.id === owner && user.isCurrentSession()
  && organization.revision === revision && currentProject() === project
  && [route.params.projectId, route.query.projectId].every(value => value === undefined || value === project);
useAgentPageFields(permissionKey, () => {
  if (!inScope() || !auth.hasPermission(permissionKey + (isNew() ? ':add' : ':view'))) return [];
  const section = $t('Save.index.021441-0');
  return [
    { section, name: $t('Base.index.021452-0'), required: true, description: $t('Base.index.021452-10') },
    {
      section, name: $t('Base.index.021452-2'), required: true,
      options: options.value.map(item => Object.hasOwn(typeHelp.value, item.value) ? typeHelp.value[item.value] : item.label),
    },
    {
      section, name: $t('Base.index.021452-7'), required: true,
      description: $t('alarmPrefill.levelHelp'), options: levelOption.value.map(item => item.label),
    },
    { section, name: $t('Base.index.021452-8'), description: $t('Base.index.021452-13') },
  ];
}, isNew() ? 'add' : 'view');

const canFill = () => inScope() && route.fullPath === path && isNew()
  && !loading.value && !selectDisable.value && auth.hasPermission(permissionKey + ':add');
watch([canFill, options, levelOption, locale], ([allowed, targets, levels], _, onCleanup) => {
  if (!allowed || !targets.length || !levels.length) return;
  let registered = true;
  const current = (context: HomeAgentCapabilityContext) =>
    registered && canFill() && context.currentRoute.fullPath === path
    && context.findCurrentMenu?.(permissionKey)?.code === permissionKey;
  const tool = createAlarmPrefillTool({ form: form.value, targets, levels, edited, isCurrent: current });
  const provider = {
    id: 'alarm-configuration-prefill',
    getClientTools: (context: HomeAgentCapabilityContext) => current(context) ? [tool] : [],
  };
  const unregisterHome = homeAgentCapabilityRegistry.register(provider, 'home');
  const unregisterProject = homeAgentCapabilityRegistry.register(provider, 'general');
  onCleanup(() => {
    registered = false;
    unregisterHome();
    unregisterProject();
  });
}, { flush: 'sync' });

const getLevel = () => {
  queryLevel().then((res) => {
    if (res.status === 200) {
      levelOption.value = res.result?.levels
        ?.filter((i: any) => i?.level && i?.title)
        .map((item: { level: number; title: string }) => ({
          label: item.title,
          value: item.level,
        })) ?? [];
    }
  });
};
getLevel();
const handleSave = async () => {
  loading.value = true;
  formRef.value
    .validate()
    .then(async () => {
      const res = route.query?.id
        ? await update(form.value)
        : await save(form.value);
      if (res.status === 200) {
        saved.value = true;
        onlyMessage($t("Base.index.021452-14"));
        loading.value = false;
        emit("change", form.value.targetType);
        if (res.result?.id) {
          menuStory.jumpPage("rule-engine/Alarm/Configuration/Save", {
            query: { id: res.result?.id },
          });
        }
        configurationData.value.current = cloneDeep(form.value);
      }
    })
    .catch((error) => {
      loading.value = false;
      console.log(error);
    });
};
queryData();
watch(
  () => route.query?.id,
  () => {
    queryData();
  }
);

defineExpose({
  data: () => form.value
})
</script>
<style lang="less" scoped>
.ant-radio-button-wrapper {
  margin: 10px 15px 0 0;
  width: 20%;
  height: 100%;
}
.levelSelect {
  display: flex;
  width: 100%;
}
</style>
