<template>
	<j-page-container>
        <!-- 场景配置弹层高于平台悬浮助手（1101），避免确认和下一步被遮挡。 -->
        <a-config-provider :theme="{ token: { zIndexPopupBase: 1200 } }">
		<a-spin v-if="loadingScene" class="scene-editor__loading" />
		<DetailedSceneEditor
            ref="detailedEditor"
			v-else-if="editorMode === 'detail'"
			:rule="canonicalDraft"
            @dirty-change="detailDirty = $event"
			:show-mode-switch="showEditorModeSwitch"
			:supported-triggers="supportedTriggers"
			:trigger-providers="triggerProviders"
			:action-providers="actionProviders"
			:locked-trigger-providers="lockedTriggerProviders"
			:locked-trigger-root="lockedTriggerRoot"
			:saving="saving"
			:save-permission="savePermission"
			@cancel="menuStore.jumpPage(sceneRouteKey)"
			@save="saveDetailed"
			@switch-mode="switchFromDetailed"
		/>
		<main v-else class="scene-editor" :inert="saving || undefined">
			<SceneEditorWorkspace mode="quick" :show-mode-switch="showEditorModeSwitch" :saving="saving" @back="menuStore.jumpPage(sceneRouteKey)" @switch-mode="switchFromQuick">
                <template #heading>
                    <header class="scene-heading">
                        <InputEditable ref="nameEdit" v-model:value="form.name" class="scene-editor__name" trigger="text"
                            :text-style="{ fontSize: '22px', fontWeight: 600 }" :disabled="saving"
                            :label="t('IotSceneLinkage.form.sceneName')" :placeholder="t('IotSceneLinkage.placeholder.editorName')"
                            :error="hasError('name') ? errorMessage('name') : ''" />
                        <InputEditable ref="descriptionEdit" v-model:value="form.description" trigger="text" textarea size="small"
                            :label="t('IotSceneLinkage.form.description')" :placeholder="t('IotSceneLinkage.source.description')" :disabled="saving" />
                    </header>
                </template>
                <template v-if="form.legacyActions" #preview><SceneRuleSummary :form="form" :users="notifyUsers" @change="form.summary = $event" @title-change="form.summaryTitle = $event" /></template>
                <section v-if="!form.legacyActions" class="scene-editor__section">
                    <SceneRuleSummary :form="form" :process-summary="processEditor?.summary" :reading="operations.reading.value" :subject="operations.target.value" v-slot="{ triggers, comparisons }"
                                      @change="form.summary = $event" @title-change="form.summaryTitle = $event">
                        <div class="scene-steps">
                            <div class="scene-step">
                                <span class="scene-step__icon"><AIcon type="ThunderboltOutlined" /></span>
                                <div class="scene-step__body">
                                    <template v-if="isMulti">
                                        <MultiTriggerCard v-for="(item, index) in form.multiTriggers" :key="item.clientId"
                                            :trigger="item" :index="index" :removable="canRemoveTrigger"
                                            :auto-open="pendingMultiTriggerClientId === item.clientId" @opened="pendingMultiTriggerClientId = undefined"
                                            @cancel-new="removeMultiTrigger(index)" @remove="removeMultiTrigger(index)" v-slot="{ edit }">
                                            <ProcessPhrase :prefix="index ? t('IotSceneLinkage.rule.or') : t('IotSceneLinkage.rule.when')"
                                                :text="triggers[index]?.text || t('IotSceneLinkage.editor.addTrigger')"
                                                :disabled="editingStep" :removable="canRemoveTrigger"
                                                @edit="edit" @remove="removeMultiTrigger(index)" />
                                        </MultiTriggerCard>
                                    </template>
                                    <div v-else-if="hasTrigger" class="scene-trigger-row">
                                        <strong>{{ t('IotSceneLinkage.rule.when') }}</strong>
                                        <DeviceTriggerSentence v-if="simpleDeviceTrigger" :trigger="form" :disabled="editingStep || saving"
                                            @apply="applyDeviceTrigger" @cancel="clearTrigger" />
                                        <ProcessPhrase v-else :text="triggers[0]?.text || triggerNodeTitle(form.triggerKind, t)"
                                            :readonly="form.triggerKind === 'manual'" :disabled="editingStep"
                                            @edit="isDevice ? openScope() : openTriggerEditor()" />
                                        <a-button size="small" type="text" :disabled="editingStep || saving" :aria-label="t('components.ProcessEditor.delete')"
                                            @click="clearTrigger"><AIcon type="CloseOutlined" /></a-button>
                                    </div>
                                    <a-popover v-else :open="triggerPickerVisible && !addingMultiTrigger" placement="bottomLeft" trigger="click"
                                        @open-change="toggleTriggerChoices">
                                        <template #content>
                                            <a-menu class="scene-trigger-choices" :selectable="false" @click="selectTriggerFromPicker(String($event.key))">
                                                <a-menu-item v-for="item in triggerChoices" :key="item.value">
                                                    <template #icon><AIcon :type="item.icon" /></template>
                                                    {{ item.label }}
                                                </a-menu-item>
                                            </a-menu>
                                        </template>
                                        <ProcessPhrase :prefix="t('IotSceneLinkage.rule.when')" :text="t('IotSceneLinkage.sentence.choose')"
                                            :disabled="editingStep || saving || !triggerChoices.length" :expanded="triggerPickerVisible" />
                                    </a-popover>
                                    <a-tooltip v-if="showMultiTriggerControl" :title="multiTriggerDisabledReason ? t(multiTriggerDisabledReason) : undefined">
                                        <a-button type="link" size="small" :disabled="editingStep || !canAddMultiTrigger" @click="addMultiTrigger">
                                            <AIcon type="PlusOutlined" />{{ t('IotSceneLinkage.sentence.or') }}
                                        </a-button>
                                    </a-tooltip>
                                </div>
                            </div>
                            <div class="scene-step">
                                <span class="scene-step__icon"><AIcon type="FilterOutlined" /></span>
                                <div class="scene-step__body scene-conditions">
                                    <ComparisonEditor v-for="(row, index) in comparisons" :key="index" ref="comparisonEditors"
                                        :initial="row" :subject="operations.target.value" :reading="operations.reading.value"
                                        :editing="comparisonIndex === index" :disabled="editingStep && comparisonIndex !== index"
                                        @edit="comparisonIndex = index" @cancel="comparisonIndex = undefined"
                                        @apply="applyComparison" @remove="updateComparison(index)" />
                                    <SceneConditionRow v-for="item in quickConditions" :key="item.index" :condition="item.condition"
                                        :index="item.index" :auto-open="autoOpenConditionIndex === item.index"
                                        @update="updateCondition(item.index, $event)" @opened="autoOpenConditionIndex = undefined"
                                        @cancel-new="form.additionalConditions.splice(item.index, 1)" v-slot="{ edit, parts }">
                                        <ProcessPhrase :prefix="t('IotSceneLinkage.rule.and')" :text="summaryPartsText(parts) || t('IotSceneLinkage.editor.addCondition')" :disabled="editingStep" removable
                                            @edit="edit" @remove="form.additionalConditions.splice(item.index, 1)" />
                                    </SceneConditionRow>
                                    <ComparisonEditor v-if="comparisonIndex === form.comparisons.length" ref="newComparison" editing
                                        :subject="operations.target.value" :reading="operations.reading.value"
                                        @cancel="comparisonIndex = undefined" @apply="applyComparison" />
                                    <a-button v-else type="link" size="small" :disabled="editingStep || !hasTrigger" @click="comparisonIndex = form.comparisons.length">
                                        <AIcon type="PlusOutlined" />{{ t('IotSceneLinkage.sentence.condition') }}
                                    </a-button>
                                </div>
                            </div>
                            <div class="scene-step">
                                <span class="scene-step__icon"><AIcon type="PlayCircleOutlined" /></span>
                                <div class="scene-step__body">
                                    <strong>{{ t('IotSceneLinkage.summary.then') }}</strong>
                                    <ProcessEditor ref="processEditor" :editor="operations" :unit-label="sceneUnitLabel" />
                                </div>
                            </div>
                        </div>
                    </SceneRuleSummary>
                    <p v-if="hasError('trigger') || hasError('condition') || hasError('action') || hasError('notify')"
                       class="scene-editor__error-message" role="alert">{{ errorMessage(validation.field) }}</p>
                </section>
                <template v-else>
			<section :class="['scene-editor__section scene-editor__rule-group scene-editor__rule-group--trigger', { 'scene-editor__multi-trigger': isMulti }]">
				<header class="scene-editor__rule-group-header"><AIcon class="scene-editor__section-symbol" type="ThunderboltOutlined" aria-hidden="true" /><h3>{{ $t('IotSceneLinkage.editor.triggerSectionTitle') }}</h3><a-tooltip :title="$t('IotSceneLinkage.editor.triggerGroupDescription')"><a-button type="text" size="small" :aria-label="$t('IotSceneLinkage.editor.triggerGroupDescription')"><AIcon type="QuestionCircleOutlined" /></a-button></a-tooltip></header>
				<div class="scene-editor__rule-group-body">
					<p v-if="!hasTrigger" class="scene-editor__empty-hint">{{ $t('IotSceneLinkage.editor.triggerEmptyHint') }}</p>
					<template v-if="isMulti"><MultiTriggerCard v-for="(item, index) in form.multiTriggers" :key="item.clientId" legacy :trigger="item" :index="index" :removable="canRemoveTrigger" :auto-open="pendingMultiTriggerClientId === item.clientId" @opened="pendingMultiTriggerClientId = undefined" @cancel-new="removeMultiTrigger(index)" @remove="removeMultiTrigger(index)"/></template>
					<SceneNodeCard v-else-if="hasTrigger" :class="{ 'scene-editor__invalid': hasError('trigger') }" variant="trigger" :title="triggerNodeTitle(form.triggerKind, t)" :number="$t('IotSceneLinkage.editor.conditionNumber', { index: 1 })">
						<template #icon><span class="scene-editor__trigger-icon" :style="{ color: triggerIcon.color, background: triggerIcon.background }"><svg v-if="triggerIcon.path" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path :d="triggerIcon.path"/></svg><AIcon v-else :type="triggerIcon.type"/></span></template>
						<template #actions><a-tooltip :title="$t('IotSceneLinkage.action.edit')"><a-button v-if="isDevice || form.triggerKind !== 'manual'" type="text" :aria-label="$t('IotSceneLinkage.action.edit')" @click="isDevice ? openScope() : openTriggerEditor()"><AIcon type="EditOutlined"/></a-button></a-tooltip><a-button type="text" danger :aria-label="$t('IotSceneLinkage.action.delete')" :title="$t('IotSceneLinkage.action.delete')" @click="clearTrigger"><AIcon type="DeleteOutlined"/></a-button></template>
						<SceneTriggerSummary :form="form" />
					</SceneNodeCard>
					<a-tooltip v-if="showMultiTriggerControl" :title="multiTriggerDisabledReason ? $t(multiTriggerDisabledReason) : undefined"><span class="scene-editor__multi-trigger-add"><a-button block class="scene-editor__add scene-editor__add--secondary" :disabled="!canAddMultiTrigger" @click="addMultiTrigger"><AIcon type="PlusOutlined"/>{{ $t('IotSceneLinkage.editor.addAnotherTrigger') }}</a-button></span></a-tooltip>
					<a-button v-else-if="!hasTrigger" block :class="['scene-editor__add', { 'scene-editor__invalid': hasError('trigger') }]" @click="triggerPickerVisible = true"><AIcon type="PlusOutlined"/>{{ $t('IotSceneLinkage.editor.addTrigger') }}</a-button>
					<p v-if="hasError('trigger')" class="scene-editor__error-message">{{ errorMessage('trigger') }}</p>
				</div>
			</section>
			<section class="scene-editor__section scene-editor__rule-group scene-editor__rule-group--condition">
				<header class="scene-editor__rule-group-header"><AIcon class="scene-editor__section-symbol" type="FilterOutlined" aria-hidden="true" /><h3>{{ $t('IotSceneLinkage.editor.conditionSectionTitle') }}</h3><span class="scene-editor__optional">{{ $t('IotSceneLinkage.editor.optional') }}</span><a-tooltip :title="$t('IotSceneLinkage.editor.conditionGroupDescription')"><a-button type="text" size="small" :aria-label="$t('IotSceneLinkage.editor.conditionGroupDescription')"><AIcon type="QuestionCircleOutlined" /></a-button></a-tooltip></header>
				<div class="scene-editor__rule-group-body">
                <ComparisonEditor v-for="(row, index) in form.comparisons" :key="index" ref="comparisonEditors"
                  :initial="row" :subject="operations.target.value" :reading="operations.reading.value"
                  :editing="comparisonIndex === index" :disabled="editingStep && comparisonIndex !== index"
                  @edit="comparisonIndex = index" @cancel="comparisonIndex = undefined"
                  @apply="applyComparison" @remove="updateComparison(index)" />
                <ComparisonEditor v-if="comparisonIndex === form.comparisons.length" ref="newComparison" editing
                  :subject="operations.target.value" :reading="operations.reading.value"
                  @cancel="comparisonIndex = undefined" @apply="applyComparison" />
                <SceneConditionRow v-for="item in quickConditions" :key="item.index" :condition="item.condition" :auto-open="autoOpenConditionIndex === item.index"
					                   :index="item.index"
					                   :invalid="hasError('condition')"
					                   :error-message="errorMessage('condition')" @update="updateCondition(item.index, $event)"
					                   @opened="autoOpenConditionIndex = undefined" @cancel-new="form.additionalConditions.splice(item.index, 1)" @remove="form.additionalConditions.splice(item.index, 1)"/>
				<a-button block :class="['scene-editor__add scene-editor__extra-condition-add', { 'scene-editor__add--secondary': quickConditions.length || form.comparisons.length }]" @click="conditionVisible = true">
					<AIcon type="PlusOutlined"/>
					{{ $t('IotSceneLinkage.editor.addCondition') }}
				</a-button>
				</div>
			</section>
			<section :class="['scene-editor__section scene-editor__rule-group scene-editor__rule-group--action', { 'scene-editor__invalid': hasError('action') || hasError('notify') }]">
				<header class="scene-editor__rule-group-header"><AIcon class="scene-editor__section-symbol" type="PlayCircleOutlined" aria-hidden="true" /><h3>{{ $t('IotSceneLinkage.editor.actionSectionTitle') }}</h3><a-tooltip :title="$t('IotSceneLinkage.editor.actionGroupDescription')"><a-button type="text" size="small" :aria-label="$t('IotSceneLinkage.editor.actionGroupDescription')"><AIcon type="QuestionCircleOutlined" /></a-button></a-tooltip></header>
				<div class="scene-editor__rule-group-body">
					<p v-if="!form.actions.length && !legacyAlarmActionReadOnly" class="scene-editor__empty-hint">{{ $t('IotSceneLinkage.editor.actionEmptyHint') }}</p>
					<template v-for="(action, index) in form.actions" :key="index">
					<a-alert v-if="action.type === PROCESS_EXECUTOR" type="warning" show-icon :message="$t('IotSceneLinkage.operations.unavailable')" />
					<NotifyActionRow
						v-else-if="action.type === 'sceneNotify'"
						:action="action"
						:index="index"
						:auto-open="autoOpenActionIndex === index"
						:methods="notifyMethods"
						:users="notifyUsers"
						:methods-loading="notifyMethodsLoading"
						:users-loading="notifyUsersLoading"
						:users-has-more="(notifyUsersPageIndex + 1) * 20 < notifyUsersTotal"
						:invalid="hasError('notify') && hasIncompleteNotifyAction(action)"
						@change="updateAction(index, $event)"
						@method-change="changeNotifyMethod(index, $event)"
						@load-users="loadNotifyUsers"
						@load-more-users="loadNotifyUsers(false)"
						@opened="autoOpenActionIndex = undefined"
						@cancel-new="form.actions.splice(index, 1)"
						@remove="form.actions.splice(index, 1)"
					/>
					<DeviceActionRow v-else-if="action.type === 'device'" :action="action" :index="index" :auto-open="autoOpenActionIndex === index"
					                 @opened="autoOpenActionIndex = undefined" @cancel-new="form.actions.splice(index, 1)" @update="updateAction(index, $event)" @remove="form.actions.splice(index, 1)"/>
					<SceneNodeCard v-else :title="$t(`IotSceneLinkage.action.${action.type}`)" :icon="actionIcon(action.type)" :number="index + 1">
						<template #actions><a-tooltip :title="$t('IotSceneLinkage.action.edit')"><a-button type="text" :aria-label="$t('IotSceneLinkage.action.edit')" @click="action.type === 'collector' ? openCollectorAction(index) : openDelayEditor(index)"><AIcon type="EditOutlined"/></a-button></a-tooltip><a-button type="text" danger :aria-label="$t('IotSceneLinkage.action.delete')" :title="$t('IotSceneLinkage.action.delete')" @click="form.actions.splice(index, 1)"><AIcon type="DeleteOutlined"/></a-button></template>
						<SceneActionSummary :action="{ executor: action.type, delay: action, collector: action.config, options: action.options }" />
					</SceneNodeCard>
				</template>
					<article v-if="legacyAlarmActionReadOnly" class="scene-editor__rule-card scene-editor__rule-card--action scene-editor__action-row--readonly"><header><span class="scene-editor__action-icon"><AIcon type="AlertOutlined"/></span><strong>{{ $t('IotSceneLinkage.summary.legacyAlarmAction') }}</strong></header><div class="scene-editor__rule-card-description">{{ $t('IotSceneLinkage.message.legacyConfigurationUnsupported') }}</div></article>
				<a-button block
				          :class="['scene-editor__add', { 'scene-editor__invalid': hasError('action') || hasError('notify'), 'scene-editor__add--secondary': form.actions.length || legacyAlarmActionReadOnly }]"
				          @click="actionPickerVisible = true">
					<AIcon type="PlusOutlined"/>
					{{ $t('IotSceneLinkage.editor.addAction') }}
				</a-button>
				<p v-if="hasError('action') || hasError('notify')" class="scene-editor__error-message">
					{{ errorMessage(validation.field) }}</p>
				</div>
			</section>
                </template>
					<details v-if="isMulti || form.triggerKind !== 'state'" class="scene-editor__debounce-panel" :open="form.legacyActions || hasAiEventRecognitionRule || hasError('condition')">
                <summary><AIcon type="ClockCircleOutlined" />{{ timeSummary }}<AIcon type="DownOutlined" /></summary>
                <div class="scene-editor__sidebar-section">
						<div class="scene-editor__sidebar-title"><AIcon class="scene-editor__section-symbol" type="SettingOutlined" aria-hidden="true" />
							<span>{{ $t('IotSceneLinkage.debounce.settings') }} <a-tooltip :title="$t('IotSceneLinkage.debounce.hint')"><a-button type="text" size="small" :aria-label="$t('IotSceneLinkage.debounce.hint')"><AIcon type="QuestionCircleOutlined"/></a-button></a-tooltip></span>
							<a-switch v-model:checked="form.debounceEnabled" :aria-label="$t('IotSceneLinkage.debounce.settings')"/>
						</div>
						<a-alert v-if="hasAiEventRecognitionRule" class="scene-editor__debounce-conflict" type="error" show-icon :message="$t('IotSceneLinkage.debounce.aiEventConflict')" />
						<div v-if="form.debounceEnabled" class="scene-editor__trigger-settings-fields">
							<div class="scene-editor__sidebar-field">
								<label>{{ $t('IotSceneLinkage.debounce.effectivePeriod') }}</label>
								<EffectivePeriodSelect v-model="timeRangeCondition"/>
								<small>{{ effectivePeriodHint }}</small>
							</div>
							<div class="scene-editor__sidebar-field">
								<label>{{ $t('IotSceneLinkage.debounce.frequency') }}</label>
								<a-select v-model:value="debounceIntervalPreset" :disabled="hasAiEventRecognitionRule" :options="debouncePresetOptions"/>
								<small :class="{ 'scene-editor__field-warning': hasAiEventRecognitionRule }">{{ hasAiEventRecognitionRule ? $t('IotSceneLinkage.debounce.aiEventConflict') : debounceFrequencyHint }}</small>
							</div>
							<div class="scene-editor__sidebar-field">
								<label>{{ $t('IotSceneLinkage.debounce.continuous') }}</label>
								<a-select v-model:value="debounceContinuousPreset" :disabled="hasAiEventRecognitionRule" :options="debouncePresetOptions"/>
								<small :class="{ 'scene-editor__field-warning': hasAiEventRecognitionRule }">{{ hasAiEventRecognitionRule ? $t('IotSceneLinkage.debounce.aiEventConflict') : debounceContinuousHint }}</small>
							</div>
						</div>
					</div>
            </details>
            </SceneEditorWorkspace>
			<SceneEditorFooter>
				<a-button @click="menuStore.jumpPage(sceneRouteKey)">{{ $t('IotSceneLinkage.action.cancel') }}</a-button>
				<j-permission-button type="primary" :hasPermission="savePermission" :loading="saving" @click="save">{{
						$t('IotSceneLinkage.action.saveScene')
					}}
				</j-permission-button>
			</SceneEditorFooter>
		</main>
		<TriggerPickerModal v-if="form.legacyActions || addingMultiTrigger" :open="triggerPickerVisible" :options="availableTriggerOptions" @cancel="cancelTriggerPicker"
		                    @select="selectTriggerFromPicker"/>
		<ActionPickerModal :open="actionPickerVisible" :actions="quickActions" @cancel="actionPickerVisible = false" @select="selectAction" />
		<CollectorActionModal
			v-if="collectorActionIndex !== undefined"
			:name="collectorActionIndex"
			:value="form.actions[collectorActionIndex]?.config"
			:options="form.actions[collectorActionIndex]?.options"
			@cancel="collectorActionIndex = undefined"
			@save="saveCollectorAction"
		/>
		<DeviceScopeModal :open="scopeVisible" :title="scopeDialogTitle" :width="1180" :product-id="form.productId"
		                  :model-value="{ selector: form.allDevices ? 'all' : form.dynamicScope ? form.dynamicScopeType : 'fixed', selectorValues: form.dynamicScope ? form.groupIds.map(value => ({ value })) : form.deviceIds.map((value, index) => ({ value, name: form.scopeOptions.names?.[index] })), options: form.scopeOptions, productId: form.productId, productName: form.productName }"
		                  :validate="validateDeviceTrigger"
		                  @cancel="cancelTriggerScope" @select-devices="selectTriggerDevices" @save="saveTriggerScope">
			<template #configuration="{ hasSelection }">
				<div class="scene-editor__device-trigger-config">
					<a-form layout="vertical">
            <p v-if="hasSelection && metadataLoading" role="status">{{ $t('IotSceneLinkage.message.metadataLoading') }}</p>
            <p v-else-if="hasSelection && metadataFailed" role="alert">{{ $t('IotSceneLinkage.message.metadataLoadFailed') }} <a-button type="link" @click="reloadMetadata">{{ $t('IotSceneLinkage.action.retry') }}</a-button></p>
						<template v-if="hasSelection">
							<a-form-item :label="$t('IotSceneLinkage.form.triggerType')">
								<a-select class="scene-editor__device-trigger-type" :value="selectedDeviceTriggerKind" :options="deviceTriggerKinds" :loading="metadataLoading" :disabled="metadataLoading || metadataFailed" :placeholder="$t('IotSceneLinkage.placeholder.triggerType')" popup-class-name="scene-editor__resource-dropdown scene-editor__device-trigger-dropdown" :dropdown-match-select-width="true" @change="changeDeviceTriggerKind">
									<template #option="option"><div class="scene-editor__device-trigger-option"><span><AIcon :type="optionValue(option).icon" /></span><div><b>{{ optionValue(option).label }}</b><a-tooltip :title="optionValue(option).description"><small>{{ optionValue(option).description }}</small></a-tooltip></div></div></template>
								</a-select>
							</a-form-item>
							<a-form-item v-if="selectedDeviceTriggerKind === 'property'" :label="$t('IotSceneLinkage.condition.current')">
								<a-space direction="vertical" class="scene-editor__device-trigger-fields">
									<ThingModelSelect v-model="form.propertyId" :options="propertyOptions" :placeholder="$t('IotSceneLinkage.placeholder.property')" @change="updateTriggerProperty"/>
									<a-select v-if="form.legacyActions || isMulti || form.termType !== 'notnull'" v-model:value="form.termType" :options="termOptions"/>
									<ThingModelValueInput v-if="form.termType !== 'notnull'" v-model="form.termValue" :value-type="selectedProperty?.valueType" :unit="selectedProperty?.unit"/>
								</a-space>
							</a-form-item>
							<a-form-item v-else-if="selectedDeviceTriggerKind === 'event'" :label="$t('IotSceneLinkage.form.event')">
								<a-space direction="vertical" class="scene-editor__device-trigger-fields">
									<ThingModelSelect v-model="form.eventId" :options="eventOptions" :placeholder="$t('IotSceneLinkage.placeholder.event')" @change="updateTriggerEvent"/>
									<template v-if="form.eventId">
										<ThingModelSelect v-model="form.eventOutputId" :options="eventOutputOptions" :placeholder="$t('IotSceneLinkage.placeholder.eventOutput')" @change="updateTriggerEventOutput"/>
										<a-select v-if="showEventTerm" v-model:value="form.eventTermType" :options="eventTermOptions"/>
										<ThingModelValueInput v-if="showEventTerm && form.eventTermType !== 'notnull'" v-model="form.eventTermValue" :value-type="selectedEventOutput?.valueType" :placeholder="$t('IotSceneLinkage.placeholder.eventOutputValue')"/>
									</template>
								</a-space>
							</a-form-item>
							<a-form-item v-else-if="selectedDeviceTriggerKind === 'state'" :label="$t('IotSceneLinkage.stateCondition.label')">
								<DeviceStateTriggerRow v-model:state="form.deviceState" v-model:mode="form.deviceStateTriggerMode"
								                       v-model:sustained-time="form.deviceStateSustainedTime" :removable="false"/>
							</a-form-item>
						</template>
					</a-form>
				</div>
			</template>
			<template v-if="selectedDeviceTriggerKind" #preview><span v-if="(form.triggerKind === 'property' && (!form.propertyId || !hasTriggerTerm(form.termType, form.termValue))) || (form.triggerKind === 'event' && !form.eventId)">{{ $t('IotSceneLinkage.message.completeDeviceTrigger') }}</span><SceneTriggerSummary v-else :form="form" /></template>
		</DeviceScopeModal>
		<AlarmStateConditionModal
			v-if="form.triggerKind === 'alarm'"
			:open="triggerEditorVisible"
			:source-kind="form.alarm.sourceKind === 'visual-ai' ? 'visual-ai' : 'iot-device'"
			mode="trigger"
			:model-value="form.alarm"
			@update:model-value="form.alarm = $event"
			@cancel="cancelTriggerEditor"
			@save="saveTriggerEditor"
		/>
		<template v-else-if="form.triggerKind === 'metric'">
            <MetricTriggerModal v-if="triggerEditorVisible" :value="form.metric" @cancel="cancelTriggerEditor"
                                @confirm="selection => { form.metric = selection; saveTriggerEditor() }" />
        </template>
		<CollectorTriggerModal
			v-else-if="form.triggerKind === 'collector' && triggerEditorVisible"
			:value="form.collector"
			:options="form.collectorOptions || {}"
			@cancel="cancelTriggerEditor"
			@save="saveCollectorTrigger"
		/>
		<AiEventTriggerRow
			v-else-if="form.triggerKind === 'ai-event'"
			:open="triggerEditorVisible"
			:model-value="form.aiEvent"
			@confirm="confirmAiEventTrigger"
			@cancel="cancelTriggerEditor"
		/>
		<a-modal v-else :open="triggerEditorVisible" :width="720" :mask-closable="false" @cancel="cancelTriggerEditor" @ok="saveTriggerEditor">
			<template #title>
				<div v-if="isTimerTrigger" class="scene-editor__timer-modal-title"><strong>{{ $t('IotSceneLinkage.triggerCategory.timer') }}</strong><small>{{ $t('IotSceneLinkage.triggerCategoryDesc.timer') }}</small></div>
				<span v-else>{{ triggerText }}</span>
			</template>
			<p v-if="triggerEditorError" class="scene-editor__error-message" role="alert">{{ $t(triggerEditorError) }}</p>
            <div class="scene-editor__trigger-editor">
				<template v-if="isTimerTrigger">
					<section class="scene-editor__timer-methods">
						<label>{{ $t('IotSceneLinkage.timer.executionMethod') }}</label>
						<div class="scene-editor__timer-method-list">
                            <div v-for="item in timerMethodOptions" :key="item.value" :class="['scene-editor__timer-method', { 'is-selected': form.triggerKind === item.value }]">
                              <a-button type="text" :aria-pressed="form.triggerKind === item.value" @click="changeTimerTriggerKindValue(item.value)"><AIcon :type="item.icon" /><b>{{ item.label }}</b></a-button>
                              <a-tooltip :title="item.description"><a-button type="text" size="small" :aria-label="item.description"><AIcon type="QuestionCircleOutlined" /></a-button></a-tooltip>
                            </div>
						</div>
					</section>
					<section class="scene-editor__timer-fields">
					<template v-if="form.triggerKind === 'repeat'">
						<label>{{ $t('IotSceneLinkage.timer.repeatFrequency') }}</label>
					<a-radio-group v-model:value="form.repeatMode">
						<a-radio-button value="daily">{{ $t('IotSceneLinkage.repeat.daily') }}</a-radio-button>
						<a-radio-button value="weekdays">{{ $t('IotSceneLinkage.repeat.weekdays') }}</a-radio-button>
						<a-radio-button value="weekends">{{ $t('IotSceneLinkage.repeat.weekends') }}</a-radio-button>
						<a-radio-button value="custom">{{ $t('IotSceneLinkage.repeat.custom') }}</a-radio-button>
					</a-radio-group>
					<a-time-picker style="width: 128px; max-width: 100%" v-model:value="repeatTime" :class="{ 'scene-editor__invalid': hasError('repeat') }" format="HH:mm" value-format="HH:mm"/>
						<small>{{ $t('IotSceneLinkage.timer.repeatTimeHint') }}</small>
					<div v-if="form.repeatMode === 'custom'" :class="['scene-editor__custom-repeat', { 'scene-editor__invalid': hasError('repeat') }]">
						<a-radio-group v-model:value="form.repeatCustomMode" @change="changeRepeatCustomMode">
							<a-radio-button value="weekly">{{ $t('IotSceneLinkage.repeat.weekly') }}</a-radio-button>
							<a-radio-button value="monthly">{{ $t('IotSceneLinkage.repeat.monthly') }}</a-radio-button>
						</a-radio-group>
						<a-checkbox-group v-if="form.repeatCustomMode === 'weekly'" v-model:value="form.repeatWeekdays" class="scene-editor__repeat-options" :options="weekOptions"/>
						<a-checkbox-group v-else v-model:value="form.repeatMonthDays" class="scene-editor__repeat-options scene-editor__month-days" :options="monthDayOptions"/>
					</div>
					</template>
					<template v-else-if="form.triggerKind === 'date'">
						<label>{{ $t('IotSceneLinkage.timer.executionTime') }}</label>
					<a-date-picker style="width: 240px; max-width: 100%" v-model:value="form.dateTime" :class="{ 'scene-editor__invalid': hasError('date') }" show-time value-format="YYYY-MM-DD HH:mm:ss"/>
					<small>{{ $t('IotSceneLinkage.editor.dateExecutionHint') }}</small>
					</template>
					<template v-else>
						<label>{{ $t('IotSceneLinkage.timer.intervalFrequency') }}</label>
					<div class="scene-editor__timer-interval-input"><span>{{ $t('IotSceneLinkage.editor.every') }}</span><a-input-number v-model:value="form.interval" :min="1"/><a-select v-model:value="form.intervalUnit" popup-class-name="scene-editor__compact-dropdown" :dropdown-match-select-width="false" :options="units"/><span>{{ $t('IotSceneLinkage.editor.triggerOnce') }}</span></div>
					<small>{{ $t('IotSceneLinkage.timer.intervalDescription') }}</small>
					</template>
					</section>
					<SceneConfigPreview><SceneTriggerSummary :form="form" /></SceneConfigPreview>
				</template>
			</div>
		</a-modal>
		<ConditionPickerModal
			:open="conditionVisible" :legacy="form.legacyActions"
            @compare="conditionVisible = false; comparisonIndex = form.comparisons.length"
			:supported-triggers="supportedTriggers"
			:supported-actions="supportedActions"
			@cancel="conditionVisible = false"
			@select="addCondition"
			@select-alarm-source="addAlarmCondition"
		/>
		<a-modal :open="delayEditorVisible" :title="$t('IotSceneLinkage.action.delay')" :width="480" :mask-closable="false" @cancel="cancelDelayEditor" @ok="saveDelayEditor">
      <a-form layout="vertical"><DelayDurationField v-model:time="delayDraft.time" v-model:unit="delayDraft.unit" :submitted="delaySubmitted" /></a-form>
      <SceneConfigPreview><SceneActionSummary :action="{ executor: 'delay', delay: delayDraft }" /></SceneConfigPreview>
		</a-modal>
        </a-config-provider>
	</j-page-container>
