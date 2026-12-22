# 业务目标操作与履约核对

从[业务目标](../views/BusinessGoal/index.vue)进入。直接负责只按当前用户本人筛选。关注列表用于日常跟进，历史未结从履约核对进入。总览按授权限量读取。即使当前没有可见结果，有继续按钮时仍可向后查找。

## 交接

- 修改负责人时沿用编辑、试查和发布。核对原负责人、新负责人、影响及生效时间。若当前窗口可确定且未另选时间，优先建议下一完整期。更改负责人不会授予权限或更换执行人。
- 后台执行人由接任者本人打开[接续执行](../views/BusinessGoal/GoalHandover.vue)，选择目标，核实服务器预览的时间并填写原因。提交后等待调度切换。已有接续预约时不能编辑覆盖，从“管理预约”查看当前和待生效的约定。按服务器允许的操作撤销或本人接任，核对放弃的改动、切换时间和暂停区间后填写原因。认证或请求失败时清空候选、预览和原因，重试从第一页重新核权，不自动重提交。
- 预约和当前生效版分开展示。自然到期仍需关注原期尾项。停用会阻止继续执行和办理，保留有权查看的历史。从[收尾与停用](../views/BusinessGoal/GoalClosure.vue)查看当前时点的期间、持续偏差及尾项。停用前重新核对影响，仍被有效引用时无法确认。

## 核对与办理

[履约核对](../views/BusinessGoal/GoalFulfilment.vue)可按历史未结、当前负责人、原期负责人、目标选集、范围和被考单位查询。团队须按对象类型和对象明确选择。多重归属不等于获权。原期责任由当时版本决定。

先在总览继续加载所需目标，再从已加载目标中选择，最多 100 个。超过 32 个时自动请求分批核对。只在首查返回完整摘要时展示总数。按原因下钻，核对原期、限制及证据，再按权办理并返回重查。续页、覆盖不全或筛选后的空页均不能证明全体已结清。换条件、版本变化、撤权或令牌失效时重新加载。正式下载需重新读取指定确认版。

## 运行端推进计划

