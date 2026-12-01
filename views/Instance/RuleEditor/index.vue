<template>
  <a-drawer
    class="rule-editor-drawer"
    :open="open"
    :width="'100%'"
    placement="right"
    :closable="false"
    :mask-closable="false"
    :destroy-on-close="true"
    :header-style="{ display: 'none' }"
    :body-style="{ padding: 0, overflow: 'hidden' }"
    @close="handleClose"
  >
    <section class="rule-editor-shell">
      <RuleEditorHeader
        :rule-id="ruleId"
        :rule-name="ruleName"
        :rule-description="ruleDescription"
        :rule-icon="ruleIcon"
        :icon-loading="ruleIconSaving"
        :save-name="handleRuleRename"
        :save-description="handleRuleDescriptionChange"
        :save-icon="handleRuleIconChange"
        :status-color="bridgeStatusColor"
        :status-text="bridgeStatusText"
        :actioning="editorActioning"
        :action-done="editorActionDone"
        :transfer-actioning="editorTransferActioning"
        :rename-loading="ruleNameSaving"
        :description-loading="ruleDescriptionSaving"
        :edit-disabled="!canEdit"
        :deploy-disabled="isEditorActionDisabled('deploy')"
        :save-disabled="isEditorActionDisabled('save')"
        :import-disabled="isEditorActionDisabled('import')"
        :export-disabled="isEditorActionDisabled('export')"
        @execute="handleEditorAction"
        @transfer="handleEditorTransfer"
        @close="handleClose"
      />
      <div class="rule-editor-shell__body">
        <!-- iframe remounts only when editorUrl changes (stamp in URL). Bumping RULE_EDITOR_RESOURCE_VERSION does not reload an already-open editor; leave and re-enter the page. -->
        <iframe
          v-if="editorUrl"
          :key="editorUrl"
          ref="iframeRef"
          class="rule-editor-shell__iframe"
          :src="editorUrl"
          :title="$t('RuleEditor.index.frameTitle')"
          @load="handleFrameLoaded"
        />
        <div v-if="showFrameLoading" class="rule-editor-shell__loading">
          <a-spin />
          <span>{{ bridgeStatusText }}</span>
        </div>
      </div>
    </section>
  </a-drawer>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type PropType } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAIStore, useAuthStore } from '@jetlinks-web-core/store';
import { useRulePermission } from '@rule-engine-manager-ui/hook/usePermission';
import type { GeneralAgentConversationChatPayload } from '@jetlinks-web-core/layout/components/AiChat/generalAgentExtensions';
import RuleEditorHeader from './RuleEditorHeader.vue';
import { useRuleEditorActions } from './useRuleEditorActions';
import {
  RULE_EDITOR_BUILTIN_TOOL_GROUPS,
  appendRuleEditorTurnAdmission,
} from './ruleEditorAgentProfile';
import { useRuleEditorAgentBridge } from './useRuleEditorAgentBridge';
import { useRuleEditorAgentComposerExtensions } from './useRuleEditorAgentComposerExtensions';
import type { TemplateInitialization } from '../Templates/types';
import { buildRuleEditorUrl } from './editorUrl';
import { useRuleNodeObservation } from './useRuleNodeObservation';

const RULE_EDITOR_CLIENT_ID = 'ruleEditorChat';
const RULE_EDITOR_SUBJECT_TYPE = 'ruleInstance';

const props = defineProps({
  open: {
    type: Boolean,
    default: false,
  },
  rule: {
    type: Object as PropType<Record<string, any> | undefined>,
    default: undefined,
  },
  initialization: {
    type: Object as PropType<TemplateInitialization | undefined>,
    default: undefined,
  },
});

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'updated', rule: Record<string, any>): void;
}>();

const { t: $t } = useI18n();
const aiStore = useAIStore();
const authStore = useAuthStore();
const permissionKey = useRulePermission();
const ruleId = computed(() => String(props.rule?.id || ''));
const ruleName = computed(() => String(props.rule?.name || props.rule?.id || '--'));
const ruleDescription = computed(() => String(props.rule?.description || '').trim());
const ruleIcon = computed(() => typeof props.rule?.metadata?.icon === 'string' && props.rule.metadata.icon.trim() || 'BranchesOutlined');
const iframeRef = ref<HTMLIFrameElement>();
const observation = useRuleNodeObservation({ ruleId, open: computed(() => props.open), iframe: iframeRef });
const frameLoaded = ref(false);
const bridge = useRuleEditorAgentBridge({ ruleId });
let initialFocusApplied = false;
watch(ruleId, () => { initialFocusApplied = false; });
// The bridge can register while the saved flow is still loading into an empty canvas.
watch(() => [bridge.ready.value, frameLoaded.value, props.initialization?.focusNodeId, bridge.context.value?.nodeCount] as const, ([ready, loaded, nodeId, nodeCount]) => {
  if (!ready || !loaded || !nodeCount || !nodeId || initialFocusApplied) return;
  initialFocusApplied = true;
  const selected = bridge.context.value?.selectedNodeIds;
  if (!Array.isArray(selected) || selected.length === 0) void bridge.focusNode(nodeId);
}, { flush: 'post' });
const bridgeStatus = computed(() => bridge.status.value);
const bridgeActions = computed<Record<'deploy' | 'save' | 'import' | 'export', boolean | undefined>>(() => ({
  deploy: bridge.context.value?.actions?.deploy,
  save: bridge.context.value?.actions?.save,
  import: bridge.context.value?.actions?.import,
  export: bridge.context.value?.actions?.export,
}));
const composerExtensions = useRuleEditorAgentComposerExtensions({
  context: bridge.context, previewNode: bridge.previewNode, listNodes: bridge.listNodesForReference, t: $t,
});
watch(iframeRef, (value) => {
  bridge.iframeRef.value = value;
});

