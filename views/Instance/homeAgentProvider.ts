import i18n from '@jetlinks-web-core/locales';
import { useAuthStore } from '@jetlinks-web-core/store/auth';
import {
  createHomeAgentContinuationReceipt,
  registerHomeAgentCapabilityProvider,
  type HomeAgentCapabilityContext,
  type HomeAgentCapabilityProvider,
  type HomeAgentWorkflowGuide,
  type HomeAgentMenuEntry,
  type HomeAgentNavigationOptions,
} from '@jetlinks-web-core/layout/components/AiChat/homeAgentCapabilities';
import {
  clientToolOutput,
  clientToolResult,
  defineClientTool,
  defineClientTools,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolApi';
import type { AiClientToolCall } from '@jetlinks-web-core/layout/components/AiChat/clientTools';
import { saveAiAgentHandoff } from '@jetlinks-web-core/layout/components/AiChat/agentHandoff';
import { saveRule } from '../../api/instance';
import { hasTemplateDeviceService, loadRuleTemplateNodes } from '../../api/ruleTemplates';
import { getRuleTemplate, missingTemplateNodes, requiresDeviceService, ruleTemplates } from './Templates/catalog';
import { buildTemplateFlow } from './Templates/buildFlow';
import { defaultTemplateParameters } from './Templates/types';

const RULE_INSTANCE_MENU_CODE = 'rule-engine/Instance';
const RULE_INSTANCE_PATH = '/iot/rule-engine/Instance';
const RULE_EDITOR_CLIENT_ID = 'ruleEditorChat';
const RULE_EDITOR_SUBJECT_TYPE = 'ruleInstance';
const CREATE_RULE_DRAFT_CAPABILITY = 'rule-engine.instance.draft.create';
const CREATE_RULE_DRAFT_TOOL = 'rule_engine_create_rule_draft';
const MAX_RULE_NAME_LENGTH = 32;
const MAX_RULE_DESCRIPTION_LENGTH = 200;

const TOOL_INPUTS = [
  'templateId',
  'templateParameters',
  'name',
  'description',
  'summary',
  'userGoal',
  'sourceContext',
  'product',
  'productId',
  'productName',
  'event',
  'eventId',
  'eventName',
  'action',
  'actionType',
  'kafka',
  'missingItems',
];

const normalizeText = (value: unknown) => String(value || '').trim();

const isPlainRecord = (value: unknown): value is Record<string, any> => (
  !!value && typeof value === 'object' && !Array.isArray(value)
);

const truncateText = (value: unknown, maxLength: number) => {
  const text = normalizeText(value);
  return text.length > maxLength ? text.slice(0, maxLength) : text;
};

const toRecord = (value: unknown): Record<string, any> => (
  isPlainRecord(value)
    ? value
    : {}
);

const firstTextArg = (args: Record<string, any>, ...keys: string[]) => {
  for (const key of keys) {
    const text = normalizeText(args[key]);
    if (text) return text;
  }
  return '';
};

const firstRecordText = (record: Record<string, any>, ...keys: string[]) => {
  for (const key of keys) {
    const text = normalizeText(record[key]);
    if (text) return text;
  }
  return '';
};

const compactDefined = (value: Record<string, any>) => (
  Object.fromEntries(Object.entries(value).filter(([, item]) => {
    if (Array.isArray(item)) return item.length > 0;
    return item !== undefined && item !== null && item !== '';
  }))
);

const normalizeList = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.map(normalizeText).filter(Boolean);
  }
  const text = normalizeText(value);
  return text ? text.split(/[,，;\n]/).map(normalizeText).filter(Boolean) : [];
};

const isRuleInstanceRoute = (context: HomeAgentCapabilityContext) => (
  (!!context.currentRoute.path && context.currentRoute.path === context.findMenu(RULE_INSTANCE_MENU_CODE)?.path)
  || context.currentRoute.path === RULE_INSTANCE_PATH
  || context.currentRoute.name === RULE_INSTANCE_MENU_CODE
  || context.currentView === RULE_INSTANCE_MENU_CODE
);