</template>
<script setup lang="ts">
import { deviceKinds, resetDeviceFields, isDeviceKind } from './deviceTrigger'
import SceneConfigPreview from './components/SceneConfigPreview.vue'
import SceneEditorFooter from './components/SceneEditorFooter.vue'
import DelayDurationField from './components/DelayDurationField.vue'
import SceneTriggerSummary from './components/SceneTriggerSummary.vue'
import { parseProductMetadata, useProductMetadata, type ProductMetadata } from './useProductMetadata'
import { quickTimerValidation } from './quickTimerValidation'
import { useSceneDraftChanges, useSceneLeaveGuard } from './useSceneLeaveGuard'
import SceneActionSummary from './components/SceneActionSummary.vue'
import { computed, nextTick, provide, reactive, ref, watch } from 'vue'
import { once } from 'lodash-es'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Modal } from 'ant-design-vue'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { createSceneLinkage, getProduct, getSceneDetail, queryCurrentSceneNotifyUser, queryProtocolUnits, querySceneNotifyMethods, querySceneNotifyUsers, querySceneSupportedActions, querySceneSupportedTriggers, updateSceneLinkage, type SceneNotifyMethod, type SceneNotifyUser, type SceneProviderInfo } from '../../../api/scene-linkage'
import { canReceiveProfileBackedNotification, getNotifyUserOrganization, mergeNotifyUsersById } from '../../../utils/notifyUser'
import { PROCESS_EXECUTOR, applyMultiTriggerForm, buildRequest, defaultForm, ensureSceneIds, fixedTriggerDevice, hasTriggerTerm, formatSceneDuration, MULTI_TRIGGER_PROVIDERS, normalizeResult, toForm, type SceneActionForm, type SceneConditionForm, type SceneEditorMode, type SceneLinkageForm, type SceneMultiTriggerForm, type SceneTimeRange, type SceneTriggerKind } from '../utils'
import DetailedSceneEditor from './detail/DetailedSceneEditor.vue'
import { createClearedDetailedDraft, mergeDetailedDraft, mergeQuickDraft, resolveInitialEditorMode, resolveLockedTriggerProviders, type SceneRuleRecord } from './editorMode'
import { changeSceneNotifyMethod, isSceneNotifyConfigured, requiresSceneNotifyRecipients } from '../../../utils/sceneNotify'
import IotAlarmTargetSelect, { type IotAlarmTargetSelectOption, type IotAlarmTargetSelectQuery } from './alarm/IotAlarmTargetSelect.vue'
import { getSceneCompatibility, isValidCollectorTrigger, isValidCollectorAction } from '../sceneCompatibility'
import { sceneTriggerOptions } from './triggerPickerOptions'
import { hasUnsupportedLegacyAction, hasUnsupportedLegacyAlarmAction } from '../sceneRule'
import ActionPickerModal from './components/ActionPickerModal.vue'
import { ProcessEditor, ProcessPhrase } from '@jetlinks-web-core/components'
import { targetReader } from '@jetlinks-web-core/components/ProcessEditor/model'
import { checkConditions, eventOutputs, triggerFieldOptions, usesTriggerReading, withTriggerFields } from './operations/service'
import ComparisonEditor from './operations/ComparisonEditor.vue'
import type { Comparison } from './operations/conditions'
import { useSceneOperations } from './operations/useSceneOperations'
import CollectorActionModal from '../../Scene/Save/action/Collector/index.vue'
import CollectorTriggerModal from '../../Scene/Save/Collector/AddModal.vue'
import type { TriggerCollector } from '../../Scene/typings'
import ConditionPickerModal from './components/ConditionPickerModal.vue'
import DeviceActionRow from './components/DeviceActionRow.vue'
import SceneNodeCard from './components/SceneNodeCard.vue'
import { triggerNodeTitle } from './triggerNodeSummary'
import InputEditable from '@jetlinks-web-core/components/Editable/InputEditable.vue'
import DeviceTriggerSentence from './components/DeviceTriggerSentence.vue'
import DeviceStateTriggerRow from './components/DeviceStateTriggerRow.vue'
import type { DeviceOption } from './deviceScopeTree'
import DeviceScopeModal, { type DeviceScope } from './components/DeviceScopeModal.vue'
import MultiTriggerCard from './components/MultiTriggerCard.vue'
import SceneConditionRow from './components/SceneConditionRow.vue'
import MetricTriggerModal from './components/MetricTriggerModal.vue'
import { currentMetric } from './operations/service'
import AlarmStateConditionModal from './components/AlarmStateConditionModal.vue'
import AiEventTriggerRow from './components/AiEventTriggerRow.vue'
import NotifyActionRow from './components/NotifyActionRow.vue'
import SceneEditorWorkspace from './components/SceneEditorWorkspace.vue'
import { summaryPartsText } from './summaryParts'
import SceneRuleSummary from './components/SceneRuleSummary.vue'
import EffectivePeriodSelect from './components/EffectivePeriodSelect.vue'
import ThingModelSelect from './components/ThingModelSelect.vue'
import ThingModelValueInput from './components/ThingModelValueInput.vue'
import TriggerPickerModal from './components/TriggerPickerModal.vue'
import { formatDeviceScopeText, formatDeviceScopeTitle, formatProductScopeText, toTriggerScopeValue } from './deviceScopeLabel'
import { loadQuickActionVariables, resolveSceneConditionColumns } from './sceneConditionColumns'
import { getTermTypes, sceneUnitLabel, setThingModelUnitNames, toThingModelOptions } from './thingModel'
import { useMultiSceneTrigger } from './useMultiSceneTrigger'
import { useScenePermission } from '@rule-engine-manager-ui/hook/usePermission'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
const notifyUsersPageIndex = ref(-1)
const notifyUsersTotal = ref(0)
// 编辑器由 SaaS 与私有化两套菜单进入，新增和编辑分别对应各自菜单的动作码。
const sceneRoutePermissionKey = computed(() => String(route.name || permissionKey).replace(/\/Editor$/, ''))
const savePermission = computed(() => `${sceneRoutePermissionKey.value}:${route.params.id ? 'update' : 'add'}`)
// 新编辑路由按当前菜单分别使用 SaaS 的 add/update 与私有化菜单的 add/update 动作权限。
const route = useRoute(); const { t } = useI18n(); const permissionKey = useScenePermission(); const menuStore = useMenuStore(); const sceneRouteKey = computed(() => String(route.name || permissionKey).replace(/\/Editor$/, '')); const form = reactive<SceneLinkageForm>(defaultForm()); const { metadata: productMetadata, loading: metadataLoading, failed: metadataFailed, load: reloadMetadata, useInstance } = useProductMetadata(() => form.productId, getProduct, () => fixedTriggerDevice(form)); const properties = computed(() => productMetadata.value.properties); const events = computed(() => productMetadata.value.events); const saving = ref(false); const triggerPickerVisible = ref(false); const actionPickerVisible = ref(false); const scopeVisible = ref(false); const conditionVisible = ref(false); const delayEditorVisible = ref(false); const delayEditingIndex = ref<number>(); const delayCreating = ref(false); const delayDraft = reactive<{ time: number | null; unit: 'seconds' | 'minutes' | 'hours' }>({ time: 1, unit: 'seconds' }); const autoOpenActionIndex = ref<number>(); const autoOpenConditionIndex = ref<number>(); const notifyMethods = ref<SceneNotifyMethod[]>([]); const notifyUsers = ref<SceneNotifyUser[]>([]); const notifyMethodsLoading = ref(false); const notifyUsersLoading = ref(false);
const triggerProviders = ref<SceneProviderInfo[]>([])
const actionProviders = ref<SceneProviderInfo[]>([])
const supportedTriggers = computed(() => triggerProviders.value.map(item => item.provider))
const supportedActions = computed(() => actionProviders.value.map(item => item.provider))
const validation = reactive({ field: '', message: '' })
// 新建也需等待能力清单初始化，避免用户切到详细模式后被 init 的默认值覆盖。
const loadingScene = ref(true); const editorMode = ref<SceneEditorMode>('quick'); const originalSnapshot = ref<SceneRuleRecord>({}); const quickProjectionBase = ref<SceneRuleRecord>({}); const canonicalDraft = ref<SceneRuleRecord>({}); const quickResetFromDetailed = ref(false); const legacyAlarmActionReadOnly = ref(false)
const quickChanges = useSceneDraftChanges(() => form)
// 私有化历史规则保留原编辑器。新场景和过程场景不会切回串行动作。
const showEditorModeSwitch = computed(() => isPrivateDeployment() && !!route.params.id &&
  (editorMode.value === 'detail' || form.legacyActions))
