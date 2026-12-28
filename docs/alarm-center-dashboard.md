# 告警中心仪表盘组件方案

告警仪表盘列名和单位透传本轮语言标签，由 Vue I18n 处理地区、基础语种回退。配置统计、趋势和排行共用该路径，字段 ID、计数和图表数据不变。

工具目录与执行回归分别通过 58、141 项。两模型实收配置图均按繁中来源显示 2、0。另有一份模型指定的下载表头仍为英文字段名，图的正确性不能替代文件核对。

## 首页助手的告警范围

首页记录工具的名称、说明和状态参数区分触发、解除与处理。首末触发时间和 `warning` / `normal` 描述活动情况。处理状态由独立的告警发生周期证明，只有授权可用并取得相应证据时才能据此回答。保持原工具标识、菜单、默认值和请求参数不变。

`views/DashBoard/homeAgentTools.ts` 的记录表格与总数共用本地化标题，明确不含处理状态。模型只读取 `notFor` 的首项，因此将触发趋势和按处理状态筛选或统计的限制合并在同一条。告警中、已解除、未知状态和空集沿用原有筛选，工具名、路由逻辑及权限不变。

若本轮 `object_execute` 已列出可用的发生周期查询，按其处置条件读取。无该来源时说明不能核实，不能用活动记录代替。仅补充现有四语工具说明，不改变技能的快照对象或可用工具集合。

隔离核对中，DeepSeek、Qwen 都按发生周期筛出各自的已处理和未处理记录，查询活动告警时仍能得到两条。仅修改处置状态时沿用原起止时间，改列顺序未重查。无处置来源时两者均说明无法核实。组合提问仍可能多交设备列。该核对使用本地 2.21 处置消息资源和隔离记录，未验证登录态页面。

隔离的规则工具目录 58 项、业务与连线 141 项、首页装配 30 项及组合前端构建通过。规则模块单独构建会排除依赖的设备模块导出。`vue-tsc --noEmit -p modules/rule-engine-manager-ui/tsconfig.json` 前后均有 732 条相同诊断，无独立 lint 脚本。DeepSeek 和 Qwen 接入授权的周期查询与本地数据，分别查到 1 条未处理、1 条已处理、2 条告警中的记录。保留首轮额外列、缺少周期来源时漏答的反例。查看记录不能证明准确处置总数。真实登录首页待验。

隔离组合前端构建通过，规则工具测试 141 项通过。会话类型检查与改动前同为 36 项错误，诊断内容一致。最终双模型联查均使用 `queryCycles` 的 `unprocessed` 周期。一次交付了在线数和正确时段内的两条记录，另一次查询窗口提前四天，把错窗的空结果当成目标时段的结论。繁中工具声明仍回退到简中，未改语言路由。

查询适配沿用通用时间解析结果，保留用户指定与自然日边界的毫秒精度。核对实际请求和响应时区，不在客户端对截断的结果推断全局排名，不增加查询次数或扩大窗口。

排行与趋势已在上海和 UTC 核对毫秒及旧秒级输入。固定隔离数据中两批昨日排行均为 11 次。正式时序服务若未在截取前排序，仍无法证明跨全部分组的排名。禁止从有界明细推断当前未解除总量。

`views/DashBoard/homeAgentProvider.ts` 仅在菜单已授权的 `alarm-dashboard:records` 能力上声明 `metadata.objectType=alarmRecord`。首页可据此发现服务端对象能力。看板只提供选定窗口内的告警触发、排行和记录，当前未解除数与读取时间需由获授权的对象快照提供。

`views/DashBoard/homeAgentTools.ts` 保留各工具的调用入口与输出绑定。流程指南按需引用对象类型查询能力，趋势、排行与明细根据实际需求选用。`timeRange`、`startTime` 和 `endTime` 由工具统一声明，实际请求沿用看板接口的时间参数。

- 时段概览与趋势复用 `queryAlarmTrend`，每次只向 `/dashboard/_multi` 请求一次趋势。旧概览参数 `recordsLimit` 仍可传入，不影响趋势。分桶时间取 `timeString`，按时间升序交付。达到分桶上限时不能断言覆盖整个时段，排行也不能用有限条数推断全部对象数量。
- 两个时段入口支持 `target_id → targetId` 和 `alarm_config_id → alarmConfigId` 等值筛选，摘要从实际请求提取。目标类型受服务端资产上下文影响，`targetType` 仅沿用原请求，不单独声明分析筛选。间隔参数 `time` 沿用接口定义。
- 记录默认按最近告警时间和 `warning` 状态筛选。标题按生效状态和本轮语言生成，记录数组使用根路径 `$`，保留原始 `state`，另提供 `stateText`。显示列包括告警名称、最近告警时间、告警时间、告警状态、级别值、级别名称和目标名称。记录标识单独供后续调用。总数未知或返回条数不足时标记部分结果。
- 首页通过已有的字段本地化回调向记录、趋势和排行传递本轮语言。计数保留 `unit=count`，可见单位使用看板已有的 `alarmDashboard.unit`。记录状态列和筛选标题复用告警记录页的 `warning` / `normal` 文案。不得从告警状态推算人工处理状态。保留旧工具、筛选、原值、来源、时间和审批，核对中英日显示、未知枚举和请求参数。
- 工具契约与受控业务测试 199 项通过。组合前端类型检查仍有与改动前一致的 35 项错误。告警记录列表按 `warning` / `normal` 取告警状态，处置流水使用独立的 `unprocessed` / `processed`。列表展示不能证明处置状态，缺少流水同样不能推出尚未处理。
- 配置统计不附加记录时段条件。全部、启用和禁用配置分别查询，不保证同一快照。根路径 `$` 仅声明 `total`、`enabled`、`disabled` 三项整数计数，原回执保留 `ok`。真实零值有效，缺失或异常计数报错。

告警看板与规则实例的三语文案分别使用 `alarmDashboard.homeAgent` 和 `ruleInstance.homeAgent`，避免宿主语言表合并时覆盖其他模块。权限、筛选透传、分桶排序、记录列、空页与截断回归见 `tests/agentToolCatalog.test.ts`。告警分析脚本已通过，模拟请求未验证生产资产范围与模型实际选路。

## 告警中心文档帮助补点

已按浏览器 9 条标注补齐 12 个可配置帮助点位，范围仅为运行时三个 owning modules：

- 本模块启动登记 `rule-engine/DashBoard` 下 7 个点位：`quickStart.iotRules`、`quickStart.visionRules`、`quickStart.templates`、`quickStart.channels`、`dashboard.alarmTrend`、`dashboard.iotHandling`、`dashboard.visionHandling`。实现位于 `documentHelpPoints.ts`、`index.ts#register`、`visDashboard/AlarmCenter/components/AlarmQuickStartPanel.vue` 和 `AlarmWidget.vue`。
- 设备模块在告警记录卡登记 `iot-user/device/alarm` 下的 `history.logs`、`history.handles`；AI 模块在视觉事件登记 `video/event` 下的 `scope.scene`、`review.noiseStats`，在选择告警事件标题登记 `machine-vision/VisualAlarm` 下的 `rule.event`。对应实现与验证记录位于设备 `views/device/alarm/README.md` 和 AI `docs/plans/video-event-result-summary.md`、`visual-alarm-preview.md`。

各模块启动即登记，业务页面尚未访问也可在文档管理配置；中英日名称与正文沿用现有能力，未配置/禁用时隐藏，不预置正文。快速开始关闭 `JEllipsis` 原省略浮层并保留短描述，整卡导航与帮助为兄弟按钮；图表标题帮助隔离指针按下事件，画布内容仍在 `.no-drag` 区域。原导航、权限、五档时间筛选、日志/处理记录、场景切换及事件保存链路保留。

验证：`node --test tests/alarmConfiguration.test.mjs tests/alarmDashboard.test.mjs tests/alarmHandling.test.mjs tests/alarmDashboardStorage.test.mjs tests/alarmRanking.test.mjs` 101/101 通过，覆盖 7 点位启动及三语登记、帮助不导航、无按钮嵌套、禁用导航保留帮助、原省略浮层关闭、三个图表独立时间筛选。设备工作区回归 200/200、公共帮助 16/16 通过；12 点位真实注册表去重及中英日标签解析通过。定向真实帮助组件内存检查覆盖设备两类历史事件、场景切换、统计展示、标题帮助及三语正文；未替代真实浏览器验收。变更 Vue 脚本/模板/样式、三语 JSON 与 `git diff --check` 通过。