const ruleCreationMenu = (context: HomeAgentCapabilityContext) => {
  const menu = context.findMenu(RULE_INSTANCE_MENU_CODE) || context.findMenu(RULE_INSTANCE_PATH);
  return menu && useAuthStore().hasPermission(`${RULE_INSTANCE_MENU_CODE}:add`) ? menu : undefined;
};

const resolveProductSummary = (args: Record<string, any>) => {
  const product = toRecord(args.product);
  return compactDefined({
    id: firstTextArg(args, 'productId') || firstRecordText(product, 'id', 'productId', 'value'),
    name: firstTextArg(args, 'productName') || firstRecordText(product, 'name', 'productName', 'label', 'text'),
  });
};

const resolveEventSummary = (args: Record<string, any>) => {
  const event = toRecord(args.event);
  return compactDefined({
    id: firstTextArg(args, 'eventId') || firstRecordText(event, 'id', 'eventId', 'value'),
    name: firstTextArg(args, 'eventName') || firstRecordText(event, 'name', 'eventName', 'label', 'text'),
  });
};

const resolveActionSummary = (args: Record<string, any>) => {
  const action = toRecord(args.action);
  const kafka = toRecord(args.kafka);
  return compactDefined({
    type: firstTextArg(args, 'actionType') || firstRecordText(action, 'type', 'actionType', 'kind') || (Object.keys(kafka).length ? 'kafka' : ''),
    name: firstRecordText(action, 'name', 'label', 'text'),
    kafka: compactDefined({
      topic: firstRecordText(kafka, 'topic', 'topicName'),
      broker: firstRecordText(kafka, 'broker', 'brokerAddress', 'bootstrapServers'),
      auth: firstRecordText(kafka, 'auth', 'security', 'securityProtocol'),
    }),
  });
};

const resolveUserGoal = (args: Record<string, any>, context: HomeAgentCapabilityContext) => (
  firstTextArg(args, 'userGoal', 'goal', 'requirement', 'prompt')
  || normalizeText(context.latestUserMessage?.content)
);

const resolveRuleName = (args: Record<string, any>) => {
  const explicit = firstTextArg(args, 'name', 'ruleName', 'title', 'shortTitle');
  if (explicit) {
    return truncateText(explicit, MAX_RULE_NAME_LENGTH);
  }

  return i18n.global.t('ruleInstance.homeAgent.ruleDraft.fallbackShortName');
};

const resolveRuleDescription = (args: Record<string, any>, userGoal: string) => (
  truncateText(
    firstTextArg(args, 'description', 'summary', 'ruleSummary', 'abstract', 'describe')
    || userGoal
    || i18n.global.t('ruleInstance.homeAgent.ruleDraft.defaultDescription'),
    MAX_RULE_DESCRIPTION_LENGTH,
  )
);

const createHandoffContext = (
  args: Record<string, any>,
  context: HomeAgentCapabilityContext,
  rule: Record<string, any>,
  userGoal: string,
) => {
  const latestUserMessage = context.latestUserMessage
    ? {
        id: context.latestUserMessage.id,
        content: context.latestUserMessage.content,
        createdAt: context.latestUserMessage.createdAt,
      }
    : undefined;

  return compactDefined({
    sourcePage: 'runtime-home',
    sourceContext: firstTextArg(args, 'sourceContext', 'context'),
    userGoal,
    rule,
    product: resolveProductSummary(args),
    event: resolveEventSummary(args),
    action: resolveActionSummary(args),
    missingItems: normalizeList(args.missingItems || args.missing),
    latestUserMessage,
  });
};

const toCreateDraftFailure = (
  code: string,
  message: string,
  recoveryAction: 'repair' | 'terminal' = 'terminal',
) => clientToolResult.failure({
  code,
  message,
  failureDisposition: recoveryAction === 'repair' ? 'request' : 'tool',
  recoveryAction,
  retryable: false,
});