const detailDirty = ref(false)
// 确认切换模式会清空配置，仍属于尚未保存的修改，不能被目标模式的新基线抹去。
const modeResetDirty = ref(false)
const comparisonIndex = ref<number>()
const nameEdit = ref<InstanceType<typeof InputEditable>>()
const descriptionEdit = ref<InstanceType<typeof InputEditable>>()
async function commitHeading() {
  return await nameEdit.value?.commit() !== false && await descriptionEdit.value?.commit() !== false
}
const pendingQuickEdits = computed(() => nameEdit.value?.dirty || descriptionEdit.value?.dirty
  || operations.dirty.value || comparisonIndex.value !== undefined)
const hasUnsavedChanges = computed(() => !loadingScene.value && (modeResetDirty.value
  || (editorMode.value === 'detail' ? detailDirty.value : pendingQuickEdits.value || quickChanges.dirty.value)))
const detailedEditor = ref<InstanceType<typeof DetailedSceneEditor>>()
const delaySubmitted = ref(false)
const triggerEditorError = ref<string>()
useSceneLeaveGuard(() => hasUnsavedChanges.value, () => saving.value, t, async () => {
  if (editorMode.value === 'detail') {
    const draft = await detailedEditor.value?.validateDraft()
    return draft ? saveDetailed(draft, false) : false
  }
  return Boolean(await save(false))
})
// 编辑态允许重配触发器的具体条件，但 Provider 必须保持为首次保存时的类型。
const lockedTriggerProviders = computed(() => route.params.id
  ? resolveLockedTriggerProviders(originalSnapshot.value)
  : [])