运行时三模块联合生产构建通过。完整 `vue-tsc --noEmit -p modules/rule-engine-manager-ui/tsconfig.json` 未通过（938 条诊断）；触及文件中的 4 条分别在 `index.ts` 既有路由索引和 `AlarmQuickStartPanel.vue` 既有共享组件导入，均为本次未修改行，无新增点位或帮助装配诊断。设备/AI 完整检查分别有 1741/711 条诊断，相关修改文件无命中。宿主及模块无独立 lint。真实页面位置、悬停、配置保存回读和窄屏布局仍待实景验收；构建基于当前多仓库工作区，干净检出 CI 仍需配套依赖 [Web Core #243](https://github.com/jetlinks-v2/jetlinks-web-core/pull/243) 与 [认证 #165](https://github.com/jetlinks-v2/authentication-manager-ui/pull/165)。设备/AI 延续原 Draft，本模块从 `2.20` 建立 `codex/alarm-document-help`；不提交聚合仓库子模块指针。实现提交：`02fa22e`，交付至 [Draft #150](https://github.com/jetlinks-v2/rule-engine-manager-ui/pull/150)，base 为 `2.20`。

## 状态与目标

状态：已实施，本地定向验证完成；正式菜单入口需部署后同步并启用。“今日事件 = 视觉事件原始上报量（包含后续被拦截的事件）”按用户确认执行。任务级别 M，主要归属 `runtime-ui/modules/rule-engine-manager-ui`。

原型：<https://jetlinks-ai-new.ez7268-453.workers.dev/midhub/alarm/dashboard>。

在既有 `visDashboard/AlarmCenter` 分组保留原型中的七个独立仪表盘组件，并新增已确认的物联、视觉两张独立告警处理情况组件，参照资源中心的画布接入、卡片展示和组件编写方式，组装到现有 `views/DashBoard/index.vue` 告警仪表盘入口。保留 `rule-engine/DashBoard`、`AlarmDashboard` 注册入口及现有首页助手能力接线。

范围限定为运行时前端。运营端 `ui/`、公共画布协议、导航壳层、后端接口和既有告警业务组件的持久化身份不在本次改动范围；若真实聚合契约需要后端变更，再更新本方案并确认影响。现场发现当前菜单定义缺少告警仪表盘，补回 `baseMenu.json` 中 `alarm-center` 下的既有 `rule-engine/DashBoard` 入口（`/alarms/dashboard`）；不写入服务端菜单配置，已保存菜单的部署需同步并启用该入口。

## 当前事实与参考入口

- 页面与独立告警卡片共用运行态能力判断：视觉告警要求已注册 `jetlinks-ai-ui` 且服务端授权 `machine-vision/VisualAlarm`；事件能力要求该模块及视觉告警或 `video/event`、`project/video/event` 菜单。仅有事件授权时保留今日事件和事件曲线，不展示视觉告警卡片。
- 未提供或未授权视觉能力时，不发现或装配视觉统计、处理和排行卡片，不查询视觉规则或视觉告警；趋势只查询可用来源。没有 AI 能力时同时移除今日事件及事件曲线，物联指标、处理和排行按可见组件通栏排布。配置不存在、记录为零和接口失败不用于推断功能是否可用。
- 菜单尚未就绪时不挂载业务画布或发起卡片查询。能力或作用域变化会取消旧请求和轮询；设计预览仍展示完整组件且不读取真实数据。
- 完整能力沿用既有个人布局键与迁移逻辑；精简来源使用独立的来源签名键，不读取或覆盖完整布局，恢复能力后仍能使用原有完整个人布局。

- 已在浏览器查看原型及物联“按设备类型”、视觉“按摄像头”两个切换状态，查看结束已恢复默认状态。
- 资源中心实际入口：`runtime-ui/modules/authentication-manager-ui/views/resources/Dashboard/index.vue`、同目录 `useResourceDashboard.ts`；组件规范与接入说明：`runtime-ui/modules/authentication-manager-ui/docs/resource-center-dashboard.md`。
- 公共画布：`runtime-ui/jetlinks-web-core/src/components/DashBoardCanvas`。宿主通过 `dashboard-sources.ts` 和 `discovery/useDashboardCatalog.ts` 限定模块、分组和入口，读取三组配对导出。当前 runtime-ui 已没有旧 `visualization-dashboard-ui` 子模块。
- 当前告警模块已有 `visDashboard/AlarmCenter/manifest.json`、旧类型 `todayAlarmCard`、`alertStats` 等；新组件采用新类型，避免改变已保存组件的语义。
- 数据参考：本模块 `dataCapabilities/deviceAlarm.service.ts`、`visionAlarm.service.ts`、`visionAlarmSummary.service.ts`、`visionAlarmTrend.service.ts`、`docs/视联告警数据能力接口说明.md`；请求封装位于 `api/iotAlarm.ts`、`api/board.ts`。
- 原始视觉事件请求参考：`runtime-ui/modules/jetlinks-ai-ui/api/videoEvent.ts`，其中事件统计使用 `/ai/task/history/*` 并传递 `assetType=device`。该路径作为接口事实参考，组件不依赖其他模块的私有页面实现。
- 展示与配置契约同时参考 `runtime-ui/modules/visualization-resources/system-resource.md`；出现历史说明与当前调用不一致时，以当前画布和资源中心生产代码为准。

## 推荐方案：沿用资源中心的监控感知页

业务任务：让项目运维人员查看事件进入量、两类告警的处理压力和变化趋势，并快速进入规则、通知配置。

```text
┌────────────────┬────────────────┬────────────────┐
│ 今日事件       │ 今日物联告警   │ 今日视觉告警   │
│ 误报拦截率     │ 累计/未处理/已处理│ 累计/未处理/已处理│
├────────────────┼────────────────┴────────────────┤
│ 快速开始       │ 告警趋势：事件 / 物联 / 视觉      │
│ 物联规则 视觉规则│ 今天 / 昨天 / 近3天 / 近7天 / 近30天│
│ 通知模板 通知渠道│ 三系列分组柱状图                 │
├────────────────────────┬─────────────────────────┤
│ 物联告警排行           │ 视觉告警排行            │
│ 告警类型 / 设备类型    │ 告警类型 / 摄像头       │
│ 水平条形图             │ 水平条形图              │
└────────────────────────┴─────────────────────────┘
```

### 方案档案

- 内容承载：`DashBoardCanvas`，桌面 24 列，顶行 `8/8/8`、快速开始 / 趋势行 `12/12`、处理情况行 `12/12`、排行行 `12/12`；行高为 18px、卡片间距为 16px，与概览间距一致并保留原有 34px 网格步长。普通卡标题区至少高 48px，指标卡与普通卡的标题位置对齐。快速开始由原先 8 列拓宽至 12 列，为内部双列入口与说明文案留足横向空间。
- 筛选面：趋势组件的五档时间切换；两个统计组件各自切换维度，默认统计今日。沿用原型局部筛选，不新增主搜索表单，`ConditionFilter` / `ProSearch` 均不适用。
- 信息密度：三层内容；告警趋势为主图，顶部指标与快速开始保持次级权重。排行卡片固定展示前十项；查看更多弹窗搜索并按页浏览完整排行，完整名称通过 Tooltip 查看。
- 详情承载：复用现有业务页面；本期快速开始跳转至已有规则及通知页面，不新增详情抽屉或批量处置流程。
- 编辑梯度：运行时就地切换时间和维度；组件参数沿用画布配置面板“应用/取消”；页面默认隐藏增删和配置入口，支持拖动缩放与个人布局恢复。
- 核心复用：core 按需入口 `DashBoardCanvas`、`discovery`、`Echarts`，全局 `CloudEmpty`、现有图标能力及 menu store；Ant Design Vue 的 `Spin`、`Segmented`、`Button`、`Badge`、`Tooltip`、`Form`、`Collapse`。
- 样式锚点：资源中心 8px 圆角卡片、轻边框、标题及状态数字层级、蓝色物联与青色视觉系列；外观使用平台 token，告警状态通过圆点、标签和文字共同表达。
- 动作位置：快速开始卡片内；时间和维度操作在各卡片标题右侧；卡片失败区使用统一空态，不附加重试入口。保持现有导航壳，不新增侧栏、PageHead、悬浮入口或说明 banner。
- 个人布局：使用独立于资源中心的存储 key，将账号/项目/API 范围与部署形态转为固定长度摘要，保留宽度档位，并由版本管理组件布局结构；继续由画布恢复、保存，不复用资源中心缓存。
- 响应式：按实际画布宽度采用桌面、两栏、单栏默认布局；长标题和切换器允许换行，图表随卡片尺寸 resize，保持核心数字、轴标签和内容可读。
- 不借鉴清单：不复制原型顶栏及侧栏，不添加无来源 KPI、装饰区、大表格或统一编辑弹窗；不把视觉告警的旧等级趋势直接替代三来源趋势。
- 确认方式：整体方案已于 2026-10-20 获得用户确认；按本文件实施。

备选为同样七个组件的固定 CSS Grid 展示：适合只读且无需用户调整布局的页面，时间/维度操作仍就地进行，沿用相同图表、状态和快捷入口。其骨架为“3 个摘要 → 快捷入口与主图 → 2 个统计图”，但缺少与资源中心一致的拖动、缩放和个人布局能力，故本次推荐画布方案。

## 告警处理情况：快捷处理卡（已实施）

用户已选定“快捷处理卡”原型并授权实现；原型位于本聊天的 `alarm-handling-actions-design.html`。任务级别 M，主归属 `runtime-ui/modules/rule-engine-manager-ui`；为复用概览的原处理流程，对 `authentication-manager-ui` 仅做公开注册与可选查询上下文扩展。

- 方案档案：保留监控感知页和当前画布，新增 `IotHandlingStatistics / alarmCenterIotHandlingStatistics` 与 `VisionHandlingStatistics / alarmCenterVisionHandlingStatistics` 两个独立组件；保留旧 `HandlingStatistics` 引用兼容。物联、视觉各自使用今天 / 昨天 / 近3天 / 近7天 / 近30天筛选；每卡展示当前范围的未处理数、总量、已处理数、处理率及状态占比。整卡打开对应待处理记录，沿用“分页列表 → 重新查询详情 → 必填处理说明 → 确认处理”。底部口径 / 更新时间小字与组件内部刷新按钮均不显示。只读监控区不引入主搜索、侧栏或额外指标；窄屏两卡顺排。
- 数据口径：沿用 `api/alarmDashboard.ts` 的分类聚合，显式 targetType；按同一 alarmTime 窗口与 state 分组计数，warning 为未处理、normal 为已处理，总量为两种状态之和；处理率使用同一结果计算，成功返回零总量时处理率显示 0%、隐藏状态占比条。每类查询独立失败，不把错误转为零。
- 处理复用：认证模块将既有 `AlarmQuickEntry` 作为 `QuickAlarmEntry` 公开注册；新增可选 trigger slot、查询 terms、scopeKey，既有概览默认行为保持。新仪表盘通过 `moduleRegistry` 消费公开组件，不直接导入认证模块私有路径。列表带当前统计窗口；详情按类型与记录 ID 重新读取。物联提交 `/alarm/record/_handle`，视觉提交 `/ai/trigger/alarms/_handle`，说明必填、trim 后不超过 200 字。提交失败保留输入；成功重新查询统计与后续打开的列表。范围 / 账号 / 项目切换及卸载使旧回调失效。
- 接线与布局：补齐目录四件套、缩略图、双语文案、配置和扫描白名单；新卡默认位于趋势后、排行前。缓存先迁移再交给公共画布：旧完整默认布局升级为九卡默认布局；手动七卡追加两张新卡，手动八卡优先拆分原处理区，保留其他卡坐标；保留旧七卡长 key 的识别，继续使用原短 key。
- 实现入口：`services/handling.ts` 使用现有分类聚合并独立处理来源失败；`AlarmHandlingPanel.vue / AlarmHandlingCard.vue` 按来源展示处理指标，`useAlarmHandlingEntry.ts` 监听公开注册资源。扩展 `useAlarmWidget` 时保留轮询中的已挂载处理面板；只有显式筛选或身份改变才使 scope 失效。默认每张处理卡高度为桌面 6 行、中宽 / 窄屏 9 行；桌面 / 中宽各占 12 列、窄屏各占 24 列。每张只查询本分类，保留旧组合组件的双来源查询兼容。
- 定向验证：`node --test tests/alarmHandling.test.mjs tests/alarmDashboard.test.mjs tests/alarmDashboardStorage.test.mjs tests/alarmConfiguration.test.mjs tests/alarmRanking.test.mjs` 59/59 通过。本次 11 项新增检查覆盖同窗状态聚合、分类隔离、空值 / 非法状态 / 单类失败 / 取消、默认及手动缓存升级、公开列表的时间条件、scope 迟到响应、普通轮询保留详情、KeepAlive 关闭与返回。既有概览 `node scripts/verify-quick-alarms.cjs` 两组处理契约及生命周期检查通过。
- 组件与浏览器：8 个相关 SFC 的脚本、模板和 CSS / Less 编译通过。轻量隔离页面加载真实 AlarmWidget、两张快捷卡、公开注册的 AlarmQuickEntry / AlarmQuickDetail / VisionAlarmContent 和 Ant Design 控件，仅替换平台上下文与接口传输。整卡点击可打开五条分页列表；两类详情字段及必填 200 字说明正确；物联成功后未处理 27→26、已处理 159→160、总量 186 不变，视觉首次失败保留说明、重试后未处理 304→303、已处理 824→825。聚合请求由 12 增加到 26 的普通轮询期间，已打开弹窗与草稿保持。375px 仿真视口的 scrollWidth 与 clientWidth 均为 375px，两卡纵排、数值无溢出，内容区高度与滚动高度均为 482px；无额外刷新按钮与底部说明。
- 验收边界：处理验证全部使用模拟接口，未写入真实业务告警；真实登录整页及服务器按 state 分组的返回仍需联调。本机资源限制下未运行完整 lint/typecheck/build；可在 runtime-ui 执行 `pnpm exec vue-tsc --noEmit -p modules/rule-engine-manager-ui/tsconfig.json` 和 `pnpm -F jetlinks-web-core build -- --module-name rule-engine-manager-ui`。两模块差异检查通过；临时隔离预览已关闭并清理。
- 发布范围：需要同时发布运行时前端中规则引擎与认证模块的静态资源，无后端改动或服务重启。尚未提交 / 推送。

### 处理区视觉搭配与全页标题统一

- 目标：按用户反馈，只优化告警处理情况的外观与默认占用高度，并将本页九张卡片的主标题统一为概览 HomeWidget 的 18px / 600 / 22px。沿用已确认的快捷处理路径及原数据口径。
- 当前外观：物联、视觉使用两个独立白色卡片，与各自排行上下对齐。卡片按未处理 / 告警总量 / 已处理 / 处理率四列铺满，处理入口位于未处理数下方，处理率使用短轨道辅助；不重复来源小标题、日期 / 单位行，也不添加底部说明或内部刷新。快捷处理入口保留，成功零总量显示 0% 且隐藏轨道。个人排版兼容见下文。
- 标题入口：`AlarmWidget.vue` 覆盖快速开始、趋势、处理情况与两张排行；`AlarmMetricPanel.vue` 覆盖顶部三张指标卡。
- 验证结果：4 个修改 SFC 的脚本 / 模板 / scoped CSS 编译通过；处理区高度兼容新增回归通过，相关五组定向测试共 60/60 通过，差异检查通过。真实组件编辑预览核对顶部三卡与处理卡的主标题均为 18px / 600 / 22px，其余主标题共用 AlarmWidget 同一规则。1280px 下处理区为轻分栏和四指标同排，非空及全零状态无溢出；375px 下数据区切为 2×2、两来源顺排，页面宽度与 scrollWidth 均为 375px，处理区内容高度与 scrollHeight 均为 484px。预览只使用样例 props，处理及接口复用此前未失效的验证证据；临时预览已关闭清理，未运行整包构建 / 全量类型检查，未提交 / 推送。

### 处理区零数据展示

- 用户明确要求：成功查询且没有告警时，未处理 / 总量 / 已处理保持 0，处理率统一显示 0%，不显示没有分布意义的灰色占比轨道。有告警时保留原占比及处理入口；查询失败仍显示错误和重试，不作为业务零值。
- 实现入口：`AlarmHandlingCard.vue` 只调整成功零数据的展示，service 保留零分母的 rate=null 契约；不改变查询、统计或处理接口。
- 验证：实际 AlarmHandlingCard 的脚本 / 模板 / scoped CSS 编译通过；4 个真实组件 SSR 用例通过，覆盖成功零告警（0%、无轨道）、非零告警（原比例与占比保留）、全部未处理（0%、保留有效分布）、查询失败（错误态，不显示 0%）。差异检查通过，未为纯展示新增持久化测试或重复整包构建；未提交 / 推送。

### 处理与排行展示优化

- 本次为已确认卡片的局部优化，范围限定在 `visDashboard/AlarmCenter`，不变更接口、统计窗口、处理流程或个人布局。
- 处理区：每个来源突出未处理数，总量和已处理数集中在旁边，处理率使用短轨道辅助展示；统一来源配色为物联蓝、视觉青，减少横向散落和整条橙色的视觉干扰。成功零总量继续显示 0% 且隐藏轨道，错误仍可重试。
- 排行：卡片前十项只显示名称和数量，移除名称前的序号；仅完整结果超过十项且查询成功时显示“查看更多”。
- 弹窗：增加当前维度名称搜索，基于已有完整排行本地筛选，忽略首尾空格和大小写；保留原始绝对名次，分页受控，搜索和维度切换回到第一页，清空后恢复全部结果，无匹配时显示专用空态。
- 排行验证：新增后排行测试 24/24 通过；处理、布局缓存、统计口径和配置引导 48/48 通过。真实组件与 Ant Design 弹窗使用模拟接口核对：从第 4 页搜索第 75 名回到第 1 页且保留原名次；无匹配空态、清空恢复 75 项通过。1280px / 375px 下无横向溢出，零总量隐藏轨道；未运行整包构建，尚未提交。

### 两类处理情况分为独立卡片（已实施）

- 用户已明确改为两个板块，与下面两张排行一一对齐：`IotHandlingStatistics / alarmCenterIotHandlingStatistics`、`VisionHandlingStatistics / alarmCenterVisionHandlingStatistics`。标题分别为“物联告警处理情况”“视觉告警处理情况”，各自保留五档时间筛选、轮询和快捷处理入口，继续使用现有状态聚合和概览处理流程。
- 实施范围：`rule-engine-manager-ui/visDashboard/AlarmCenter` 的目录四件套、共享展示 / hook / service、双语文案，以及 `views/DashBoard` 的默认布局与缓存迁移。保留原 `HandlingStatistics` 类型兼容旧组件引用，不新增后端接口或更改告警处理命令。
- 默认布局调整为九张卡：宽屏两张处理卡各占 12 列，位于对应排行上方；窄屏顺排。拆分后的每张卡仅查询自己的分类，避免两张卡重复查询两个来源。
- 缓存兼容：完整旧默认七卡 / 八卡迁移至九卡默认；手动七卡保留坐标并追加两卡；手动八卡保留其他七卡位置，优先在旧处理卡区域内左右 / 上下拆分，尺寸不足时追加到底部；已有九卡个人布局不覆盖。短 key 及旧七卡长 key 保持稳定。
- 定向验证：五组测试共 77/77 通过，覆盖单来源查询隔离、独立时间筛选、三档九卡无重叠、旧默认七 / 八卡、左右 / 上下拆分、尺寸不足时追加和九卡个人排版不覆盖，并回归完整排行搜索、概览处理契约与生命周期。10 个相关 SFC 脚本 / 模板 / scoped CSS、14 个 TS 语法、中英文键集合及差异检查通过。
- 真实组件预览：1280px 下两张处理卡与各自排行的 x / 宽度一致，各只有一个来源，初次共两次状态聚合；两卡标题均 18px / 600 / 22px。物联切换“昨天”只新增物联聚合，视觉保持“今天”。375px 两卡顺排，页面 scrollWidth=375px，每张内容区 clientHeight / scrollHeight 均为 178px，无横向或内容区溢出。上述请求均为模拟传输；没有写真实告警，真实登录态整页与服务器返回仍需联调。
- 交付边界：本次仅改运行时规则引擎模块；处理入口沿用前一批认证模块公开注册组件，合并发布时两模块资源均需包含。未执行完整 lint / typecheck / build，待执行命令沿用本文件“告警处理情况”验收边界。没有新增依赖或后端重启要求；未提交 / 推送。

### 独立处理卡的内容密度调整（历史，现由环形图替代）

- 原问题：内容仍受 520px 上限约束，在大屏独立卡内只占左半边；处理率缩在次级行，处理入口悬在右上方，且桌面卡高度偏大。
- 采用局部展示调整：未处理 / 告警总量 / 已处理 / 处理率四个指标铺满卡片，未处理区使用较强数字层级和轻分隔，处理入口紧随未处理数；处理率恢复独立指标。420px 以下切为 2×2，不添加指标或解释文案。
- 桌面默认高度由 8 行收为 6 行；中宽 / 窄屏保留 9 行。仅完整上一版默认九卡布局收紧高度，手动九卡位置和尺寸不覆盖；旧七 / 八卡迁移仍复用既有逻辑。
- 验证结果：处理、默认布局、缓存三组定向测试 36/36 通过，新增回归证明完整旧默认九卡由 8 行收紧为 6 行、其他卡片下移量同步调整，手动移动 / 缩放的九卡布局不覆盖。实际处理卡 SFC 脚本 / 模板 / scoped CSS、布局及配置 TS 语法和差异检查通过。
- 视觉核对：真实 AlarmWidget / AlarmHandlingCard 与 Ant Design 控件，平台与接口为模拟边界。在 2372px、1280px 下四指标覆盖整个卡片，外高 186px，内容区 clientHeight / scrollHeight 均为 106px；375px 切为 2×2，外高 288px，内容区高度与滚动高度均为 178px，页面 scrollWidth=375px。零数据保留 0 / 0%，零总量无轨道；非零处理率和短轨道正确；错误场景仅显示错误与重试。移动后的处理入口点击可传递到对应来源的 Popover 触发器，未发送真实处理命令。
- 验收边界：未执行完整 lint / typecheck / build，既有真实接口与处理流程没有改动，本次视觉证据来自模拟数据的真实组件；仍需真实登录页复验。临时预览已关闭清理；更新运行时前端资源后生效，无后端重启要求，未提交 / 推送。

### 告警处理情况改为环形图（历史，现已改为竖向堆叠柱）

- 目标与范围：仅调整 runtime-ui 规则引擎模块的共享 `AlarmHandlingCard.vue` 展示及两张卡片标题，标题为“物联告警处理情况”“视觉告警处理情况”。保留两张独立卡、时间筛选、刷新、快捷处理流程与个人布局。
- 展示方案：环图中心显示告警总数，环形以已处理 / 未处理的真实数量展示占比，旁边保留两项带颜色标识的状态数量及原待处理入口；替换原四列指标和处理率短轨道。复用项目 Echarts 组件和 Ant Design 主题色，不添加统计指标或请求。
- 状态：成功零总量显示中心 0、两项数量 0 和中性空环；失败仍显示错误及重试。两类来源继续使用各自的现有状态聚合，不改变统计与处理接口。
- 实现入口：`components/AlarmHandlingCard.vue` 复用项目 Echarts 与 PieChart，直接使用 handled / active 两项计数；中心总数、图例和处理入口保留，悬停提示沿用平台深色主题。错误态取消整卡按钮的禁用语义，使内嵌重试按钮可独立操作；双语标题与组件表已同步。
- 验证结果：处理、默认布局、缓存三组既有测试 36/36 通过；实际 SFC 脚本 / 模板 / scoped CSS、双语键集合及五个 SSR 场景通过，覆盖混合状态、零数据、全已处理、全未处理和失败。差异检查通过，没有新增依赖。
- 浏览器核对：复用现有 9200 Vite 服务及一个测试标签，真实 AlarmHandlingCard / Echarts / Ant Design 控件使用模拟统计数据；五种成功数据场景的两段值与总数一致，千万级总数可容纳在环心内；2372 / 1280 / 375px 无横向或内容区溢出。Enter / Space 处理触发和失败后重试可用，失败时不绘制图表或虚构零值。仅见开发服务 HMR WebSocket 超时，已通过重新加载实际模块核对最终实现；未发送真实处理命令。
- 验收边界：未运行全量 lint / typecheck / build，真实登录态整页及服务端数据仍需联调，按本文件既有命令执行。未调整查询、处理接口、缓存或布局；刷新开发页面 / 发布运行时前端资源后生效，无后端重启要求；未提交 / 推送。

### 环图卡高度与只读展示调整

- 目标与范围：继续仅修改 runtime-ui 的 `rule-engine-manager-ui`，两张处理情况卡作为统计区展示。桌面默认高度由 6 行（约 186px）提高到 9 行（约 288px），环图由 104px 放大到 176px；窄卡按宽度缩小，保留总数和已处理 / 未处理图例。
- 交互：移除“查看待处理记录”、整卡按钮语义及处理浮层接线，保留两卡各自的时间筛选、刷新和失败重试。接口、统计口径、概览页的处理能力保持原样。
- 兼容：完整旧默认九卡布局（6 / 8 行处理区）升级到新默认并下移排行；已有个人拖动 / 缩放布局保持。组件新增及最小高度统一为 9 行，保证完整环图可容纳。
- 实现入口：`AlarmHandlingCard.vue` 移除处理文案及整卡按钮 / 键盘语义，放大环图与数字；420px 以下图例的标签、数量上下排列以容纳较大计数。`AlarmHandlingPanel.vue` 直接展示统计，`AlarmWidget.vue` 移除处理 scope 和事件接线，删除已无使用方的 `useAlarmHandlingEntry.ts` 及两项废弃双语文案。`dashboardConfig.ts` 与 `alarmDashboardLayout.ts` 同步默认尺寸及旧布局兼容。
- 验证结果：处理 / 默认布局 / 缓存三组 36/36 通过，覆盖历史 6 / 8 行默认布局到 9 行、排行相应下移、不修改原数组和个人排版；3 个实际 SFC 脚本 / 模板 / scoped CSS、2 个 TS 语法、双语 JSON 与差异检查通过。
- 浏览器核对：复用现有 Vite 与一个标签，真实 AlarmWidget / Panel / Card / Echarts / Ant Design 控件，数据 hook 为隔离模拟边界。2372 / 1280px 卡高 288px、环图 176px；820 / 375px 卡高 288px、环图 144px，均无横向或内容区溢出。普通、零值及千万级计数显示完整，没有待处理链接或整卡按钮；点击卡片不打开浮层，两卡时间选中状态独立，错误仅显示失败和重试，重试事件可用。
- 验收边界：未运行全量 lint / typecheck / build；模拟数据的实际组件已核对，真实登录态整页与服务端数据未复验。统计与后端接口没有变化，不需重启后端；刷新开发页面 / 更新运行时前端资源后生效。临时预览已清理，未提交 / 推送。

### 处理情况改为一根竖向堆叠柱

- 目标与范围：按用户明确的“上下、都在一个柱子里面”，仅将共享 `AlarmHandlingCard.vue` 的图表改为一根竖向堆叠柱，下段已处理、上段未处理；总数标在柱顶，图例保留两种状态的精确数量。继续使用两张独立卡、288px 默认高度、各自时间筛选、刷新及只读展示。
- 实施方案：复用项目 Echarts 及相邻柱图的主题色、坐标轴和提示，将同一统计窗口的 handled / active 两项设为同一 stack。小占比区段不强行塞入文字，完整数量始终可从图例读取；成功零值显示 0，失败保留错误与重试。
- 实现入口：`components/AlarmHandlingCard.vue` 改用 BarChart，将已处理 / 未处理两条 series 设置为相同 stack、同一分类；MarkPoint 在总高度处显示总数，图例禁止隐藏区段以保持总数与组成一致。保留平台主题色和提示；只读行为及错误重试保持。
- 验证结果：实际 SFC 脚本 / 模板 / scoped CSS 和六种 SSR 场景通过，覆盖混合、零值、全部已处理、全部未处理、悬殊比例与失败。真实 Echarts 核对五种成功数据的区段值和总数一致，两段的实际 x / 宽度相同且上下相接；零值柱高为 0，没有虚构可见柱段；失败不绘制图表且重试可用。
- 浏览器核对：复用一个标签和现有 9200 Vite，真实 AlarmHandlingCard / Echarts / Ant Design，统计数据为隔离模拟。2372 / 1280 / 820 / 375px 均无横向或内容区溢出，桌面图高 208px、窄卡 176px；总数和图例数量可见，未增加处理入口，控制台无 error。差异检查通过。
- 验收边界：仅本次卡片展示变化，接口、统计、默认布局和缓存沿用上一轮有效验证；未重复运行逻辑测试或执行全量 lint / typecheck / build，真实登录态整页及服务端数据未复验。临时预览已清理，刷新开发页面 / 更新前端资源生效，无后端重启要求，未提交 / 推送。

### 处理情况按时间展示堆叠柱

- 目标与范围：按本轮用户要求，在现有两张只读处理情况卡中将横轴改为时间；每个时间桶一根竖向堆叠柱，下段已处理、上段未处理。保留现有默认高度、独立筛选、刷新与失败重试，不新增指标、处理入口或后端接口。
- 实施方案：沿用现有 `dataCapabilities/visionAlarm.service.ts` 的处理趋势请求模式，在 `services/handling.ts` 对 warning / normal 分别调用现有分类聚合，并附带相同 alarmTime 窗口和时间分桶。今天 / 昨天按小时，近3 / 7 / 30天按天；视觉告警按各时段发生的告警统计当前状态。物联告警的未处理按 alarmTime 统计当前仍未处理的记录，已处理改用 /alarm/record/handle-history/device/_aggregation，按 handleTime 统计 processed 历史。区间合计为已完成的处理次数与当前未处理记录数之和。物联 / 视觉继续显式 targetType 隔离。
- 数据与展示：仅两种状态均成功时合并时间桶，成功聚合省略的桶补 0；任一状态失败或响应非法则该来源失败，不显示残缺总数。区间总量和状态合计由相同桶求和，取消信号继续抛出。图表使用真实时间标签、窄堆叠柱和轴悬停提示，去掉逐柱总数与柱内大字；编辑预览使用一致的确定性时序样例。
- 实现入口：`dashboard.types.ts` 增加处理时间点，`services/handling.ts / preview.ts` 提供时序数据，`AlarmWidget.vue / AlarmHandlingPanel.vue / AlarmHandlingCard.vue` 传递实际查询窗口并绘制小时 / 日刻度。
- 验证结果：`TZ=Asia/Shanghai node --test tests/alarmHandling.test.mjs tests/alarmDashboard.test.mjs tests/alarmDashboardStorage.test.mjs tests/alarmConfiguration.test.mjs` 57/57 通过，覆盖同窗状态与时间条件、稀疏 / 重复桶合并、小时 / 日刻度、跨年窗口、预览合计、目标类型 / 失败隔离、取消、独立筛选及既有布局 / 缓存 / 配置引导回归。3 个实际 SFC 脚本 / 模板 / scoped CSS 与 3 个 TS 文件的轻量编译通过，差异检查通过。
- 浏览器核对：复用现有 9200 Vite 与一个测试标签，真实 Panel / Card / Echarts / Ant Design，外壳沿用实际 AlarmWidget 样式，数据为隔离模拟。7 天、昨日 24 小时、30 天时间轴与堆叠几何、两类区间合计一致；切换视觉不改变物联，悬停显示完整日期和两状态数量。零值无可见柱段，全部已处理 / 全部未处理、悬殊比例和十亿级合计正常，失败不绘图且重试可用。2372 / 1280 / 820 / 375px 初始渲染无横向或卡片内容溢出，桌面图高 208px、窄卡 176px，未捕获页面脚本异常。
- 验收边界：按机器性能约束未执行全量 lint / typecheck / build；没有真实登录态，服务端时间聚合响应与正式整页仍需联调。本次新增真实时序请求接线，不将模拟数据核对视为部署接口验证；沿用现有接口，无后端改动或重启要求。临时预览验收后清理，更新 runtime-ui 前端资源生效，未提交 / 推送。
- 空间利用调整：图表原先固定为 208px 并在处理区垂直居中，在 356px 卡片中复现到图表上下各空出 34px。继续仅调整共享 Panel / Card 的局部样式：将画布分配的剩余高度经 Spin、网格和卡片 body 传至图表，去掉固定高度和居中留白，保留小卡最小绘图高度，并收紧图内坐标轴到图例的间距。数据、筛选、布局缓存和默认卡高保持现有契约。 实际组件隔离核对通过：356px 卡片图高由 208px 增至 276px，上下额外间隙均由 34px 变为 0；2372 / 1280 / 820 / 375px 与 288 / 356 / 450px 卡高的 12 组组合均可伸缩，无横向或内容区溢出。加载保留图表高度，零数据保持 0，失败重试和旧组合卡宽 / 窄展示正常；2 个 SFC 脚本 / 模板 / scoped CSS 与差异检查通过。纯布局调整未重复运行上一轮数据测试，未执行全量 lint / typecheck / build；真实登录整页待复验，刷新开发页面 / 更新前端资源生效，无后端重启要求。
- 图例位置调整：参照现有告警趋势，将两张处理情况卡的图例移至绘图区右上角，左侧保留区间总量，释放原底部图例占用。窄卡把图例移至总量下一行并收紧间隔，保留两状态的精确合计；继续使用同一时间序列、主题色和高度自适应。已用真实 Card / Echarts 与隔离数据核对 2372 / 1440 / 1280 / 1100 / 820 / 375px 及回切，覆盖中英文、普通 / 十亿级 / 零值共 42 组；另核对默认 288px 卡高及旧组合卡宽窄展示。图例与总量 / 坐标轴无重叠，精确合计保留，宽度恢复后图例回到顶部同一行，无横向或内容区溢出。实际 SFC 脚本 / 模板 / scoped CSS 和差异检查通过；仅展示调整，复用既有数据验证，未执行全量 lint / typecheck / build，真实登录整页待复验。刷新开发页面 / 更新前端资源生效，无后端重启要求，未提交 / 推送。
- 图表纵向间距：按用户要求，处理情况图与现有 `AlarmTrendPanel.vue` 使用相同的 grid.top=44、grid.bottom=24；窄卡图例换行时，顶部在 44px 基础上增加该行的 24px，保留既有高度自适应与总量 / 图例布局。仅调整共享 `AlarmHandlingCard.vue` 的间距配置，数据、交互、默认卡高和个人布局不变。同时按用户反馈，将告警总量一行从 14px / 500 主文字色调整为 12px / 400 次级文字色，降低与卡片主标题的视觉竞争，主标题沿用全页 18px / 600 样式。已用真实处理组件和 AlarmTrendPanel 同高对照：1440px 下 288 / 356px 卡高的两图上下间距均为 44 / 24px；375px 下保留处理图换行后的 68 / 24px，回到宽屏恢复 44 / 24px，图例不遮挡、无内容溢出。实际总量样式为次级色 12px / 400，主标题仍为 18px / 600。SFC 脚本 / 模板 / scoped CSS 及差异检查通过；纯展示调整未重复运行数据测试或全量 lint / typecheck / build，正式登录整页待复验。临时预览已清理，刷新开发页面 / 更新前端资源生效，无后端重启要求，未提交 / 推送。
- 卡片样式与资源中心对齐：以 `authentication-manager-ui/views/resources/Dashboard/resourcePage.css`、`components/ResourceSummaryCard.vue` 及资源排行样式的最终运行效果为基线。普通卡标题使用 15px / 600 / 24px，标题栏至少 48px、内边距 8px 16px、底部 1px `#f0f2f5` 分割线；正文内边距 16px，排行标题栏后留 12px，维度说明采用 12px / 18px、`#64748b`，下间距 10px。顶部指标标签采用 13px / 500 / 20px，主值 24px / 600，单位 12px，图标 42px；为适配既有 120px 卡高，保留主值 28px 行高、上下区 4px 间距。卡片用边框、8px 圆角和指标底栏分割线与资源中心保持一致，默认外阴影关闭。卡间距仍为 16px，保留 34px 网格步长与个人布局。图表字体继续由 `hooks/useAlarmTypography.ts` 管理；不跨业务模块深引用 CSS，不改变数据与交互，空态继续在剩余绘图区居中。

## 组件拆分与数据方案

当前九个目录和类型已实现，沿用原分组并保持旧类型兼容；其中两张处理情况卡是在既有七卡基础上新增；旧组合卡仅保留类型兼容。

| 原型区块 | 新目录 / type | 数据与交互 |
| --- | --- | --- |
| 今日事件 | `TodayEvents` / `alarmCenterTodayEvents` | 原始视觉事件的今日数量与 AI 复判拦截率；事件定义已确认 |
| 今日物联告警 | `IotAlarms` / `alarmCenterIotAlarms` | 今日产生数量；底栏为历史累计、当前未处理、已处理 |
| 今日视觉告警 | `VisionAlarms` / `alarmCenterVisionAlarms` | 今日产生数量；底栏与物联卡保持相同语义 |
| 快速开始 | `QuickStart` / `alarmCenterQuickStart` | 配置物联告警规则、配置视觉告警规则、配置通知模板、配置通知渠道；按账号实际可访问菜单生成入口 |
| 告警趋势 | `AlarmTrend` / `alarmCenterTrend` | 事件、物联、视觉三系列分组柱；支持原型五档时间 |
| 物联告警排行 | `IotStatistics` / `alarmCenterIotStatistics` | 今日按告警类型、设备类型聚合；水平条形图 |
| 视觉告警排行 | `VisionStatistics` / `alarmCenterVisionStatistics` | 今日按告警类型、摄像头聚合；水平条形图 |
| 物联告警处理情况 | `IotHandlingStatistics` / `alarmCenterIotHandlingStatistics` | 独立五档时间、按小时 / 日展示已处理 / 未处理竖向堆叠柱，保留区间总数；只读统计 |
| 视觉告警处理情况 | `VisionHandlingStatistics` / `alarmCenterVisionHandlingStatistics` | 独立五档时间、按小时 / 日展示已处理 / 未处理竖向堆叠柱，保留区间总数；只读统计 |

快速开始文案校验：中英文 JSON 解析通过，仅修改两处既有 key 的展示值；纯文案调整未运行完整 lint/typecheck/build，无后端重启要求。

### 告警排行前十与查看更多（已实施）

- 目标与范围：按用户明确要求，将两张统计卡改为“物联告警排行”“视觉告警排行”。这是现有共享区块的局部展示及弹窗改造，继续由 `rule-engine-manager-ui` 承载，保持组件 type、维度、今日窗口、资产权限、布局及配置引导。
- 方案：卡片沿用横向条形图，按告警数降序固定显示前 10 项，显示名称和数量；完整结果超过十项且查询成功时，标题栏提供“查看更多”，在只读弹窗按当前维度浏览和搜索完整排行，弹窗支持分页与滚动。结构为“标题 / 维度 / 按需查看更多 → 今日排行前十”，弹窗为“标题 / 当前维度与今日 / 名称搜索 → 全部名次、名称、数量”。不新增页面、主筛选、编辑流程或额外指标。
- 实施步骤：先让排行 service 保留完整已排序结果，再在展示组件截取前十；接入 Ant Design Modal / Table 展示全部项，移除与固定前十冲突的展示数量配置，同步双语标题与说明。聚合达到现有接口返回上限时进入错误态，避免将截断结果当成“全部”。
- 实现入口：`services/statistics.ts` 保留今日全部正数量排行并稳定排序；`AlarmStatisticsPanel.vue` 按 `alarmRankingLimit=10` 展示名称、数量及横向条形图，卡片不再随条目数增高。`AlarmWidget.vue` 提供按需加载的“查看更多”，`AlarmRankingDialog.vue` 用 Ant Design Modal / Table 展示当前维度的完整排行，`hooks/useAlarmRanking.ts` 管理完整名称搜索、原始名次和受控分页，默认每页 20 项，可切换 50 / 100 项；关闭或离开页面清理浮层，切换维度关闭旧弹窗。历史保存的数量统一按十项呈现，不迁移组件 type、个人布局或存储 key。
- 验证结果：`node --test tests/alarmRanking.test.mjs tests/alarmDashboard.test.mjs tests/alarmConfiguration.test.mjs` 41/41 通过，包含 12 项新增排行检查；覆盖 75 项完整结果、设备产品汇总、聚合上限保护、历史数量设置、前十名次与数量、少于十项 / 空态、两类弹窗全部 75 项及关闭、切换维度关闭旧弹窗。配置引导与既有统计口径回归通过。
- 浏览器与轻量检查：隔离页面加载真实两类卡片、ECharts 和 Ant Design 弹窗，接口边界使用 75 项模拟响应。目视确认各卡片只显示十名；物联弹窗可翻到第 75 名，关闭恢复卡片；视觉切换摄像头维度后弹窗摘要与列名同步，控制台无 error。临时服务及标签页验收后关闭，未写业务数据。4 个相关 SFC 脚本 / 模板 / 样式、4 个 TS 文件语法、双语 JSON 键集合和 `git diff --check` 通过；现有 9200 Vite 对卡片、弹窗和排行 service 转换均返回 200。按机器性能约束未执行全量 lint/typecheck/build；真实今日无告警，非空生产样本仍需联调。更新 runtime-ui 前端资源后生效，无新增依赖或后端重启要求。

### 未配置告警规则时的配置引导（已实施）

- 展示范围由 `AlarmWidget`、`AlarmConfigurationGuide` 和 `useAlarmWidget` 共同承载。顶部今日事件、今日物联告警、今日视觉告警只展示真实统计值与图标，成功零值显示 `0`。快速开始保留原有授权入口，移除“未配置”标记。顶部指标与快速开始不订阅规则配置检测。
- 下方趋势、处理情况、排行在数据查询成功且无记录时，复用 `CloudEmpty` 展示居中插图、标题、说明与授权配置入口。空态插图为 40px，按钮使用 24px 紧凑尺寸。单来源按钮为“前往配置”，双来源按钮为“物联配置 / 视觉配置”。短卡片隐藏插图，内容超出时允许卡内滚动。
- 趋势按当前时间范围的数据决定空态，任一来源有记录即展示柱状图。有数据时不显示其他来源的未配置提示或配置按钮。已有事件和历史告警继续展示。处理图补齐的全零时间桶仍属于无记录。
- 配置检测以物联 `/message/preprocessor/device-alarm/_query` 和视觉 `/ai/trigger/tasks/_query` 为准，视觉查询限定 `type=visualAlarm`，两个来源均只查询第一页的一条配置。沿用账号 / 项目请求身份，不附加时间或启用状态筛选，禁用规则仍属于已配置。只有成功确认无规则时才显示配置说明，配置失败或 403 使用中性空态，无可访问菜单时不提供配置按钮。数据查询失败或部分失败保留原错误展示。
- `services/configuration.ts` 校验配置响应并映射来源。`hooks/useAlarmRuleConfiguration.ts` 按仍挂载消费者共享同作用域状态，每 60 秒重查，最后一个消费者离开即取消请求并清理。预览使用样例且无真实请求或跳转，账号 / 项目切换及返回页面时重新核对。
- 相关四组测试共 90/90 通过，覆盖零值、全零时间桶、两种单来源有数据时的图表展示、配置权限、导航和失败隔离。修改组件的脚本、模板、样式编译及双语 JSON 检查通过。隔离展示和静态预览已核对 40px 插图及紧凑按钮，真实项目入口需验证码登录，尚未完成该项目的真实接口联调。未执行完整类型检查或构建。验证命令为 `TZ=Asia/Shanghai node --test tests/alarmConfiguration.test.mjs tests/alarmDashboard.test.mjs tests/alarmHandling.test.mjs tests/alarmRanking.test.mjs`。
- 交付需更新 runtime-ui 前端静态资源。

### 截断名称的完整内容提示

实现：AlarmStatisticsPanel 的名称列按容器实际宽度分配并限制上限；被省略的轴标签可以直接悬停查看完整名称，柱子原有的名称与数量提示继续保留。AlarmQuickStartPanel 的标题与说明统一复用共享包 Ellipsis，仅在文字实际溢出时提示。保持单行排行、原始标签、数量、筛选、跳转与统计口径，不增加说明图标或额外业务文案。AlarmStatisticsPanel 与 AlarmTrendPanel 的图表提示统一使用平台 Tooltip 色板，弹出到卡片外并允许长名称换行；自定义轴标签提示对名称执行 HTML 编码。资源中心的配套处理见 authentication-manager-ui/docs/resource-center-dashboard.md。

验证：浏览器隔离预览使用实际展示 SFC、共享 Ellipsis 和 ECharts，接口边界使用替身；320/520/960px 标签列伸缩、长短中英文名称、零数量标签、短标签无空白提示框、原有柱图名称/数量及快捷入口回调通过。包含尖括号的名称按纯文字显示，图表提示挂载到 body、可换行，并与普通文字提示使用相同深色背景/白字。本模块 3 个 SFC 的脚本/模板/样式、node --test tests/alarmDashboard.test.mjs（11/11）及 git diff --check 通过。未在真实部署页面复验；按性能约束未执行完整 lint/typecheck/build，需要时在 runtime-ui 执行 pnpm exec vue-tsc --noEmit -p modules/rule-engine-manager-ui/tsconfig.json 和 pnpm -F jetlinks-web-core build -- --module-name rule-engine-manager-ui。需发布 runtime-ui 前端静态资源，无后端重启要求。

### 可复用能力与待补齐项

- `alarm.device.summary` 已支持显式时间窗口内的总量、未处理、已处理。其默认窗口为当天，历史累计必须显式查询全历史或复用不带时间条件的 count API，不能将默认结果当累计。
- `alarm.vision.summary` 提供告警记录状态计数和告警历史触发计数，两者属于不同统计粒度。建议新仪表盘的两类告警统一使用告警记录粒度，主值、底栏、趋势与分布沿用同一粒度；复用 service/API 时核对 `total` 和 `alarmCount` 的来源，不直接互换。
- `alarm.vision.ai-review.summary` 已提供 `filtered`、`valid`、`total` 与 `filterRate`；显式传入今日窗口。顶部三张统计卡的成功结果继续展示真实数值：无已完成复判时拦截率展示 `0%`，成功空数量展示 `0`；请求失败的指标按 `failed` 标记显示 `—`，悬停说明失败，保留同卡成功数据。卡片不再附加错误条或重试按钮，不改变统计接口与计算口径。
- `alarm.event.summary` 当前合并物联与视觉告警，并非复判前的视觉事件总量；不能仅因名称包含 event 就用于原型“今日事件”。
- `alarm.vision.trend`、`alarm.vision.type.distribution`、`alarm.vision.channel.rank` 可作为视觉系列、告警类型与摄像头维度的复用入口；核对它们与新卡片的统计粒度后选用。
- 原始事件趋势、物联趋势和物联两个统计维度尚无与原型完全对应的已注册 DataSource。优先由本模块 widget service 组合现有 `/ai/task/history/*`、`/dashboard/_multi` 和物联告警聚合 API；不为图表展示新建后端接口或改动既有能力 ID。
- 设备类型参考原型中的“温度传感器、烟感探测器”等业务分类；实施前核对产品/设备分类字段及聚合关联方式。服务端聚合后批量补全名称，避免逐设备请求或全量明细拉取，也不以 `targetType=device/product/organization` 代替这些业务类别。

### 已确认与建议采用的统计口径

1. **今日事件（已确认）**：权限范围内原始视觉事件上报量，包含后续被拦截的事件，按业务事件时间统计。同一条上报及其后续复判执行不能重复计数。
2. **误报拦截率**：建议为今日成功完成告警复判的拦截数 / 成功完成复判数；与今日事件共用时间范围，但分母是已复判事件。
3. **两类告警卡片**：建议统一使用告警记录粒度，主值为今日新增记录数，底栏为历史累计及其中当前未处理/已处理记录数；顶部今日事件、今日物联告警、今日视觉告警三张指标卡直接展示底栏指标，不附加统计口径悬浮提示。已核对公共组件只移除 Tooltip 包裹，底栏指标模板、脚本和样式保持一致；Vue SFC 脚本、模板、样式检查及差异检查通过。本次未运行完整类型检查、构建或真实页面悬停复验。重复触发次数若需单独分析，另行明确展示语义。
4. **趋势与分布**：趋势三系列使用同一窗口、时区与时间桶；两张分布图独立固定今日，不随趋势切换。今天/昨天按小时，近 3/7/30 天按自然日。时区沿用项目实际契约，并在真实接口联调中确认。

接口成功且明确没有记录时展示真实零值/空态；缺失字段、非法响应与请求失败进入错误或未提供状态。缺失时间桶保留缺失含义。编辑预览使用独立确定性样例，正式运行使用真实数据。

## 组件编写与接线规则

```text
visDashboard/AlarmCenter/
  manifest.json                      # 沿用现有分组
  shared.ts / dashboard.types.ts     # 保持旧类型兼容，新增明确的配置与展示类型
  components/                       # 共享指标、趋势、条形图、快捷入口展示与配置表单
  hooks/                            # 取数生命周期、筛选状态、导航
  services/                         # 查询编排、校验、归一化、独立预览样例
  <八个组件目录>/
    config.ts
    index.ts
    <Component>.vue
    Config.vue
    thumbnail.svg
views/DashBoard/
  index.vue                         # 页面组装与既有助手接入
  useAlarmDashboard.ts              # 发现范围、布局、存储 key
```

1. 每个入口导出 `Xxx`、`XxxConfig`、`XxxConfigProps`，运行与配置 SFC 都懒加载。`config.type` 与运行描述符 name 一致，默认业务配置归入对应 type 命名空间，提供完整网格默认值和最小尺寸。
2. 运行组件沿用 `info` / `isEdit`，必要布局样式由当前契约传递；配置面板使用 `activeComponent` 和 `change(value, key)`。采用资源中心当前实际契约，不新增 `configData` 适配层。
3. 缩略图沿用资源中心 `thumbnail.svg`，由组装入口提供给 `catalog.thumbnail`；共享 discovery 无需业务专属分支。页面只加载本模块这七个入口，防止旧组件或其他分组进入默认页面。
4. 指标卡三处和统计图两处复用本组展示组件；复用边界为相同展示职责和数据契约。纯展示组件通过语义事件交互，API、路由、轮询和全局状态放 hooks/services。
5. Hook 负责 loading/error/empty、请求取消、过期响应废弃、完成后调度下一次轮询、配置和项目切换重载、KeepAlive 停用与卸载清理。每次筛选/配置/作用域变化取消同实例旧请求；完成后再调度下一轮，不新增跨项目共享的业务结果缓存。
6. `isEdit=true` 停止真实请求与菜单跳转；页面拖动缩放由 `layoutEditable` 控制，不能把布局编辑与样例预览混为同一状态。
7. 新增 Vue/JSX/TSX 控制在 300 行以内，保持 Vue 3 `script setup lang="ts"`、明确类型和模块中英文文案。组件层级不超过 5 层。
8. 单一数据源失败不让整页不可用；趋势部分失败时保留成功系列，以中性提示和悬停文案说明失败来源。图表整体失败复用 `CloudEmpty`，处理情况按来源独立展示失败空态。错误态不提供重试按钮，沿用既有自动刷新，保留时间/维度切换操作，不新增错误包装或重试机制。

## 实施顺序

1. 锁定上述统计口径，核对真实聚合响应、设备分类关联、时间桶与权限；明确每个显示值的数据来源及空值含义。
2. 在原有分组补齐七个组件的元数据、懒加载入口、配置面板与缩略图；完成可复用展示和明确类型。
3. 接入现有 service/API，补齐本组缺失聚合编排，处理局部失败、请求去重、竞态和预览隔离。
4. 在现有 `views/DashBoard` 组装画布、响应式默认布局、快捷入口及个人布局存储，保留现有路由注册和助手接入。
5. 完成定向验证并将实际结果、剩余风险回填本文件；已有 commit/PR 时再补交付引用。

## 验证与外部依赖

本次完成七个组件、页面组装、模块菜单定义与中英文文案；未修改后端或运营端。复用既有 9200 Vite 服务，临时验收入口已移除。

验证范围：

- 静态：七组三组导出、唯一 type、缩略图可达、语言包 JSON、SFC 与 TS 语法、文件职责及行数、`git diff --check`。
- 定向数据/生命周期验证：今日/昨日跨日边界、累计与今日分离、复判分母为零、真实零与缺失值、三系列对齐、分类名称补全、整体 / 局部失败展示、配置/项目变化后的迟到响应和卸载清理、预览零请求。
- 复用现有数据能力专项：`pnpm -C runtime-ui/modules/rule-engine-manager-ui run test:data-capabilities`；只有改到既有助手接线或工具时再运行对应专项。
- 页面：复用现有本地运行时页面核对三层布局、五档时间和四种统计维度、四个快捷入口的权限和目标、拖动缩放后刷新恢复、宽/窄卡片内容及横向溢出。操作前后保护原有个人布局。
- 性能约束：不默认执行全项目构建。待补充门禁为 `pnpm -C runtime-ui exec vue-tsc --noEmit -p modules/rule-engine-manager-ui/tsconfig.json` 和 `pnpm -C runtime-ui build:standalone`；确需运行前先说明原因和资源安排。模块当前没有 lint 脚本。

真实验收依赖登录态、告警/视觉事件资产权限、对应聚合接口和有效样本。若现有后端没有所需设备分类/事件聚合能力，先在本文件记录具体缺口，再确认后端范围。

预计仅发布 runtime-ui 静态资源，无后端服务重启要求。开发环境新增目录后若 Vite 保留旧 glob 缓存，需要使 `dashboard-sources.ts` 失效或重启现有运行时 Vite 服务。提交与 PR 尚未创建。

## 实施结果与验证

### 个人布局缓存 key 简化

已实现：将原来包含 URL 编码作用域和完整组件清单的长 key 收敛为 `alarm-dashboard:v1:<作用域摘要>:<宽度档位>`。复用已安装的 `crypto-js` 生成 32 位十六进制 MD5 摘要，宽屏 key 固定为 56 个字符。账号、项目、API 与部署形态仍共同参与摘要计算；宽屏/中等/窄屏分别保存，不调整已保存组件的位置和尺寸。组件结构由缓存版本管理，不在新 key 中重复列出七个组件名。

实现入口：`views/DashBoard/alarmDashboardStorage.ts` 负责生成新旧标识，`useAlarmDashboard.ts` 提供给页面，`index.vue` 将旧标识通过现有 `DashBoardCanvas.legacyStorageKeys` 契约传入。沿用公共画布迁移逻辑：新缓存优先，迁入旧布局成功写入后才移除旧 key；存储写入失败继续使用旧布局并保留原记录。迁移只读取当前账号/项目/API/部署和宽度档位对应的精确旧 key，不遍历其他缓存。编辑预览不启用持久化。

验证：`node --test tests/alarmDashboardStorage.test.mjs` 7/7 通过，覆盖固定长度与确定性、账号/各项目标识/API/部署及宽度隔离、精确旧 key 重建、原始坐标尺寸完整迁移、新缓存优先、损坏缓存/存储不可用/写入失败时保留旧数据，以及清理失败时继续使用迁入结果。两个 TypeScript 文件的语法、页面 SFC 脚本/模板/样式和 `legacyStorageKeys` 接线检查通过；现有 9200 Vite 服务转换新 helper、页面 hook 和页面入口均返回 HTTP 200，`git diff --check` 通过。本次未操作用户浏览器中的缓存，实际迁移在刷新挂载画布时执行。未运行全量 lint/typecheck/build，无新增依赖或后端重启要求。

### 页面滚动与快速开始展示

整页外观与资源中心对齐：资源中心在所属模块 `index.ts` 的 `getContentPanelOverrides()` 中声明 `resources/Dashboard: false`，卡片之间直接露出项目页面背景。告警仪表盘采用相同扩展点，对 `rule-engine/DashBoard`、`AlarmDashboard` 与 `/alarms/dashboard` 声明 `false`，移除整页额外白底、阴影、圆角和内边距；保留各业务卡片自身外观及布局壳层的页面留白。删除此前仅调整祖先面板溢出的页面 CSS，个人坐标与尺寸、公共面板默认行为保持原契约。已核对模块导出注册、三个别名关闭面板且无关页面不受覆盖；页面 SFC 脚本/模板/样式和 `git diff --check` 通过。声明随代码加载生效，刷新页面即可，不依赖重新初始化菜单。

滚动规则：页面根不收缩，画布随内容自然增高，由最外层页面承担滚动。此前隔离复现曾确认统一 `ContentPanel` 的默认 `overflow: auto` 会在面板高度不足时形成内部滚动；当前直接移除这层包裹，画布内容规则仍保证自然高度及可见溢出。

`components/AlarmQuickStartPanel.vue` 已对齐资源中心 `QuickStartPanel.vue` 的浅蓝渐变、轻边框、32px 蓝/青图标徽章、等高网格、文案层级及悬停反馈；窄容器采用单列和 28px 图标，奇数项末项铺满。继续使用四项原入口与原权限逻辑。

默认比例调整：`views/DashBoard/alarmDashboardLayout.ts` 的宽屏快速开始由 `w=8` 改为 `w=12`，趋势由 `x=8,w=16` 改为 `x=12,w=12`，二者各占半行并与底部统计卡片对齐。保留整行高度，避免入口过窄造成接近方形及说明截断；继续由画布优先恢复已保存的个人位置/尺寸，不升版存储键或清理个人布局。`node --test --test-name-pattern='every responsive layout' tests/alarmDashboard.test.mjs` 通过，三档布局均保持七个独立组件、无重叠且不越过 24 列；`git diff --check` 通过。此次只调整默认坐标，复用已有快速开始宽窄渲染证据，不重复执行整项目构建。

验证：原有背景面板的隔离复现测得 1862×955 时 `clientHeight/scrollHeight = 851/916`，用于确认内部滚动来源；当前方案改为不挂载面板，不将旧包裹结构的结果当作当前整页验收。快速开始组件在 720×320、420×390 独立挂载的验证继续有效：四个按钮无内容溢出，图标分别为 32/28px，四个原始 `open` 事件通过。未执行全量构建，当前登录态整页视觉复验仍待完成。临时诊断代码和测试页已移除，无后端服务重启要求。

### 标题栏切换项样式

告警趋势、两类处理情况和两个统计卡片共用 `visDashboard/AlarmCenter/components/AlarmWidget.vue` 的分段切换样式，与资源中心的浅灰背景、白色选中块、蓝色选中文字、9px 外圆角、6px 选中块圆角及选项间距保持一致；继续沿用现有选项和切换行为。

### 实际代码与口径

- 七个组件保持三组懒加载导出、独立配置命名空间与 SVG 缩略图；`components/AlarmWidget.vue` 统一状态承载，指标、快速开始、趋势和统计分别由纯展示组件负责。配置的应用/取消沿用 core 画布草稿协议。
- `api/alarmDashboard.ts` 沿用平台 request、取消信号和资产上下文。所有物联/视觉 count 与 aggregation 显式附带 `targetType=device/aiTaskMediaTarget`，兼容当前部署只按路径注入权限而未限制类型的行为。现场最初两卡都返回 1,107；补充显式目标后物联 19、视觉 1,088，状态数各自闭合。
- `services/metrics.ts` 将今日数量与无时间条件的历史累计分别查询，部分指标失败保留成功结果；复判只统计 `taskType=reviewHandle`、`success=true`、非等待且 `hitResults=0/1` 的历史。
- `services/query.ts` 以业务 `timestamp` 查询原始事件，排除单独保存的复判记录；统一检查 success、返回结构与计数，非法响应进入失败状态。
- `services/trends.ts` 以同一自然日范围/粒度组装三来源；物联与视觉使用告警记录 `alarmTime` 聚合，事件使用 `/ai/task/history/aggregation/_count`。系列失败独立标示，缺失桶不伪装为零。
- `services/statistics.ts` 固定今日记录口径。物联设备类型先按 `targetId` 聚合，再按每批最多 200 个有权限设备补全 `productId/productName`，汇总为产品类型；摄像头以告警记录的 `sourceId/sourceName` 聚合，保持与指标同一记录粒度。
- `views/DashBoard/useAlarmDashboard.ts` 仅发现九个当前入口；宽度分档布局在 `alarmDashboardLayout.ts`，缓存按账号、项目、API、部署和宽度档位隔离。窄屏快速开始增加默认高度，四个入口均完整显示。
- 模块 `baseMenu.json` 在现有告警中心根 ID 下补回 `rule-engine/DashBoard`，路径为 `/alarms/dashboard`；当前服务端保存的菜单没有此项，代码没有替用户修改服务端菜单。

### 已完成验证

- `node --test tests/alarmDashboard.test.mjs`：11/11 通过，覆盖自然日跨月范围、非法响应/真实零、原始事件排除复判、拦截率分母、今日/累计分离、局部失败、三系列窗口、205 台设备分两批补全、摄像头记录口径、显式目标类型和资产参数、三档布局、预览零请求及卸载取消、七组导出和双语键对齐。
- `node dataCapabilities/dataCapabilities.test.mjs`：通过，现有 17 个能力的 manifest/source/output schema 与文案保持一致。
- 本次 47 个 Vue/TS 文件的 SFC 脚本、模板、样式及 TS 语法定向检查通过，均未超过 300 行；中英文 JSON、菜单 JSON 和 `git diff --check` 通过。首次扩大检查到未改旧组件时，三处旧 Less 依赖宿主注入变量，随后检查收敛到本次改动范围。
- 定向 `vue-tsc` 纳入全部新增 Vue/TS 及页面，依赖链报告 473 项诊断，本次新增和修改路径无诊断；整体检查未通过。没有执行全项目 lint 或生产构建，模块未配置 lint 脚本。
- Vite 实际转换的正式页面及组件入口均返回 HTTP 200；修正了现有 `setup-name-support` 插件无法解析外部 `defineProps<AlarmWidgetProps>` 的问题，入口使用带明确属性类型的声明，不改公共构建插件。
- 带现有登录态的临时验收画布挂载七个真实组件：原始事件主值随真实上报增长；物联累计 19（未处理 5、已处理 14），视觉累计 1,088（未处理 1,084、已处理 4）。当天两类告警均为 0，统计面板显示业务空态。
- 五档时间切换、物联按类型/设备类型、视觉按类型/摄像头均可操作；1600/800/420px 实际容器布局目视核对通过，800px 双列和 420px 单列快速开始四项完整显示。配置标题取消后保持原值，应用后标题立即更新。编辑预览用独立确定性样例验证非空图表，不修改服务端数据。
- 四个快捷入口实际跳转通过：物联规则 `/alarms/rules/iot`、视觉规则 `/alarms/rules/visualAlarm`、消息模板 `/alarms/notify/template`、通知渠道 `/alarms/notify/delivery`。临时验收脚本、页面注入及专用 tsconfig 已移除，宿主 `index.html` 与验收前逐字一致；临时测试标签页已关闭并恢复原型标签页。

### 剩余验收与发布依赖

- 当前真实今日告警为空；非空设备产品分类补全、摄像头统计和排名已用隔离响应验证，仍需真实非空样本验收。
- 普通侧栏导航需先同步并启用 `/alarms/dashboard` 菜单；本次仅验证临时挂载及正式页面的 Vite 转换，没有把临时挂载视为正式菜单验收。
- 拖动、缩放与缓存恢复复用现有 core 实现，本次未完成正式菜单页的刷新恢复验收；KeepAlive 的真实停用/激活交互也保留为部署后复验项。
- 发布 runtime-ui 静态资源后生效，无后端服务重启要求；已有开发服务通过失效共享扫描模块识别新目录，无需本次重启。代码未提交或推送。

处理卡标题文案校验：中英文 JSON 解析、告警文案 key 对齐与目标标题检查通过，git diff --check 通过；本次仅修改标题，未运行完整 lint/typecheck/build，无后端重启要求。