const ensureCreateSuccess = (response: any) => {
  const status = Number(response?.status);
  const code = Number(response?.code);
  if (
    response?.success === false
    || (Number.isFinite(status) && (status < 200 || status >= 300))
    || (Number.isFinite(code) && code !== 0 && code !== 200)
  ) {
    throw Object.assign(new Error(response?.message || 'rule draft create failed'), {
      code: 'rule_engine.create_draft.failed',
    });
  }
};

const resolveResponsePayload = (response: any) => {
  const candidates = [
    response?.result,
    response?.data?.result,
    response?.data,
    response,
  ];
  return candidates.find(isPlainRecord) || {};
};

const resolveCreatedRule = (response: any, draft: Record<string, any>) => {
  ensureCreateSuccess(response);

  const payload = resolveResponsePayload(response);
  const id = [payload.id, payload.ruleId].find(value =>
    (typeof value === 'string' && value.trim()) || Number.isSafeInteger(value));
  if (id == null) throw new Error(i18n.global.t('ruleInstance.homeAgent.tool.create.missingRuleId'));
  return compactDefined({
    ...draft,
    ...payload,
    id: String(id).trim(),
    name: firstRecordText(payload, 'name') || normalizeText(draft.name),
    description: firstRecordText(payload, 'description', 'describe') || normalizeText(draft.description),
  });
};

const buildRuleEditorLink = (ruleId: string, menu: HomeAgentMenuEntry) => {
  const params = new URLSearchParams({
    route: menu.routeName || menu.code,
    menu: menu.code,
    query: JSON.stringify({ editorId: ruleId }),
  });
  return `#${params.toString()}`;
};

const noCreatePermission = () => toCreateDraftFailure(
  'rule_engine.create_draft.no_permission',
  i18n.global.t('ruleInstance.homeAgent.tool.create.noPermission'),
);

// The router only confirms that it accepted a request. The editor consumes the handoff separately.
const requestNavigation = (
  context: HomeAgentCapabilityContext,
  menu: HomeAgentMenuEntry,
  options: HomeAgentNavigationOptions,
) => {
  try {
    return context.navigateToMenu(menu.code, options);
  } catch {
    return false;
  }
};