const lockedTriggerRoot = computed(() => route.params.id
  ? String(originalSnapshot.value.triggerType || originalSnapshot.value.trigger?.type || '')
  : '')
// 触发设置中的生效时段使用独立标记，避免覆盖用户添加的其他时间条件。
const timeRangeCondition = computed<SceneTimeRange[]>({
  get: () => form.additionalConditions.find((condition): condition is Extract<SceneConditionForm, { type: 'timeRange' }> => condition.type === 'timeRange' && condition.source === 'effective-period')?.ranges || [],
  set: (ranges) => {
    const index = form.additionalConditions.findIndex(condition => condition.type === 'timeRange' && condition.source === 'effective-period')
    if (ranges.length) {
      if (index > -1) form.additionalConditions[index] = { type: 'timeRange', ranges, source: 'effective-period' }
      else form.additionalConditions.unshift({ type: 'timeRange', ranges, source: 'effective-period' })
    } else if (index > -1) form.additionalConditions.splice(index, 1)
  },
})
const quickConditions = computed(() => form.additionalConditions
  .map((condition, index) => ({ condition, index }))
  .filter(({ condition }) => condition.type !== 'timeRange' || condition.source !== 'effective-period'))
const debouncePresetValues = [10, 30, 60, 300, 600, 1800]
const debounceTimeLabel = (value: number) => formatSceneDuration(t, value)
const debouncePresetOptions = computed(() => [
  { value: 'unlimited', label: t('IotSceneLinkage.debounce.unlimited') },
  ...debouncePresetValues.map(value => ({ value: String(value), label: debounceTimeLabel(value) })),
  ...(form.debounceLimitEnabled && !debouncePresetValues.includes(form.debounceTime)
    ? [{ value: String(form.debounceTime), label: t('IotSceneLinkage.debounce.legacyPreset', { time: debounceTimeLabel(form.debounceTime) }), disabled: true }]
    : []),
])
const toDebouncePreset = (value: number) => String(value)
/** Frequency and continuous duration use the same ShakeLimit field, so the two quick controls are mutually exclusive. */
const debounceIntervalPreset = computed<string>({
  get: () => form.debounceLimitEnabled && form.debounceMode === 'interval' ? toDebouncePreset(form.debounceTime) : 'unlimited',
  set: value => {
    if (value === 'unlimited') {
      if (form.debounceMode === 'interval') form.debounceLimitEnabled = false
      return
    }
    form.debounceLimitEnabled = true
    form.debounceMode = 'interval'
    form.debounceTime = Number(value)
  },
})
const debounceContinuousPreset = computed<string>({
  get: () => form.debounceLimitEnabled && form.debounceMode === 'continuous' ? toDebouncePreset(form.debounceTime) : 'unlimited',
  set: value => {
    if (value === 'unlimited') {
      if (form.debounceMode === 'continuous') form.debounceLimitEnabled = false
      return
    }
    form.debounceLimitEnabled = true
    form.debounceMode = 'continuous'
    form.debounceTime = Number(value)
  },
})
const hasFrequencyLimit = computed(() => form.debounceLimitEnabled && form.debounceMode === 'interval')
const hasContinuousLimit = computed(() => form.debounceLimitEnabled && form.debounceMode === 'continuous')
const hasAiEventRecognitionRule = computed(() => form.triggerKind === 'ai-event' && Boolean(form.aiEvent.recognitionRule))
const debounceFrequencyHint = computed(() => hasFrequencyLimit.value
  ? t('IotSceneLinkage.debounce.frequencyHint', { time: debounceTimeLabel(form.debounceTime) })
  : hasContinuousLimit.value
    ? t('IotSceneLinkage.debounce.exclusiveFrequencyHint')
    : t('IotSceneLinkage.debounce.frequencyUnlimitedHint'))
const debounceContinuousHint = computed(() => hasContinuousLimit.value
  ? t('IotSceneLinkage.debounce.continuousHint', { time: debounceTimeLabel(form.debounceTime) })
  : hasFrequencyLimit.value
    ? t('IotSceneLinkage.debounce.exclusiveContinuousHint')
    : t('IotSceneLinkage.debounce.continuousUnlimitedHint'))