[运行端 #197](https://github.com/jetlinks-v2/rule-engine-manager-ui/pull/197)已接入可达性、临期定位、条件推演和同一事项回验。规则在原业务命令侧核权与去重，页面只回查原事项。业务契约、计算、跨服务权限、阶段依赖和 A/B/C/X 用例由后端 `docs/business-goal-verification.md` 的[业务目标主计划 #330](https://github.com/jetlinks-v2/rule-engine-manager/pull/330)维护。页面只消费授权结果，复用原抽屉、报告与对象导航。旧服务不显示临期入口。返回时重取授权和版本，`obligation.key` 不同则回原期核对，不能把新轮次当作本次办理结果。

| 任务与依赖 | 入口与交付 | 通过条件 |
|---|---|---|
| U13-1 · T02 | [进展](../views/BusinessGoal/Results.vue) 标明截点、原期和试算身份，按 `reachability` 展示已够、仍可达、须全成、仅靠未来不够或依据不足 | A01–A07。已够不代表已确认。旧 `allowance=0` 不能推断失败。动态事项仅显示服务端 `whatIf` 条件结果及假设，不作为预测 |
| U13-3 · T05 | [进展明细](../views/BusinessGoal/useGoalResults.ts) 从临期数按截止点续查，沿用[接口封装](../api/business-goals.ts)。开通 `pendingItems`、`outlook.pendingReady=true` 且有未到期项时才可进入 | C01–C03。默认覆盖最近截止点，按个人筛选上限续查。待履行去原业务，已提交待复核去原复核入口，跨期说明归属。未建全索引只能提示暂不可定位 |
| U13-4 · T06 | [原报告与偏差](../views/BusinessGoal/useGoalReviews.ts) 沿用原定位及复验入口。展示原事项、办理候选、采用证据和目标前后差异 | C04–C06。无偏差时刷新原事实。逾期补办仍记超期，迟到的按时证据重取原期更正预览。无证明不归因 |
| U13-5 · T05、T06 | [页面授权](../views/BusinessGoal/goalAccess.ts) 与原请求取消机制共同保护返回、翻页、换人及切换目标 | X01–X03、X05。回到页面重取授权和版本，失权清空旧详情、数量与链接。旧游标重查，不静默提交、跨期替换或重发动作 |
| U13-2 · T03、T04 | [关注列表](../views/BusinessGoal/useBusinessGoals.ts) 并列呈现风险、已发生的偏差和未结。`dueBefore` 只改变个人筛选 | B01–B06。退出范围不等于恢复。页面不直连内部总线、不逐行订阅。刷新无副作用，断线或关闭自动化时人工路径仍可用 |
| U13-6 · T07 | 复用[测试集](../tests/businessGoals.test.mjs)，核对 API 字段、枚举、文案、类型、构建、浏览器及网络请求 | X04–X06。异常整改、电表采集、设备负责人三例覆盖首屏、空页续查、多人办理、重复点击、慢请求和权限变更，无逐成员请求 |

联调使用真实进展组件及模拟业务响应，覆盖首屏无明细请求、临期翻页、19/20 与 18/20 两种条件结果、迟办仍超期和翻页失权清空。[后端 #330](https://github.com/jetlinks-v2/rule-engine-manager/pull/330) 已在独立节点验证重连补查、真实规则执行与隔离命令幂等。页面不依赖订阅开关，不根据回执直接改判。没有可靠回执的外部动作仍由人工核实。

## G15.4 运行端履约复盘

**实现边界。** 沿用 [2.21 运行端 #197](https://github.com/jetlinks-v2/rule-engine-manager-ui/pull/197) 和 [后端 #330](https://github.com/jetlinks-v2/rule-engine-manager/pull/330)。业务判据和 A–E 组用例统一维护在后端 `docs/business-goal-verification.md` 的「G15 履约复盘」。在现有履约核对抽屉和原报告中完成，不另建菜单、看板、趋势图或配置入口。

### 从核对到回验

1. **选择一个目标。** 在 [GoalFulfilment.vue](../views/BusinessGoal/GoalFulfilment.vue) 的原行进入「比较期间」，明确显示目标、时间范围、时区及考核单位。原选区、游标、筛选和汇总保留。多目标逐个查看。负责人、对象、关注原因筛过的行不能直接连线。明确告知将核对该目标的完整应评日历，再发起独立只读请求。单位筛选保留已验证的单位，不静默改为整体。
2. **读变化。** 优先展示原期与后期的有效判定、实际值/标准、差距、未结和可比原因。按期排列，差异紧邻后一期展示，窄屏自动换行。分布保留各类数量，比例保留分子分母。逐对象考核同时展示单对象标准和约定的整体达标占比，差距沿用服务端返回值。有名单证据时区分进入和退出。连续期数注明“所选范围内”。仅可比且服务端返回差值时显示增减，比例标百分点。旧确认、待更正和已生效分开。缺评留空位和原有办理入口，不用最近有结果的一期顶替。
3. **查具体偏差。** 只在用户选择一个有权查看的对象后加载轨迹。区分持续未办、已恢复、恢复后复发和依据不足。显示各次起算、截止、履行时点和原报告来源。新轮次单列。固定时格回原报告看缺格，未提供偏差轨迹时不展示“零复发”。
4. **核实办理结果。** 沿 [GoalReviews.vue](../views/BusinessGoal/GoalReviews.vue) 和 [Results.vue](../views/BusinessGoal/Results.vue) 返回原事项。将“是否办理、是否按时、原期是否结清、后续表现”分开。办理后已超期仍显示违反，补证待确认保留原结论。若原记录有退回或返工，可并列查看。未取到事实时不计次、不归因。没有后续完整期显示待观察。
5. **返回。** 从原业务返回先按 [useGoalResults](../views/BusinessGoal/useGoalResults.ts) 重取授权和 `obligation.key`，跨期或换版回原期核对。报告补评、保留、更正、确认后刷新原选区与当前比较。旧轨迹作废，按新有效报告重新定位。查看、返回和重试均不得隐式提交或重发动作。

### 运行端开发任务

| 任务 | 实现落点与接口依赖 | 可验收结果 |
|---|---|---|
| U15-1 · T15-1 | [business-goals.ts](../api/business-goals.ts)、[model.ts](../views/BusinessGoal/model.ts)、[useBusinessGoals](../views/BusinessGoal/useBusinessGoals.ts) 透传 `capabilities` 给核对页。按 `periodComparison` 启用 `POST /periods/_query` 的 `compare=true`。只传一个 `goalIds`、`from/until`，选定考核单位时附 `assessed + verifyUnit=true` | 普通查询负载不变，比较不携带原分页、关注或汇总请求。读取 `items` 和 `comparison.asOf/pairs/limited`，无响应扩展时保持原核对 |
| U15-2 · T15-1/2 | [useGoalFulfilment](../views/BusinessGoal/useGoalFulfilment.ts) 将比较与原列表状态分开，沿用请求取消和过期响应防护。按 `beforeStart/afterStart` 关联同一响应原行。`messages.ts` 覆盖 `comparable/partial/incompatible/unknown` 及原因 | 展示服务端 `delta/gapDelta/missedRun`。不拼页、不平均百分比、不按当前标准重算。仅一期、范围不全或超预算时提供明确说明。`limited=true` 不展示比较结论 |
| U15-3 · T15-2/3 | 按 `deviationTrace` 启用 `POST /{id}/attention/_query?view=trace`，提交 `size`、`subject{type,id}` 和 `reviewId` 或 `resultVersion` 之一。按单位进入保留 `assessed`，仅历史跨期带相邻 `previousReviewId`。不带原页游标或状态筛选。沿用 [useGoalReviews](../views/BusinessGoal/useGoalReviews.ts) 的原报告、差异、偏差与复核动作 | 展示 `trace.state/reasons`，`unknown` 只列可见事实。`trace` 缺失不把普通事件页当轨迹。`previousReviewId` 不替换同期 `previousId/compareTo`。按原操作重新取凭据，不复用历史游标执行 |
| U15-4 · T15-4 | [index.vue](../views/BusinessGoal/index.vue) 复用现有 `denied/stale` 处理。切目标、单位、区间、报告或关闭时取消请求，并清空对应比较、轨迹、名称及操作凭据 | 旧服务无能力声明时隐藏新入口。换节点未返回扩展字段时清除旧结论，保留合法原页。冲突重新读取，撤权清除受影响的列表、汇总、报告和跳转链接 |

### E1 运行端验收矩阵

| 用例 | 操作与预期 |
|---|---|
| E1a · A/B | 95% 门槛下 90/100 → 95/100 → 19/20。只在首对显示 +5 个百分点，末对提示分母变化。插入缺评、变更门槛或筛选未结均不跨断点计算连续期数。单个目标多路径不重复。 |
| E1b · B/C | 电表缺格回到原窗。设备负责人补齐后再次缺失，只有完整证据才显示复发。整改已提交、待复核、迟办、补证和下一轮分别核实。原业务不可导航时仍可查原报告，不发送替代命令。 |
| E1c · C/D | A、B、C 三期打开比较，B 更正并切换单位。A→B 与 B→C 不显示旧结论。换单位不沿用原轨迹，不能核实两期归属时不显示单位内复发。迟到响应、跨节点旧游标、撤一路保留读、撤末路清空、历史报告部分无权均覆盖。 |
| E1d · D | 100 个引用、32/33 期、空页有下一页、混合版本及旧响应。首屏无比较和轨迹请求，点击比较才查一个目标，选中对象才查轨迹。超预算缩小范围，不自动拉完历史。窄屏、键盘和不依赖颜色的状态说明可用。 |

[businessGoals.test.mjs](../tests/businessGoals.test.mjs) 覆盖旧响应、有效报告关联、取消请求、失权清理及只读轨迹。平台将结果版本过期映射为 HTTP 400 和 `error.business_goal_conflict`。事件读取失败后清除旧轨迹及办理凭据，关闭时刷新原选区和比较。401、403、404 沿用原失权处理，立即清空受影响视图。重读不重发办理命令。

业务目标类型检查和宿主构建已通过。浏览器使用真实组件与模拟响应，双节点及更正另经服务端联验。真实业务跳转仍需在部署环境核对。先上线后端读能力，运行端按能力声明开放入口。

## 接口与验证

调用契约集中在 [business-goals.ts](../api/business-goals.ts)，回归用例见 [businessGoals.test.mjs](../tests/businessGoals.test.mjs)。

## 预约恢复、原期办理与收尾

本节对应[运行端 #198](https://github.com/jetlinks-v2/rule-engine-manager-ui/pull/198) 和[后端 #331](https://github.com/jetlinks-v2/rule-engine-manager/pull/331)。业务权限和可执行动作由服务端决定。当前负责人、后台执行人及办理人分别核权。

| 入口 | 操作与验收 |
|---|---|
| U1 · [管理预约](../views/BusinessGoal/GoalHandover.vue) | 从目标直达或按预约续查，首批为空且有 `next` 时继续。进展加载失败也可按权管理。仅展示本人接续时间与原因，区分已过期、明确受阻与暂不可核实。按 `allowedActions` 选择后重新预览，说明将放弃的条款、保留约定和冻结区间 |
| U1 · 确认预约处置 | 提交 `action/expectedRevision/basisVersion`、1–256 字非空原因，替换时原样传 `at`。首次接续证明不可复用。替换成功表示已预约，生效版切换后才算接任。不得让旧执行人在冻结期继续检查 |
| U2 · [原期办理](../views/BusinessGoal/useGoalReviews.ts) | 从关注、履约核对或收尾重新定位原期。按 `lifecycle.activeRevision` 比较生效版，按 `revision` 提交编辑版。撤销可留下版号空档。依原段 `writable/canCheck/canConfirm` 判断资格，不能从“待确认”推断可写。更正和保留须刷新影响凭据并填写 1–512 字原因 |
| U3 · [收尾核对](../views/BusinessGoal/GoalClosure.vue) | 展开才查 `summary`。分开展示阶段、核对时点、覆盖段、持续偏差和尾项。已知未结可与范围受限共存。尚未核全、无适用事项、已结清分别显示。末页不得累计全量，停用后按权只读 |
| U4 · 停用 | 另查 `disable` 影响。展示取消预约、停止自动检查和未结影响。仅在编辑版一致、明确无引用且有专用 `impactVersion` 时可确认。存在引用时不泄露无权详情。预览失败不能降级提交，关闭不写入 |

**切换与失败。** 变更目标、动作或关闭时取消旧请求，清空选择、预览和凭据。撤权清除旧数据，版本冲突先重查，迟到响应不能覆盖新选择。成功后刷新候选、列表、详情和对应报告。

**兼容。** `reservationRecovery/historicalHandling/closurePreview` 仅表示本次后端响应支持该能力。旧节点没有声明时保留旧入口，原期资格不明只读。先完成数据库、全部写入及调度节点升级，再开放新操作。

[原 U1–U4 明细](https://github.com/jetlinks-v2/rule-engine-manager-ui/blob/2579ded1d7a0f7bb9c854024a79026b0ec8ee2a0/docs/business-goals.md#L58)保留复现步骤。52 项测试、目标范围类型检查和宿主构建通过。浏览器使用实际预约和收尾组件配合模拟接口，验证续查、替换、受限未结和引用阻断。未单独运行 lint，真实部署的完整历史办理链路待复验。