const createDraftAndHandoff = async (
  args: Record<string, any> = {},
  context: HomeAgentCapabilityContext,
  call?: AiClientToolCall,
) => {
  call?.signal?.throwIfAborted();
  const menu = ruleCreationMenu(context);
  if (!menu) return noCreatePermission();

  try {
    const userGoal = resolveUserGoal(args, context);
    const template = args.templateId ? getRuleTemplate(String(args.templateId)) : undefined;
    if (args.templateId && !template) return toCreateDraftFailure('rule_engine.template.unknown', i18n.global.t('RuleTemplates.agentUnknown'), 'repair');
    if (template?.setup) {
      const accepted = requestNavigation(context, menu, {
        params: { save: true, ruleTemplate: { templateId: template.id, parameters: toRecord(args.templateParameters), userGoal } },
      });
      if (!accepted) return toCreateDraftFailure(
        'rule_engine.template.navigation_failed',
        i18n.global.t('ruleInstance.homeAgent.tool.create.setupFailed'),
      );
      return {
        ok: true,
        ruleCreated: false,
        userInputRequired: true,
        templateId: template.id,
        navigation: { menuCode: menu.code, routeName: menu.routeName || menu.code, path: menu.path, accepted },
        summary: i18n.global.t('ruleInstance.homeAgent.tool.create.setupRequested'),
      };
    }
    let templateDraft:ReturnType<typeof buildTemplateFlow>|undefined;
    if (template) {
      const missing = template.nodes.length ? missingTemplateNodes(template, await loadRuleTemplateNodes()) : [];
      if (!missing.length && requiresDeviceService(template) && !await hasTemplateDeviceService()) {
        missing.push(i18n.global.t('RuleTemplates.devices'));
      }
      if(missing.length)return toCreateDraftFailure('rule_engine.template.missing_components',i18n.global.t('RuleTemplates.missingNodes',{nodes:missing.join(', ')}));
      templateDraft=buildTemplateFlow(template.id,defaultTemplateParameters(),i18n.global.t,String(i18n.global.locale.value));
    }
    const name = args.name ? resolveRuleName(args) : templateDraft?.payload.name || resolveRuleName(args);
    const description = resolveRuleDescription(args, userGoal);
    const draft = templateDraft ? {...templateDraft.payload,name,...(args.description ? {description} : {})} : { name, description };

    // Preparing a template may await the node and service catalogs after confirmation.
    call?.signal?.throwIfAborted();
    if (!ruleCreationMenu(context)) return noCreatePermission();
    const rule = resolveCreatedRule(await saveRule(draft), draft);
    const ruleId = String(rule.id);
    const ruleName = normalizeText(rule.name) || name;
    const ruleDescription = normalizeText(rule.description);
    const query = { editorId: ruleId };

    // Only registered templates are instantiated here; subsequent canvas edits belong to the editor.
    const handoffPrepared = saveAiAgentHandoff({
      clientId: RULE_EDITOR_CLIENT_ID,
      subjectType: RULE_EDITOR_SUBJECT_TYPE,
      subjectId: ruleId,
      subjectName: ruleName,
      routeName: menu.routeName || menu.code,
      menuCode: menu.code,
      prompt: userGoal || i18n.global.t('ruleInstance.homeAgent.ruleDraft.continuePrompt', [ruleName]),
      label: i18n.global.t('ruleInstance.homeAgent.ruleDraft.handoffLabel', [ruleName]),
      source: 'rule-instance-home',
      context: {...createHandoffContext(args, context, rule, userGoal),...(templateDraft ? {template:templateDraft.initialization} : {})},
    });
    const accepted = requestNavigation(context, menu, {
      query,
      ...(templateDraft ? { params: { ruleTemplateInitialization: { ruleId, initialization: templateDraft.initialization } } } : {}),
    });

    const navigation = {
      accepted,
      menuCode: menu.code,
      routeName: menu.routeName || menu.code,
      path: menu.path,
      query,
      link: buildRuleEditorLink(ruleId, menu),
      markdownLink: `[${ruleName}](${buildRuleEditorLink(ruleId, menu)})`,
    };

    return {
      ok: true,
      ruleCreated: true,
      created: {
        type: RULE_EDITOR_SUBJECT_TYPE,
        id: ruleId,
        name: ruleName,
        description: ruleDescription,
      },
      rule: {
        id: ruleId,
        name: ruleName,
        description: ruleDescription,
      },
      subject: {
        type: RULE_EDITOR_SUBJECT_TYPE,
        id: ruleId,
        name: ruleName,
        subjectType: RULE_EDITOR_SUBJECT_TYPE,
        subjectId: ruleId,
        subjectName: ruleName,
      },
      continuation: createHomeAgentContinuationReceipt({
        targetName: i18n.global.t('ruleInstance.homeAgent.continuation.targetName'),
        targetClientId: RULE_EDITOR_CLIENT_ID,
        targetMenuCode: menu.code,
        routeName: menu.routeName || menu.code,
        path: menu.path,
        subjectType: RULE_EDITOR_SUBJECT_TYPE,
        subjectId: ruleId,
        subjectName: ruleName,
        businessObject: {
          type: RULE_EDITOR_SUBJECT_TYPE,
          id: ruleId,
          name: ruleName,
          description: ruleDescription,
        },
        navigation,
        contextPrepared: !!handoffPrepared,
      }),
      navigation,
      ruleName,
      summary: i18n.global.t(accepted
        ? 'ruleInstance.homeAgent.tool.create.summary'
        : 'ruleInstance.homeAgent.tool.create.navigationFailed', [ruleName]),
    };
  } catch (error) {
    if (call?.signal?.aborted) throw error;
    const message = error instanceof Error && error.message
      ? error.message
      : i18n.global.t('ruleInstance.homeAgent.tool.create.missingRuleId');
    return toCreateDraftFailure(
      error instanceof Error && (error as Error & { code?: string }).code
        ? String((error as Error & { code?: string }).code)
        : 'rule_engine.create_draft.failed',
      message,
    );
  }
};