const timeSummary = computed(() => {
  if (!form.debounceEnabled) return t('IotSceneLinkage.sentence.time')
  const hours = timeRangeCondition.value.map(range => range.start + ' – ' + range.end).join(' / ')
  const limit = form.debounceLimitEnabled && t('IotSceneLinkage.debounce.summary.' + form.debounceMode,
    { time: debounceTimeLabel(form.debounceTime) })
  return [hours || t('IotSceneLinkage.sentence.allDay'), limit].filter(Boolean).join(' · ')
})
const effectivePeriodHint = computed(() => {
  const [range] = timeRangeCondition.value
  if (!range) return t('IotSceneLinkage.debounce.effectivePeriodAllHint')
  if (range.start === '08:00' && range.end === '20:00') return t('IotSceneLinkage.debounce.effectivePeriodDaytimeHint')
  if (range.start === '20:00' && range.end === '08:00') return t('IotSceneLinkage.debounce.effectivePeriodNightHint')
  return t('IotSceneLinkage.debounce.effectivePeriodCustomHint', range)
})
const { activeMultiTriggerIndex, addingMultiTrigger, isMulti, showMultiTriggerControl, multiTriggerDisabledReason, canAddMultiTrigger, addMultiTrigger: beginMultiTrigger, cancelTriggerPicker: resetMultiTriggerPicker, removeMultiTrigger, selectMultiTrigger, selectTrigger: selectMultiTriggerKind } = useMultiSceneTrigger(form, supportedTriggers, () => { void loadMetadata(true) }, () => Boolean(route.params.id), clearTrigger)
const reportTerms = (type: Parameters<typeof getTermTypes>[0]) => ['notnull', ...getTermTypes(type)]
const hasTrigger = computed(() => Boolean(form.triggerKind)); const isEditing = computed(() => Boolean(route.params.id)); const isDevice = computed(() => isDeviceKind(form.triggerKind)); const repeatTime = computed({ get: () => form.repeatTime, set: (value: string) => form.repeatTime = value }); const units = computed(() => ['seconds', 'minutes', 'hours'].map(value => ({ value, label: t(`IotSceneLinkage.unit.${value}`) }))); const weekOptions = computed(() => ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((day, index) => ({ value: index + 1, label: t(`IotSceneLinkage.weekday.${day}`) }))); const monthDayOptions = computed(() => Array.from({ length: 31 }, (_, index) => ({ value: index + 1, label: t('IotSceneLinkage.monthDay', { day: index + 1 }) }))); const propertyOptions = computed(() => triggerFieldOptions(properties.value, form.legacyActions)); const eventOptions = computed(() => toThingModelOptions(events.value, 'event')); const selectedProperty = computed(() => propertyOptions.value.find(item => item.value === form.propertyId)); const termOptions = computed(() => reportTerms(selectedProperty.value?.valueType).map(value => ({ value, label: t(`IotSceneLinkage.term.${value}`) }))); const triggerText = computed(() => hasTrigger.value ? t(`IotSceneLinkage.trigger.${form.triggerKind}`) : t('IotSceneLinkage.rule.noTrigger')); const actionText = computed(() => form.actions.length ? form.actions.map(action => t(`IotSceneLinkage.action.${action.type}`)).join('、') : t('IotSceneLinkage.rule.noAction')); const scopeText = computed(() => formatDeviceScopeText(t, toTriggerScopeValue(form), { emptyText: t('IotSceneLinkage.placeholder.device') })); const scopeTitle = computed(() => formatDeviceScopeTitle(t, toTriggerScopeValue(form), { emptyText: t('IotSceneLinkage.placeholder.device') })); const triggerIcon = computed<{ background: string; color: string; path?: string; type?: string }>(() => ({ metric: { background: '#E8F0FF', color: '#1E5EFF', type: 'LineChartOutlined' }, manual: { background: '#F2F3F5', color: '#4E5969', path: 'M9 1.5 3 9h4l-1 5.5L12 7H8l1-5.5Z' }, repeat: { background: '#E8F0FF', color: '#1E5EFF', path: 'M8 14.5a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13ZM8 4.5V8l2.5 1.5' }, date: { background: '#E6F5EE', color: '#0E8A5F', path: 'M2.5 3.5h11v10h-11ZM2.5 6.5h11M5.5 1.5v3M10.5 1.5v3' }, interval: { background: '#EFEBFF', color: '#6C4FE0', path: 'M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 1.5v3h-3' }, property: { background: '#E6F5EE', color: '#0E8A5F', path: 'M2 12l3.5-3.5 2.5 2.5L14 5M14 5h-3.5M14 5v3.5' }, event: { background: '#FFECF0', color: '#D02F5A', path: 'M1.5 8h3L6 4l3 8 1.5-4h4' }, online: { background: '#E6F5EE', color: '#0E8A5F', type: 'LoginOutlined' }, offline: { background: '#F2F3F5', color: '#4E5969', type: 'LogoutOutlined' }, state: { background: '#EFEBFF', color: '#6C4FE0', type: 'SyncOutlined' }, 'ai-event': { background: '#E8F0FF', color: '#1E5EFF', type: 'RadarChartOutlined' }, collector: { background: '#E8F0FF', color: '#1E5EFF', type: 'DatabaseOutlined' }, alarm: { background: '#FFF1F0', color: '#FF4D4F', type: 'AlertOutlined' } }[form.triggerKind] || { background: '#F2F3F5', color: '#4E5969', type: 'ThunderboltOutlined' })); const hasError = (field: string) => validation.field === field; const errorMessage = (field: string) => hasError(field) ? t(validation.message) : ''
const isTimerTrigger = computed(() => ['repeat', 'interval', 'date'].includes(form.triggerKind))
const timerMethodOptions = computed(() => [
  { value: 'repeat', icon: 'CalendarOutlined', label: t('IotSceneLinkage.timer.fixed'), description: t('IotSceneLinkage.timer.fixedDescription') },
  { value: 'interval', icon: 'SyncOutlined', label: t('IotSceneLinkage.timer.interval'), description: t('IotSceneLinkage.timer.intervalDescription') },
  { value: 'date', icon: 'ClockCircleOutlined', label: t('IotSceneLinkage.timer.once'), description: t('IotSceneLinkage.timer.onceDescription') },
])
const deviceTriggerKinds = computed(() => deviceKinds(propertyOptions.value.length, eventOptions.value.length)
  .map(({ value, icon }) => ({ value, icon, label: t(`IotSceneLinkage.trigger.${value}`), description: t(`IotSceneLinkage.triggerDesc.${value}`) })))
const deviceTriggerChosen = ref(true)
const selectedDeviceTriggerKind = computed(() => !metadataLoading.value && !metadataFailed.value && deviceTriggerChosen.value && deviceTriggerKinds.value.some(item => item.value === form.triggerKind) ? form.triggerKind : undefined)
const deviceTriggerSnapshot = ref<SceneLinkageForm>()
const deviceTriggerWasNew = ref(false)
const pendingMultiTriggerClientId = ref<number>()
const triggerEditorVisible = ref(false)
const triggerEditorSnapshot = ref<SceneLinkageForm>()
const triggerEditorWasNew = ref(false)
const triggerForms = computed(() => isMulti.value ? form.multiTriggers || [] : [form])
const selectedEvent = computed(() => events.value.find(item => item.id === form.eventId))
const eventOutputOptions = computed(() => {
  return triggerFieldOptions(eventOutputs(selectedEvent.value), form.legacyActions)
})
const selectedEventOutput = computed(() => eventOutputOptions.value.find(item => item.value === form.eventOutputId))
const showEventTerm = computed(() => form.legacyActions || isMulti.value || !!form.triggerReading || hasTriggerTerm(form.eventTermType, form.eventTermValue))
const eventTermOptions = computed(() => reportTerms(selectedEventOutput.value?.valueType).map(value => ({ value, label: t(`IotSceneLinkage.term.${value}`) })))
const scopeDialogTitle = computed(() => t('IotSceneLinkage.title.selectDevices'))
type QuickTriggerPickerKind = SceneTriggerKind | 'iot-alarm' | 'visual-alarm'
const triggerOptions = computed(() => sceneTriggerOptions(triggerProviders.value, lockedTriggerProviders.value, t, 'quick'))
const availableTriggerOptions = computed(() => {
  const options = addingMultiTrigger.value
    ? triggerOptions.value.map(item => MULTI_TRIGGER_PROVIDERS.some(provider => provider === item.provider)
      ? item
      : { ...item, disabled: true, disabledReason: 'IotSceneLinkage.message.multiTriggerProviderUnsupported' })
    : triggerOptions.value
  return options
})
const processEditor = ref<InstanceType<typeof ProcessEditor>>()
const operations = useSceneOperations(form, actionProviders, triggerProviders)
const canRemoveTrigger = computed(() => isEditing.value || (form.multiTriggers?.length || 0) > 1)
const comparisonEditors = ref<InstanceType<typeof ComparisonEditor>[]>([])
const newComparison = ref<InstanceType<typeof ComparisonEditor>>()
const editingStep = computed(() => operations.editing.value !== undefined || comparisonIndex.value !== undefined)
function applyComparison(row: Comparison) {
  if (comparisonIndex.value === undefined) return
  updateComparison(comparisonIndex.value, row)
  comparisonIndex.value = undefined
}
function updateComparison(index: number, row?: Comparison) {
  form.comparisons.splice(index, 1, ...(row ? [row] : []))
  clearValidationField('condition')
}
// 仅已有串行动作的场景继续使用原编辑器和宿主提供的动作。
const actionEditors = {
  delay: { icon: 'ClockCircleOutlined', label: 'delay', description: 'delay', open: addDelay },
  device: { icon: 'ControlOutlined', label: 'device', description: 'device', open: () => openAction('device') },
  collector: { icon: 'DatabaseOutlined', label: 'collector', description: 'collector', open: () => openCollectorAction() },
  sceneNotify: { icon: 'NotificationOutlined', label: 'sendNotify', description: 'notify', open: addNotifyAction },
} satisfies Record<Exclude<SceneActionForm['type'], typeof PROCESS_EXECUTOR>, { icon: string; label: string; description: string; open: () => void }>
const actionIcon = (type: keyof typeof actionEditors) => actionEditors[type].icon
const quickActions = computed(() => supportedActions.value
  .filter((type): type is keyof typeof actionEditors => Object.hasOwn(actionEditors, type))
  .map(value => {
    const editor = actionEditors[value]
    return {
      value, icon: editor.icon, open: editor.open,
      label: t(`IotSceneLinkage.action.${editor.label}`),
      description: t(`IotSceneLinkage.actionDesc.${editor.description}`),
    }
  }))
function selectAction(type: string) {
  quickActions.value.find(item => item.value === type)?.open()
}

const collectorActionIndex = ref<number>()
function openCollectorAction(index = form.actions.length) {
  actionPickerVisible.value = false
  collectorActionIndex.value = index
}
function saveCollectorAction(config: Record<string, unknown>, options: Record<string, unknown>) {
  const index = collectorActionIndex.value
  if (index === undefined) return
  // 新增时只在确认后插入，编辑时保留 actionId。
  updateAction(index, { ...form.actions[index], type: 'collector', config, options })
  collectorActionIndex.value = undefined
}
provide('scene-editor-mode', 'quick')
provide('quick-action-variables', (index: number) => loadQuickActionVariables(form, index))

async function loadSceneProviders() {
  // 快速和详细配置使用同一次后端查询结果，切换模式不重复加载动作。
  const [triggers, actions] = await Promise.all([querySceneSupportedTriggers(), querySceneSupportedActions()])
  triggerProviders.value = normalizeResult<SceneProviderInfo>(triggers).data
  actionProviders.value = normalizeResult<SceneProviderInfo>(actions).data
}

// 同一场景的触发器、条件和动作在首次选中设备时共用一次单位查询。
const loadSceneUnits = once(async () => {
  const response = await queryProtocolUnits().catch(() => undefined)
  const units = response?.result ?? response
  if (Array.isArray(units)) setThingModelUnitNames(units)
})
provide('load-scene-units', loadSceneUnits)