const editorUrl = computed(() => {
  if (!props.open || !ruleId.value) {
    return '';
  }

  return buildRuleEditorUrl(ruleId.value);
});

const bridgeStatusText = computed(() => {
  if (bridgeStatus.value === 'ready') {
    return $t('RuleEditor.index.bridgeReady');
  }
  if (bridgeStatus.value === 'error') {
    return $t('RuleEditor.index.bridgeError');
  }
  return bridgeStatus.value === 'loading'
    ? $t('RuleEditor.index.bridgeLoading')
    : $t('RuleEditor.index.loading');
});

const bridgeStatusColor = computed(() => {
  if (bridgeStatus.value === 'ready') {
    return 'success';
  }
  if (bridgeStatus.value === 'error') {
    return 'error';
  }
  return 'processing';
});
const showFrameLoading = computed(() => !frameLoaded.value && (bridgeStatus.value === 'loading' || bridgeStatus.value === 'idle'));
const {
  canEdit,
  isEditorActionDisabled,
  editorActioning,
  editorActionDone,
  editorTransferActioning,
  ruleNameSaving,
  ruleDescriptionSaving,
  ruleIconSaving,
  clearEditorActionDone,
  handleEditorAction,
  handleEditorTransfer,
  handleRuleRename,
  handleRuleDescriptionChange,
  handleRuleIconChange,
} = useRuleEditorActions({
  bridge,
  bridgeStatus,
  bridgeActions,
  ruleId,
  ruleName,
  ruleDescription,
  hasPermission: (action) => authStore.hasPermission(`${permissionKey}:${action}`),
  getRule: () => props.rule,
  onRuleUpdated: (rule) => emit('updated', rule),
  t: $t,
});
const buildSystemPrompt = () => bridge.systemPrompt.value;

const buildAgentParameters = () => ({
  ruleId: ruleId.value,
  ruleName: ruleName.value,
  subjectType: RULE_EDITOR_SUBJECT_TYPE,
  subjectId: ruleId.value,
  subjectName: ruleName.value,
  builtinToolGroups: RULE_EDITOR_BUILTIN_TOOL_GROUPS,
  clientTools: bridge.clientTools.value,
  clientToolsVersion: bridge.version.value,
  clientToolHandler: bridge.handleClientToolCall,
  clientToolsName: bridge.clientToolsName.value,
  clientToolsDescription: bridge.clientToolsDescription.value,
  workflowGuides: bridge.workflowGuides.value,
  referenceProviders: composerExtensions.referenceProviders.value,
  composerAddActions: composerExtensions.composerAddActions.value,
  markdownLinkHandler: bridge.handleMarkdownLink,
  beforeSendChat: (payload: GeneralAgentConversationChatPayload) => appendRuleEditorTurnAdmission(payload, bridge.context.value),
  systemPrompt: buildSystemPrompt(),
  openingStatement: $t('RuleEditor.agent.opening'),
  promptExamples: [],
  conversationTitle: $t('RuleEditor.agent.conversationTitle'),
  bubbleIcon: 'BranchesOutlined',
  bubbleIconBadge: 'ToolOutlined',
  bubbleTooltip: $t('RuleEditor.agent.bubbleTooltip'),
});

const refreshActiveAgentParameters = () => {
  if (aiStore.activeClientId !== RULE_EDITOR_CLIENT_ID || !aiStore.agentList.length) {
    return;
  }
  // 同一个规则编排助手可连续服务不同规则实例，切换规则时必须刷新 subject 与工具上下文。
  aiStore.parameters = {
    ...aiStore.parameters,
    ...buildAgentParameters(),
  };
};

const prepareRuleEditorAgent = () => {
  if (!props.open || !ruleId.value) {
    return;
  }
  // iframe bridge 初始化可能较慢，先预占页面助手，避免首页助手在规则编辑器内继续展示。
  aiStore.prepareAgentConversation(RULE_EDITOR_CLIENT_ID, {
    subjectType: RULE_EDITOR_SUBJECT_TYPE,
    subjectId: ruleId.value,
    subjectName: ruleName.value,
  });
};

const syncRuleEditorAgent = () => {
  if (!props.open || !ruleId.value || !bridge.ready.value) {
    return;
  }

  const parameters = buildAgentParameters();
  if (aiStore.activeClientId === RULE_EDITOR_CLIENT_ID && aiStore.agentList.length) {
    refreshActiveAgentParameters();
    return;
  }

  void aiStore.queryAgent(RULE_EDITOR_CLIENT_ID, parameters)
    .then(refreshActiveAgentParameters);
};

const handleClose = () => {
  emit('close');
};

const handleFrameLoaded = () => {
  frameLoaded.value = true;
  bridge.markFrameLoaded();
  observation.connect();
};

watch(
  () => [props.open, ruleId.value],
  async ([visible]) => {
    clearEditorActionDone();
    editorActioning.value = '';
    if (visible && ruleId.value) {
      prepareRuleEditorAgent();
      frameLoaded.value = false;
      bridge.reset();
      await nextTick();
      return;
    }
    frameLoaded.value = false;
    bridge.disposeBridge();
    aiStore.releaseAgentConversation(RULE_EDITOR_CLIENT_ID);
  },
  { immediate: true },
);

watch(
  () => [bridge.ready.value, bridge.version.value, props.open, ruleId.value],
  () => {
    syncRuleEditorAgent();
  },
  { flush: 'post' },
);

onBeforeUnmount(() => {
  bridge.disposeBridge();
  aiStore.releaseAgentConversation(RULE_EDITOR_CLIENT_ID);
});
</script>
<style src="./RuleEditorShell.less" scoped lang="less" />