const getPromptExamples = () => [
  i18n.global.t('ruleInstance.homeAgent.prompt.createKafkaRule'),
  i18n.global.t('ruleInstance.homeAgent.prompt.createEventRule'),
  i18n.global.t('ruleInstance.homeAgent.prompt.openRuleEditor'),
];

const getWorkflowGuides = (): HomeAgentWorkflowGuide[] => [
  {
    id: 'rule-engine-instance:create-draft-continue',
    name: i18n.global.t('ruleInstance.homeAgent.workflow.createDraft.name'),
    description: i18n.global.t('ruleInstance.homeAgent.workflow.createDraft.description'),
    when: i18n.global.t('ruleInstance.homeAgent.workflow.createDraft.when'),
    keywords: ['rule', 'rule engine', 'orchestration', 'kafka', '规则', '规则编排', '转发', '创建规则'],
    priority: 100,
    steps: [
      {
        title: i18n.global.t('ruleInstance.homeAgent.workflow.createDraft.step.resolve.title'),
        description: i18n.global.t('ruleInstance.homeAgent.workflow.createDraft.step.resolve.description'),
        required: true,
      },
      {
        title: i18n.global.t('ruleInstance.homeAgent.workflow.createDraft.step.create.title'),
        description: i18n.global.t('ruleInstance.homeAgent.workflow.createDraft.step.create.description'),
        capability: CREATE_RULE_DRAFT_CAPABILITY,
        required: true,
      },
    ],
    output: i18n.global.t('ruleInstance.homeAgent.workflow.createDraft.output'),
  },
];

export const createRuleInstanceTools = () => defineClientTools<HomeAgentCapabilityContext>([
  defineClientTool<Record<string, any>, HomeAgentCapabilityContext, any>({
    id: CREATE_RULE_DRAFT_TOOL,
    description: {
      text: i18n.global.t('ruleInstance.homeAgent.tool.create.description'),
      capabilities: [CREATE_RULE_DRAFT_CAPABILITY],
      intents: ['创建规则草稿并进入编排画布', 'create a rule draft and open the editor'],
      help: `${i18n.global.t('ruleInstance.homeAgent.tool.create.help')} ${i18n.global.t('RuleTemplates.templateHelp')}`,
    },
    presentation: {
      displayName: i18n.global.t('ruleInstance.homeAgent.tool.create.displayName'),
      progressText: i18n.global.t('ruleInstance.homeAgent.tool.create.progressText'),
    },
    inputs: TOOL_INPUTS.map((id) => ({
      id,
      name: id,
      description: id==='templateId' ? i18n.global.t('RuleTemplates.agentTemplate') : id==='templateParameters' ? i18n.global.t('RuleTemplates.agentParameters') : i18n.global.t(`ruleInstance.homeAgent.tool.create.input.${id}`),
      required: id === 'name' ? false : undefined,
      valueType: ['product', 'event', 'action', 'kafka','templateParameters'].includes(id)
        ? { type: 'object' }
        : id === 'missingItems'
          ? { type: 'array' }
          : 'string',
    })),
    effect: {
      kind: 'WRITE',
      idempotency: 'NON_IDEMPOTENT',
      reversible: false,
      confirmation: {
        title: (toolArgs) => i18n.global.t(getRuleTemplate(String(toolArgs.templateId))?.setup
          ? 'ruleInstance.homeAgent.tool.create.setupTitle'
          : 'ruleInstance.homeAgent.tool.create.confirmTitle'),
        content: (toolArgs) => {
          const template = getRuleTemplate(String(toolArgs.templateId));
          const templateName = template && i18n.global.t(`RuleTemplates.templates.${template.id}.title`);
          return template?.setup
            ? i18n.global.t('ruleInstance.homeAgent.tool.create.confirmSetup', [templateName])
            : i18n.global.t('ruleInstance.homeAgent.tool.create.confirmContent', [
                toolArgs.name || !templateName ? resolveRuleName(toolArgs) : templateName,
              ]);
        },
        okText: i18n.global.t('verify.confirm'),
        cancelText: i18n.global.t('verify.cancel'),
      },
    },
    output: clientToolOutput.stateChange({
      name: 'navigation-receipt',
      shape: 'navigation.receipt',
      transition: 'NAVIGATION',
    }),
    owner: { module: 'rule-engine-manager-ui', group: 'rule-instance' },
    execute: createDraftAndHandoff,
  }),
]);