async function loadMetadata(open: boolean) { if (open) await reloadMetadata() }
function addMultiTrigger() { beginMultiTrigger(); if (addingMultiTrigger.value) triggerPickerVisible.value = true }
function cancelTriggerPicker() { resetMultiTriggerPicker(); triggerPickerVisible.value = false }
/** 设备触发在统一配置弹窗中编辑；取消时还原打开前的快速表单草稿。 */
function openScope(isNew = false) { deviceTriggerWasNew.value = isNew; deviceTriggerSnapshot.value = JSON.parse(JSON.stringify(form)); deviceTriggerChosen.value = !isNew; scopeVisible.value = true; void loadMetadata(true) }
function cancelTriggerScope() {
  if (deviceTriggerWasNew.value) clearTrigger()
  else if (deviceTriggerSnapshot.value) Object.assign(form, deviceTriggerSnapshot.value)
  deviceTriggerSnapshot.value = undefined
  deviceTriggerWasNew.value = false
  scopeVisible.value = false
  if (form.productId) {
    void loadMetadata(true)
  }
}
/** Non-device triggers share the same modal commit boundary as device triggers. */
function openTriggerEditor(isNew = false) {
  triggerEditorError.value = undefined
  triggerEditorWasNew.value = isNew
  triggerEditorSnapshot.value = JSON.parse(JSON.stringify(form)) as SceneLinkageForm
  triggerEditorVisible.value = true
}
function cancelTriggerEditor() {
  if (triggerEditorWasNew.value) clearTrigger()
  else if (triggerEditorSnapshot.value) Object.assign(form, triggerEditorSnapshot.value)
  triggerEditorSnapshot.value = undefined
  triggerEditorWasNew.value = false
  triggerEditorVisible.value = false
}
function saveCollectorTrigger(collector: TriggerCollector, options: Record<string, unknown>) {
  form.collector = collector
  form.collectorOptions = options
  saveTriggerEditor()
}
function saveTriggerEditor() {
  triggerEditorError.value = quickTimerValidation(form)
  if (triggerEditorError.value) return
  triggerEditorSnapshot.value = undefined
  triggerEditorWasNew.value = false
  triggerEditorVisible.value = false
}
/** 设备行是快速模式唯一的产品来源，切换设备时必须同步清空不属于新产品的物模型配置。 */
function selectTriggerDevices(devices: DeviceOption[]) {
  const [device] = devices
  if (device && form.productId !== device.productId) {
    form.productId = device.productId
    form.productName = device.productName
    deviceTriggerChosen.value = false
    clearScope()
  }
  form.allDevices = form.dynamicScope = false
  form.deviceIds = devices.map(item => item.id)
  form.scopeOptions.names = devices.map(item => item.name)
  if (device) void loadMetadata(true)
}
/** Switching a device trigger type preserves the selected device but discards incompatible thing-model fields. */
function changeDeviceTriggerKind(value: unknown) {
  if (!isDeviceKind(value)) return
  deviceTriggerChosen.value = true
  if (form.triggerKind !== value) Object.assign(form, resetDeviceFields(value))
}
function optionValue(option: any) { return option?.data?.value ? option.data : option }
/** The three timer shapes share one dialog and keep the existing timer serialization unchanged. */
function changeTimerTriggerKind(event: { target?: { value?: unknown } }) {
  const value = event.target?.value
  if (value === 'repeat' || value === 'interval' || value === 'date') form.triggerKind = value
}
function changeTimerTriggerKindValue(value: string) {
  if (value === 'repeat' || value === 'interval' || value === 'date') form.triggerKind = value
}
function saveTriggerScope(scope: DeviceScope) {
  form.productId = scope.productId || form.productId
  form.productName = scope.productName || form.productName
  form.allDevices = false
  form.dynamicScope = false
  form.scopeOptions = { ...scope.options, names: scope.selectorValues.map(item => item.name || item.value) }
  form.deviceIds = scope.selectorValues.map(item => item.value)
  form.groupIds = []
  deviceTriggerSnapshot.value = undefined
  deviceTriggerWasNew.value = false
  scopeVisible.value = false
}
/** Keep incomplete thing-model selections inside the device shell instead of creating an invalid rule card. */
function validateDeviceTrigger() {
  if (!selectedDeviceTriggerKind.value) {
    onlyMessage(t('IotSceneLinkage.message.chooseDeviceTrigger'), 'warning')
    return false
  }
  if (form.triggerKind === 'property' && (!propertyOptions.value.some(item => item.value === form.propertyId) || !hasTriggerTerm(form.termType, form.termValue))) {
    onlyMessage(t('IotSceneLinkage.message.propertyRequired'), 'warning')
    return false
  }
  if (form.triggerKind === 'event' && !eventOptions.value.some(item => item.value === form.eventId)) {
    onlyMessage(t('IotSceneLinkage.message.eventRequired'), 'warning')
    return false
  }
  return true
}
function applyAlarmSource(target: { alarm: SceneLinkageForm['alarm'] }, sourceKind: 'iot-device' | 'visual-ai') {
  target.alarm = {
    sourceKind,
    targetType: sourceKind === 'visual-ai' ? 'aiTaskMediaTarget' : undefined,
    modes: [],
    state: 'warning',
    options: {},
  }
}
function selectTrigger(value: QuickTriggerPickerKind) {
  // 旧弹窗回调也必须满足当前后端能力、编辑态锁和组合触发限制。
  const option = availableTriggerOptions.value.find(item => item.value === value)
  if (!option || option.disabled) return
  const sourceKind = value === 'visual-alarm' ? 'visual-ai' : value === 'iot-alarm' ? 'iot-device' : undefined
  const kind = (sourceKind ? 'alarm' : value) as SceneTriggerKind
  const isAddingMultiTrigger = addingMultiTrigger.value
  if (!selectMultiTriggerKind(kind)) return
  // 组合条件选择后 hook 会清除添加状态；仍需按进入弹窗时的状态避免回写当前条件。
  if (!isAddingMultiTrigger) {
    form.triggerKind = kind
    if (sourceKind) applyAlarmSource(form, sourceKind)
  } else {
    const trigger = form.multiTriggers?.at(-1)
    if (sourceKind && trigger) applyAlarmSource(trigger, sourceKind)
    pendingMultiTriggerClientId.value = trigger?.clientId
  }
  validation.field = ''
  triggerPickerVisible.value = false
  if (isAddingMultiTrigger) return
  if (isDevice.value) {
    if (form.legacyActions || !simpleDeviceTrigger.value) void nextTick(() => openScope(true))
  } else if (kind !== 'manual') void nextTick(() => openTriggerEditor(true))
}
const triggerChoices = computed(() => availableTriggerOptions.value.filter(item => !item.disabled))
function toggleTriggerChoices(open: boolean) {
  if (addingMultiTrigger.value || editingStep.value || saving.value) return
  const choices = triggerChoices.value
  if (open && choices.length === 1) selectTriggerFromPicker(choices[0].value)
  else triggerPickerVisible.value = open && choices.length > 1
}
function selectTriggerFromPicker(value: string) { selectTrigger(value as QuickTriggerPickerKind) }
/** 视觉识别规则与通用防抖共用后端 ShakeLimit；确认后只清除频率限制，保留独立生效时段。 */
function confirmAiEventTrigger(value: SceneLinkageForm['aiEvent']) {
  const apply = () => {
    form.aiEvent = value
    form.debounceLimitEnabled = false
    saveTriggerEditor()
  }
  if (value.recognitionRule && form.debounceLimitEnabled) {
    Modal.confirm({
      title: t('IotSceneLinkage.confirm.aiEventDebounceTitle'),
      content: t('IotSceneLinkage.confirm.aiEventDebounceContent'),
      okText: t('IotSceneLinkage.action.confirm'),
      cancelText: t('IotSceneLinkage.action.cancel'),
      onOk: apply,
      onCancel: cancelTriggerEditor,
    })
    return
  }
  form.aiEvent = value
  saveTriggerEditor()
}
// 展开范围、历史触发阈值仍由完整编辑器维护，避免改写成单个对象的订阅。
const simpleDeviceTrigger = computed(() => {
  if (!isDevice.value || form.allDevices || form.dynamicScope || (form.deviceIds.length && !fixedTriggerDevice(form))) return false
  if (form.triggerKind === 'property' && form.propertyId) return form.termType === 'notnull'
  return form.triggerKind !== 'event' || !hasTriggerTerm(form.eventTermType, form.eventTermValue)
})

function applyDeviceTrigger(change: Partial<SceneLinkageForm>, metadata: ProductMetadata) {
  Object.assign(form, change)
  useInstance(metadata)
  validation.field = ''
}
function clearTrigger() {
  Object.assign(form, resetDeviceFields(), {
    multiTriggers: undefined, triggerKind: '', productId: undefined, productName: undefined,
    deviceIds: [], groupIds: [], dynamicScope: false, allDevices: false, scopeOptions: {},
    collector: undefined, collectorOptions: undefined, alarm: { modes: [] }, aiEvent: defaultForm().aiEvent,
  })
  productMetadata.value = { properties: [], functions: [], events: [] }
  validation.field = ''
}
function resetRepeatSelections() { form.repeatWeekdays = []; form.repeatMonthDays = [] }
function changeRepeatCustomMode() { resetRepeatSelections() }
function updateTriggerProperty(value: string) { const property = propertyOptions.value.find(item => item.value === value); const termTypes = reportTerms(property?.valueType); form.propertyName = property?.label || value; form.termType = termTypes[0]; form.termValue = undefined; if (value && hasError('property')) { validation.field = ''; validation.message = '' } }
function updateTriggerEvent(value: string) { form.eventName = eventOptions.value.find(item => item.value === value)?.label || value; form.eventOutputId = undefined; form.eventOutputName = undefined; form.eventTermType = 'eq'; form.eventTermValue = undefined }
function updateTriggerEventOutput(value: string) { const output = eventOutputOptions.value.find(item => item.value === value); const termTypes = reportTerms(output?.valueType); form.eventOutputName = output?.label || value; form.eventTermType = form.legacyActions || isMulti.value ? termTypes[0] : 'eq'; form.eventTermValue = undefined }
function clearScope() { form.propertyName = undefined; form.eventName = undefined; form.termValue = undefined; form.termType = 'eq'; form.deviceIds = []; form.groupIds = []; form.propertyId = undefined; form.eventId = undefined; form.eventOutputId = undefined; form.eventOutputName = undefined; form.eventTermValue = undefined; productMetadata.value = { properties: [], functions: [], events: [] } }
function addCondition(type: Exclude<SceneConditionForm['type'], 'alarmState'>) { if (type === 'timeRange') form.additionalConditions.push({ type, ranges: [{ start: '09:00', end: '18:00' }] }); else form.additionalConditions.push({ type, productId: '', selector: 'fixed', selectorValues: [], propertyId: '', termType: 'eq', value: '' }); autoOpenConditionIndex.value = form.additionalConditions.length - 1; conditionVisible.value = false }
function addAlarmCondition(sourceKind: 'iot-device' | 'visual-ai') { form.additionalConditions.push({ type: 'alarmState', alarm: { sourceKind, targetType: sourceKind === 'visual-ai' ? 'aiTaskMediaTarget' : undefined, modes: [], state: 'warning', options: {} } }); autoOpenConditionIndex.value = form.additionalConditions.length - 1; conditionVisible.value = false }
function updateCondition(index: number, condition: SceneConditionForm) { form.additionalConditions[index] = condition }
async function addNotifyAction() { await loadNotifyMethods(true); await loadNotifyUsers(true); form.actions.push({ type: 'sceneNotify', config: { userIds: [], notifyChannelIds: [] } }); autoOpenActionIndex.value = form.actions.length - 1; actionPickerVisible.value = false; clearActionValidationIfResolved() }
/** A new delay stays outside the form until its configuration is explicitly confirmed. */
function addDelay() {
  delaySubmitted.value = false
  delayCreating.value = true
  delayEditingIndex.value = undefined
  delayDraft.time = 1
  delayDraft.unit = 'seconds'
  actionPickerVisible.value = false
  delayEditorVisible.value = true
}
/** Keeps delay editing isolated until the dialog is explicitly confirmed. */
function openDelayEditor(index: number) {
  delaySubmitted.value = false
  const action = form.actions[index]
  if (action?.type !== 'delay') return
  delayEditingIndex.value = index
  delayCreating.value = false
  delayDraft.time = action.time
  delayDraft.unit = action.unit
  delayEditorVisible.value = true
}
function cancelDelayEditor() {
  delayEditorVisible.value = false
  delayEditingIndex.value = undefined
  delayCreating.value = false
}
function saveDelayEditor() {
  delaySubmitted.value = true
  if (delayDraft.time == null || !Number.isInteger(delayDraft.time) || delayDraft.time < 1 || delayDraft.time > 65535) return
  const index = delayEditingIndex.value
  if (delayCreating.value) {
    form.actions.push({ type: 'delay', time: delayDraft.time, unit: delayDraft.unit })
    clearActionValidationIfResolved()
    cancelDelayEditor()
    return
  }
  const action = index === undefined ? undefined : form.actions[index]
  if (!action || action.type !== 'delay') return
  form.actions[index] = { ...action, time: delayDraft.time, unit: delayDraft.unit }
  clearActionValidationIfResolved()
  cancelDelayEditor()
}
function openAction(type: 'device') { actionPickerVisible.value = false; form.actions.push({ type, config: { productId: '', selector: 'fixed', selectorValues: [], message: { messageType: '', properties: [] } } }); autoOpenActionIndex.value = form.actions.length - 1; clearActionValidationIfResolved() }
function updateAction(index: number, action: SceneActionForm) { form.actions[index] = action; clearActionValidationIfResolved() }
function clearValidationField(field: string) { if (hasError(field)) { validation.field = ''; validation.message = '' } }
function hasIncompleteDeviceAction(action: any) {
  if (action.type !== 'device') return false
  const message = action.config?.message || {}
  const operationId = message.messageType === 'INVOKE_FUNCTION'
    ? message.functionId
    : message.messageType === 'READ_PROPERTY'
      ? message.properties?.[0]
      : message.messageType === 'WRITE_PROPERTY'
        ? Object.keys(message.properties || {})[0]
        : undefined
  // Every device command needs its target thing-model entry; command type alone is not executable configuration.
  return !action.config?.productId
    || (action.config?.selector !== 'all' && !action.config?.selectorValues?.length)
    || !message.messageType
    || !operationId
}
function hasMissingWritePropertyValue(action: any) { return action.type === 'device' && action.config?.message?.messageType === 'WRITE_PROPERTY' && isEmptyValue(Object.values(action.config.message.properties || {})[0]) }
function hasIncompleteNotifyAction(action: any) { return action.type === 'sceneNotify' && !isSceneNotifyConfigured(action.config, notifyMethods.value) }
function clearActionValidationIfResolved() {
  // 用户补齐当前错误对应的动作配置后，立即撤销红框和提示，避免旧校验状态滞留到下一次保存。
  if (hasError('action')) {
    if (validation.message === 'IotSceneLinkage.message.actionRequired' && (form.process || form.actions.length)) return clearValidationField('action')
    if (validation.message === 'Collector.actions.index-6100078-13' && !form.actions.some(action => action.type === 'collector' && !isValidCollectorAction(action.config))) return clearValidationField('action')
    if (validation.message === 'IotSceneLinkage.message.deviceActionRequired' && !form.actions.some(hasIncompleteDeviceAction)) return clearValidationField('action')
    if (validation.message === 'IotSceneLinkage.message.deviceActionValueRequired' && !form.actions.some(hasMissingWritePropertyValue)) return clearValidationField('action')
  }
  if (hasError('notify') && !form.actions.some(hasIncompleteNotifyAction)) clearValidationField('notify')
}
/** 通知动作仅配置渠道和收信人，正文由消息模板统一维护。 */
function changeNotifyMethod(index: number, method: SceneNotifyMethod) {
  form.actions[index] = {
    ...form.actions[index],
    config: changeSceneNotifyMethod(form.actions[index].config, method),
    options: { ...form.actions[index].options, channelName: method.name, fixedRecipient: !requiresSceneNotifyRecipients(method) },
  }
}
async function loadNotifyMethods(force = false) { if ((!force && notifyMethods.value.length) || notifyMethodsLoading.value) return; notifyMethodsLoading.value = true; try { notifyMethods.value = await querySceneNotifyMethods(); } finally { notifyMethodsLoading.value = false } }
const selectedNotifyUserIds = () => [...new Set(form.actions
  .filter(action => action.type === 'sceneNotify')
  .flatMap(action => action.config?.userIds || [])
  .map(String)
  .filter(Boolean))]
const toSceneNotifyUsers = (users: any[]): SceneNotifyUser[] => users
  .map<SceneNotifyUser>(user => ({ id: String(user.id || ''), name: user.name, username: user.username, email: user.email, telephone: user.telephone, orgName: getNotifyUserOrganization(user) }))
  .filter(user => Boolean(user.id))
const toSceneNotifyUser = (user: any): SceneNotifyUser | undefined =>
  toSceneNotifyUsers([user])[0]
const currentUserHasAvailableNotifyChannel = (user: SceneNotifyUser) =>
  notifyMethods.value.some(method => canReceiveProfileBackedNotification(user, method.channelProvider))
async function loadNotifyUsers(reset = true) {
  if (notifyUsersLoading.value || (!reset && (notifyUsersPageIndex.value + 1) * 20 >= notifyUsersTotal.value)) return
  const pageIndex = reset ? 0 : notifyUsersPageIndex.value + 1
  const userIds = selectedNotifyUserIds()
  notifyUsersLoading.value = true
  try {
    // Saved recipients may be outside the first dropdown page, so resolve them separately.
    const [pageResponse, selectedResponse, currentUserResponse] = await Promise.all([
      querySceneNotifyUsers({ pageIndex, pageSize: 20 }),
      reset && userIds.length
        ? querySceneNotifyUsers({ paging: false, userIds }).catch(() => undefined)
        : Promise.resolve(undefined),
      reset ? queryCurrentSceneNotifyUser().catch(() => undefined) : Promise.resolve(undefined),
    ])
    const page = normalizeResult(pageResponse)
    const selectedUsers = selectedResponse ? toSceneNotifyUsers(normalizeResult(selectedResponse).data) : []
    const currentUser = currentUserResponse
      ? toSceneNotifyUser(currentUserResponse.result ?? currentUserResponse)
      : undefined
    // Current-profile access is independent from user-management query permission; never use it to add another user.
    const currentUserOption = currentUser && (userIds.includes(currentUser.id) || currentUserHasAvailableNotifyChannel(currentUser))
      ? [currentUser]
      : []
    const retainedUsers = reset ? notifyUsers.value.filter(user => userIds.includes(user.id)) : notifyUsers.value
    notifyUsers.value = mergeNotifyUsersById(
      retainedUsers,
      mergeNotifyUsersById(currentUserOption, mergeNotifyUsersById(selectedUsers, toSceneNotifyUsers(page.data))),
    )
    notifyUsersPageIndex.value = pageIndex
    notifyUsersTotal.value = Number(page.total ?? pageIndex * 20 + page.data.length)
  } finally {
    notifyUsersLoading.value = false
  }
}
const isEmptyValue = (value: unknown) => value === undefined || value === null || value === ''
async function getMissingFunctionInputs(action: any) {
  const message = action.config?.message || {}
  if (message.messageType !== 'INVOKE_FUNCTION' || !action.config?.productId || !message.functionId) return []
  const response: any = await getProduct(action.config.productId)
  const product = response?.result ?? response
  const metadata = parseProductMetadata(product?.metadata)
  const inputs = metadata.functions?.find((item: any) => item.id === message.functionId)?.inputs || []
  const values = new Map((message.inputs || []).map((input: any) => [input.name, input.value]))
  return inputs.filter((input: any) => input.expands?.required && isEmptyValue(values.get(input.id))).map((input: any) => input.name || input.id)
}
const isVisualAiAlarm = (alarm: SceneLinkageForm['alarm']) => alarm.sourceKind === 'visual-ai'
  || alarm.targetType === 'aiTaskMediaTarget'

const hasValidAlarmTrigger = (alarm: SceneLinkageForm['alarm']) => isVisualAiAlarm(alarm)
  ? Boolean(alarm.options?.sceneId && alarm.options?.taskTarget && alarm.alarmConfigId && alarm.modes.length)
  : Boolean(alarm.options?.productId && alarm.alarmConfigId && alarm.targetType && alarm.modes.length)
const hasValidAlarmStateCondition = (alarm: SceneLinkageForm['alarm']) => isVisualAiAlarm(alarm)
  ? Boolean(alarm.options?.sceneId && alarm.options?.taskTarget && alarm.alarmConfigId && alarm.state)
  : Boolean(alarm.options?.productId && alarm.alarmConfigId && alarm.state)
const hasValidAiEventTrigger = (aiEvent: SceneLinkageForm['aiEvent']) => Boolean(
  aiEvent.sceneId
  && aiEvent.taskTarget
  && aiEvent.mediaTargets?.length === 1
  && (!aiEvent.condition
    || aiEvent.condition.termType === 'isnull'
    || !isEmptyValue(aiEvent.condition.value))
  && !aiEvent.mediaTargets?.some(target => target.unavailable),
)

function invalid(field: string, message: string, params?: Record<string, unknown>) {
  validation.field = field
  validation.message = message
  onlyMessage(t(message, params || {}), 'warning')
  return false
}

async function validate() {
  if (!form.name?.trim()) {
    void nameEdit.value?.edit()
    return invalid('name', 'IotSceneLinkage.message.nameRequired')
  }
  const timerError = quickTimerValidation(form)
  if (timerError) return invalid('repeat', timerError)
  if (!hasTrigger.value) return invalid('trigger', 'IotSceneLinkage.message.triggerRequired')
  for (const trigger of form.multiTriggers || []) {
    const isDeviceTrigger = ['property', 'event', 'online', 'offline', 'state'].includes(trigger.triggerKind)
    if (isDeviceTrigger && !trigger.productId) return invalid('trigger', 'IotSceneLinkage.message.selectProductFirst')
    if (isDeviceTrigger && !trigger.allDevices && (trigger.dynamicScope ? !trigger.groupIds.length : !trigger.deviceIds.length)) return invalid('trigger', 'IotSceneLinkage.message.deviceRequired')
    if (trigger.triggerKind === 'alarm' && !hasValidAlarmTrigger(trigger.alarm)) return invalid('trigger', 'IotSceneLinkage.message.alarmTriggerRequired')
    if (trigger.triggerKind === 'ai-event' && !hasValidAiEventTrigger(trigger.aiEvent)) return invalid('trigger', 'IotSceneLinkage.message.aiEventTriggerRequired')
    if (trigger.triggerKind === 'property' && (!trigger.propertyId || !hasTriggerTerm(trigger.termType, trigger.termValue))) return invalid('trigger', 'IotSceneLinkage.message.propertyRequired')
    if (trigger.triggerKind === 'event' && !trigger.eventId) return invalid('trigger', 'IotSceneLinkage.message.eventRequired')
    if (trigger.triggerKind === 'date' && !trigger.dateTime) return invalid('trigger', 'IotSceneLinkage.message.dateRequired')
    if (trigger.triggerKind === 'repeat' && trigger.repeatMode === 'custom' && ((trigger.repeatCustomMode === 'weekly' && !trigger.repeatWeekdays.length) || (trigger.repeatCustomMode === 'monthly' && !trigger.repeatMonthDays.length))) return invalid('trigger', 'IotSceneLinkage.message.repeatDateRequired')
  }
  if (isDevice.value && !form.productId) return invalid('product', 'IotSceneLinkage.message.selectProductFirst')
  if (isDevice.value && !form.allDevices && (form.dynamicScope ? !form.groupIds.length : !form.deviceIds.length)) return invalid('scope', 'IotSceneLinkage.message.deviceRequired')
  if (form.triggerKind === 'collector' && !isValidCollectorTrigger(form.collector)) return invalid('trigger', 'Collector.actions.index-6100078-12')
  if (form.triggerKind === 'alarm' && !hasValidAlarmTrigger(form.alarm)) return invalid('alarm', 'IotSceneLinkage.message.alarmTriggerRequired')
  if (form.triggerKind === 'ai-event' && !hasValidAiEventTrigger(form.aiEvent)) return invalid('trigger', 'IotSceneLinkage.message.aiEventTriggerRequired')
  if (form.triggerKind === 'property' && (!form.propertyId || !hasTriggerTerm(form.termType, form.termValue))) return invalid('property', 'IotSceneLinkage.message.propertyRequired')
  if (form.triggerKind === 'event' && !form.eventId) return invalid('event', 'IotSceneLinkage.message.eventRequired')
  if (form.triggerKind === 'date' && !form.dateTime) return invalid('date', 'IotSceneLinkage.message.dateRequired')
  if (form.triggerKind === 'repeat' && form.repeatMode === 'custom' && ((form.repeatCustomMode === 'weekly' && !form.repeatWeekdays.length) || (form.repeatCustomMode === 'monthly' && !form.repeatMonthDays.length))) return invalid('repeat', 'IotSceneLinkage.message.repeatDateRequired')
  if (form.additionalConditions.some(condition => condition.type === 'timeRange' && (condition.source !== 'effective-period' || form.debounceEnabled) && !condition.ranges.length)) return invalid('condition', 'IotSceneLinkage.message.timeRangeRequired')
  if (form.additionalConditions.some(condition => condition.type === 'timeRange' && (condition.source !== 'effective-period' || form.debounceEnabled) && condition.ranges.some(range => range.start === range.end))) return invalid('condition', 'IotSceneLinkage.message.timeRangeInvalid')
  if (form.additionalConditions.some(condition => condition.type === 'deviceProperty' && isEmptyValue(condition.value))) return invalid('condition', 'IotSceneLinkage.message.conditionValueRequired')
  if (!form.process && !form.actions.length) return invalid('action', 'IotSceneLinkage.message.actionRequired')
  if (form.triggerKind === 'metric') {
    const selected = form.metric
    const latest = selected && await currentMetric(selected).catch(() => undefined)
    if (!latest || form.metric !== selected || form.triggerKind !== 'metric') return invalid('trigger', 'IotSceneLinkage.metric.unavailable')
    form.metric = latest
  }
  if (usesTriggerReading(form, operations.steps.value || []) && !await operations.refreshReading())
    return invalid('trigger', 'IotSceneLinkage.operations.check')
  const origin = operations.target.value
  const read = targetReader(origin)
  if (!await checkConditions(form, operations.reading.value, read)) return invalid('condition', 'IotSceneLinkage.compare.invalid')
  if (origin !== operations.target.value || !await operations.validate(read))
    return operations.validationIssue.value ? false : invalid('action', 'IotSceneLinkage.operations.check')
  if (form.actions.some(action => action.type === 'collector' && !isValidCollectorAction(action.config))) return invalid('action', 'Collector.actions.index-6100078-13')
  if (form.actions.some(hasIncompleteDeviceAction)) return invalid('action', 'IotSceneLinkage.message.deviceActionRequired')
  if (form.actions.some(hasMissingWritePropertyValue)) return invalid('action', 'IotSceneLinkage.message.deviceActionValueRequired')
  const missingFunctionInputs = (await Promise.all(form.actions.filter(action => action.type === 'device').map(getMissingFunctionInputs))).flat()
  if (missingFunctionInputs.length) return invalid('action', 'IotSceneLinkage.message.deviceFunctionInputRequired', { names: missingFunctionInputs.join('、') })
  if (form.actions.some(hasIncompleteNotifyAction)) return invalid('notify', 'IotSceneLinkage.message.notifyRequired')
  validation.field = ''
  validation.message = ''
  return true
}
/** 已有场景保存前重新读取后端数据，避免列表打开后被其他管理员改成不支持结构仍被覆盖。 */
async function ensureSceneCompatible(id: string) {
  const response = await getSceneDetail(id)
  const scene = response?.result || response
  if (savedModifyTime.value != null && savedModifyTime.value !== scene.modifyTime) {
    onlyMessage(t('IotSceneLinkage.message.modifiedElsewhere'), 'warning')
    return false
  }
  if (hasUnsupportedLegacyAction(scene)) {
    onlyMessage(t('IotSceneLinkage.message.legacyConfigurationUnsupported'), 'warning')
    return false
  }
  const compatibility = getSceneCompatibility(scene)
  if (compatibility.supported) return true
  onlyMessage(t(compatibility.reason || 'IotSceneLinkage.message.unsupportedRule'), 'warning')
  return false
}