const createRuleInstanceCapabilities = (context: HomeAgentCapabilityContext) => {
  const menu = ruleCreationMenu(context);
  if (!menu) return [];
  return [{
    id: 'rule-engine-instance:create-draft',
    name: i18n.global.t('ruleInstance.homeAgent.capability.createDraft.name'),
    description: i18n.global.t('ruleInstance.homeAgent.capability.createDraft.description'),
    kind: 'tool' as const,
    category: 'rule-engine-instance',
    menuCode: menu.code,
    routeName: menu.routeName || menu.code,
    path: menu.path,
    order: 20,
    keywords: ['rule', 'rule engine', 'orchestration', 'kafka', 'scene', '规则', '规则引擎', '规则编排', '转发'],
    metadata: {
      templateCatalog:ruleTemplates.map(template=>({id:template.id,category:template.category,
        name:i18n.global.t(`RuleTemplates.templates.${template.id}.title`),description:i18n.global.t(`RuleTemplates.templates.${template.id}.description`),
        parameters:template.setup ? ['productId','scope','deviceIds','message','propertyIds','eventId','eventFieldIds','format','includeMetadata','target','url','topic','cron','window','aggregate','comparison','threshold'] : [],
        configuration:template.setup ? 'business-parameter-panel' : 'direct-create'})),
      currentRoute: isRuleInstanceRoute(context),
      promptExamples: getPromptExamples(),
      continuation: {
        targetName: i18n.global.t('ruleInstance.homeAgent.continuation.targetName'),
        targetClientId: RULE_EDITOR_CLIENT_ID,
        targetMenuCode: menu.code,
        toolId: CREATE_RULE_DRAFT_TOOL,
        promptPolicy: i18n.global.t('ruleInstance.homeAgent.continuation.promptPolicy'),
        blockingFacts: [],
      },
    },
  }];
};

export const ruleInstanceHomeAgentProvider: HomeAgentCapabilityProvider = {
  id: 'rule-engine-instance',
  order: 100,
  getCapabilities: createRuleInstanceCapabilities,
  getClientTools: (context) => (ruleCreationMenu(context) ? createRuleInstanceTools() : []),
  getPromptExamples: (context) => (ruleCreationMenu(context) && isRuleInstanceRoute(context) ? getPromptExamples() : []),
  getWorkflowGuides: (context) => (ruleCreationMenu(context) ? getWorkflowGuides() : []),
  getSystemPromptLines: (context) => (ruleCreationMenu(context)
    ? i18n.global.t('ruleInstance.homeAgent.prompt.system')
    : []),
};

export const registerRuleInstanceHomeAgentProvider = () => (
  registerHomeAgentCapabilityProvider(ruleInstanceHomeAgentProvider)
);

export default ruleInstanceHomeAgentProvider;