const getEditorModeValue = (value: unknown): SceneEditorMode | undefined => {
  const selected = typeof value === 'string' ? value : (value as any)?.target?.value
  return selected === 'quick' || selected === 'detail' ? selected : undefined
}

/** 确认切换后清空目标详细草稿，不再尝试把快速规则反向投影为原版规则树。 */
async function switchFromQuick(value: unknown) {
  if (!await commitHeading()) return
  const mode = getEditorModeValue(value)
  if (mode !== 'detail' || saving.value || !showEditorModeSwitch.value) return
  // 名称和说明不属于规则配置；空草稿直接切换，保留原有低打断体验。
  if (!hasQuickConfiguration()) {
    resetDetailedDraft()
    return
  }
  Modal.confirm({
    title: t('IotSceneLinkage.confirm.resetQuickTitle'),
    closable: true,
    maskClosable: false,
    zIndex: 1300,
    content: t('IotSceneLinkage.confirm.resetQuickContent'),
    okText: t('IotSceneLinkage.action.confirm'),
    cancelText: t('IotSceneLinkage.action.cancel'),
    onOk: () => resetDetailedDraft(),
  })
}

function switchFromDetailed(mode: SceneEditorMode, detailedDraft: SceneRuleRecord) {
  if (mode !== 'quick' || saving.value) return
  if (!hasDetailedConfiguration(detailedDraft)) {
    resetQuickDraft(detailedDraft)
    return
  }
  Modal.confirm({
    title: t('IotSceneLinkage.confirm.resetQuickTitle'),
    closable: true,
    maskClosable: false,
    zIndex: 1300,
    content: t('IotSceneLinkage.confirm.resetQuickContent'),
    okText: t('IotSceneLinkage.action.confirm'),
    cancelText: t('IotSceneLinkage.action.cancel'),
    onOk: () => resetQuickDraft(detailedDraft),
  })
}

/** 名称和说明以外的快速模式输入才视为需要用户确认丢弃的规则配置。 */
function hasQuickConfiguration() {
  return Boolean(form.triggerKind || form.comparisons.length || form.additionalConditions.length || form.process || form.actions.length || form.debounceEnabled)
}

/** 原版详细编辑器会初始化空分支和条件占位；只有真实内容才需要切换确认。 */
function hasDetailedConfiguration(draft: SceneRuleRecord) {
  if (draft.triggerType || draft.trigger?.type) return true
  return (draft.branches || []).some((branch: SceneRuleRecord) => {
    const hasAction = branch.process || (branch.then || []).some((group: SceneRuleRecord) => (group.actions || []).length)
    const hasCondition = (branch.when || []).some((condition: SceneRuleRecord) => (condition.terms || []).some((term: SceneRuleRecord) => term.column || term.value?.value !== undefined))
    return hasAction || hasCondition || branch.shakeLimit?.enabled
  })
}

/** 清空目标详细草稿；编辑态的 Provider 锁保留在加载快照中而非草稿内。 */
function resetDetailedDraft() {
  modeResetDirty.value ||= hasUnsavedChanges.value || hasQuickConfiguration()
  canonicalDraft.value = createClearedDetailedDraft({
    id: form.id,
    name: form.name,
    description: form.description,
  })
  quickResetFromDetailed.value = false
  editorMode.value = 'detail'
}

/** 清空目标快速草稿而非投影详细规则，防止已确认清除的分支在保存时回流。 */
function resetQuickDraft(detailedDraft: SceneRuleRecord) {
  modeResetDirty.value ||= hasUnsavedChanges.value || hasDetailedConfiguration(detailedDraft)
  const next = defaultForm()
  next.id = detailedDraft.id || form.id
  next.name = detailedDraft.name || form.name
  // 说明允许被主动清空；只有历史数据未带此字段时才沿用当前快速草稿的值。
  next.description = typeof detailedDraft.description === 'string' ? detailedDraft.description : form.description
  next.triggerKind = '' as SceneTriggerKind
  next.editorMode = 'quick'
  Object.assign(form, next)
  quickProjectionBase.value = {
    id: next.id,
    name: next.name,
    description: next.description,
    options: { editorMode: 'quick' },
  }
  canonicalDraft.value = quickProjectionBase.value
  quickResetFromDetailed.value = true
  editorMode.value = 'quick'
  quickChanges.markClean()
}

/** 快速和详细模式最终都只提交统一规则树。 */
// 两种编辑模式、保存期间继续修改的草稿共用服务端确认的时间。
const savedModifyTime = ref<number>()
async function persistCanonicalDraft(scene: SceneRuleRecord) {
  const response = form.id
    ? await updateSceneLinkage(form.id, { ...scene, modifyTime: savedModifyTime.value })
    : await createSceneLinkage(scene)
  const id = form.id || response?.result?.id
  if (!response?.success || !id) {
    onlyMessage(t('IotSceneLinkage.operations.failed'), 'error')
    return false
  }
  savedModifyTime.value = response.result?.modifyTime
  return String(id)
}

function savedCurrentRevision(unchanged: boolean, id: string | false) {
  if (!id) return false
  // 新建成功即保留服务端编号，期间产生的新修改只能更新同一条场景。
  form.id = id
  modeResetDirty.value = !unchanged
  if (!unchanged) onlyMessage(t('IotSceneLinkage.message.changedDuringSave'), 'warning')
  return unchanged
}

async function saveDetailed(scene: SceneRuleRecord, navigate = true) {
  if (saving.value) return false
  if (hasUnsupportedLegacyAction(scene)) {
    onlyMessage(t('IotSceneLinkage.message.legacyConfigurationUnsupported'), 'warning')
    return false
  }
  saving.value = true
  try {
    const revision = detailedEditor.value?.revision
    const request = mergeDetailedDraft(originalSnapshot.value, scene)
    request.id = form.id || request.id
    const id = await persistCanonicalDraft(request)
    if (!savedCurrentRevision(revision === detailedEditor.value?.revision, id)) return false
    canonicalDraft.value = request
    detailedEditor.value?.markClean()
    saving.value = false
    onlyMessage(t('IotSceneLinkage.message.saved', { name: request.name }), 'success')
    if (navigate) menuStore.jumpPage(sceneRouteKey.value)
    return true
  } catch {
    // 请求层统一提示保存错误；保留当前草稿供重试，避免异步事件产生未处理的拒绝。
    return false
  } finally {
    saving.value = false
  }
}

async function save(navigate: boolean | Event = true) {
  if (saving.value) return
  saving.value = true
  try {
    if (!await commitHeading()) return
    if (form.id && !quickResetFromDetailed.value && !await ensureSceneCompatible(form.id)) return
    if (form.additionalConditions.some(condition => condition.type === 'alarmState' && !hasValidAlarmStateCondition(condition.alarm))) {
      validation.field = 'condition'
      validation.message = 'IotSceneLinkage.message.alarmTriggerRequired'
      onlyMessage(t(validation.message), 'warning')
      return
    }
    if (!await operations.prepareSave(loadSceneProviders)) return
    if (comparisonIndex.value !== undefined) {
      const current = newComparison.value || comparisonEditors.value.find(editor => editor.$props.editing)
      if (!current?.finish()) return invalid('condition', 'IotSceneLinkage.compare.mismatch')
    }
    ensureSceneIds(form)
    const revision = quickChanges.snapshot.value
    const unchanged = () => !pendingQuickEdits.value && revision === quickChanges.snapshot.value
    if (!await validate()) return
    const conditionColumns = await resolveSceneConditionColumns(form)
    const deviceConditionCount = form.additionalConditions.filter(condition => condition.type === 'deviceProperty').length
    const alarmStateConditionCount = form.additionalConditions.filter(condition => condition.type === 'alarmState').length
    if ((deviceConditionCount && conditionColumns.devicePropertyColumns?.filter(Boolean).length !== deviceConditionCount)
      || (alarmStateConditionCount && conditionColumns.alarmStateColumns?.filter(Boolean).length !== alarmStateConditionCount)) {
      validation.field = 'condition'
      validation.message = 'IotSceneLinkage.message.conditionColumnUnavailable'
      onlyMessage(t(validation.message), 'warning')
      return
    }
    const checked = await withTriggerFields(form).catch(() => undefined)
    if (!checked) {
      validation.field = 'trigger'
      validation.message = 'IotSceneLinkage.operations.check'
      onlyMessage(t(validation.message), 'warning')
      return
    }
    const scene = mergeQuickDraft(quickProjectionBase.value, buildRequest(checked, conditionColumns, operations.reading.value))
    if (!unchanged()) {
      onlyMessage(t('IotSceneLinkage.message.changedDuringSave'), 'warning')
      return false
    }
    const id = await persistCanonicalDraft(scene)
    if (!savedCurrentRevision(unchanged(), id)) return false
    canonicalDraft.value = scene
    quickChanges.markClean()
    saving.value = false
    onlyMessage(t('IotSceneLinkage.message.saved', { name: form.name }), 'success')
    if (navigate) menuStore.jumpPage(sceneRouteKey.value)
    return true
  } catch {
    // 请求层统一提示保存错误；保留当前草稿供重试，避免异步事件产生未处理的拒绝。
  } finally {
    saving.value = false
  }
}
watch(() => form.repeatMode, (_value, previous) => { if (!loadingScene.value && previous) resetRepeatSelections() })
watch(() => form.name, value => { if (value.trim() && hasError('name')) { validation.field = ''; validation.message = '' } })
watch(() => [form.propertyId, form.termValue], ([propertyId, termValue]) => { if (propertyId && termValue !== undefined && termValue !== null && termValue !== '' && hasError('property')) { validation.field = ''; validation.message = '' } })
watch(() => form.process ?? form.actions, clearActionValidationIfResolved, { deep: true })
// Keep persisted weekly or monthly selections while the edit form is being populated.
async function init() {
  void loadSceneUnits()
  await loadSceneProviders()
  const id = String(route.params.id || '')
  if (!id) {
    form.triggerKind = '' as SceneTriggerKind
    // 新建始终从当前低门槛快速模式开始；仅没有 editorMode 的历史数据按部署类型选择入口。
    editorMode.value = 'quick'
    canonicalDraft.value = { name: form.name, description: form.description, options: {} }
    quickProjectionBase.value = {}
    await nextTick()
    quickChanges.markClean()
    loadingScene.value = false
    return
  }
  const data: any = await getSceneDetail(id)
  const scene = data.result || data
  legacyAlarmActionReadOnly.value = hasUnsupportedLegacyAlarmAction(scene)
  savedModifyTime.value = scene.modifyTime
  originalSnapshot.value = scene
  quickProjectionBase.value = scene
  editorMode.value = resolveInitialEditorMode(scene)
  canonicalDraft.value = scene
  Object.assign(form, toForm(scene))
  if (form.productId) {
    const response: any = await getProduct(form.productId)
    const product = response.result || response
    form.productName ||= product.name || form.productId
    // 旧详细规则未保存产品名称时，复用本次产品查询补齐展示元数据，不解析旧汇总文案。
    if (scene.trigger?.type === 'device' && !scene.options?.trigger?.productName) {
      canonicalDraft.value = { ...scene, options: { ...scene.options, trigger: { ...scene.options?.trigger, productName: form.productName } } }
    }
    await loadMetadata(true)
  }
  await nextTick()
  if (form.actions.some(action => action.type === 'sceneNotify')) {
    await loadNotifyMethods()
    await loadNotifyUsers()
    form.actions.forEach(action => {
      const method = action.type === 'sceneNotify' ? notifyMethods.value.find(item => item.id === action.config?.notifyChannelIds?.[0]) : undefined
      if (method) action.options = { ...action.options, channelName: method.name }
    })
  }
  await nextTick()
  quickChanges.markClean()
  loadingScene.value = false
}
init()
</script>
<style src="./SceneLinkageEditor.css"></style>
