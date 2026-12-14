export const runtimeMessages={
  zh:{
    failureDetails:'最近执行失败',failureBatchHint:'展示当前运行实例内存中保留的最近失败线索；重启、停用或换代后重置。',
    failureReadFailed:'暂时无法读取失败记录',failureUnknown:'此范围的观测不完整，暂时无法确认失败情况',
    failureEvidenceHint:'这里只保留了最近失败的分类与身份，不包含当时的输入、异常原文或完整执行过程。可按对象、步骤与时间进一步检查服务日志。',
    failureBatchTime:'失败时间',failureLastAt:'最近失败',failureStep:'失败步骤',failureVersion:'数据版本',failureReference:'执行引用',failureBatch:'运行实例',failureLocateCurrent:'查看当前指标',failureMore:'更多失败线索',
    stage_expression:'表达式计算',stage_applicability:'适用条件',stage_aggregation:'聚合计算',stage_calculator:'算法计算',stage_execution:'执行过程',stage_unknown:'阶段未采集',
    kind_arithmetic:'算术错误',kind_typeMismatch:'类型不匹配',kind_invalidArgument:'参数无效',kind_timeout:'执行超时',kind_execution:'执行错误',kind_unknown:'原因未采集',

    noFailures:'当前运行实例没有失败记录',noFailureReferences:'当前运行实例未保留失败线索；历史汇总中的失败可能发生在重启或换代前。',noMeasuredLatency:'此范围没有可用的耗时测量',
    attention:'当前需关注',
    evaluation:'整轮评估',computation:'纯计算',phaseHint:'整轮评估包含输入读取和状态访问；纯计算仅统计已测量的同步计算段。',

    waiting:'输入不可用',expired:'结果过期',failed:'执行失败',all:'全部',issueFirstSeen:'首次发现 {time}',
    '1h':'最近 1 小时','24h':'最近 24 小时','7d':'最近 7 天','31d':'最近 31 天',


    issues:'当前异常',hotspots:'当前运行热点',
    hotspotsHint:'读取内存中的累计失败、平均耗时与近期平滑执行频率，不随历史时段切换；重启、停用或换代后重置。',
    failuresRank:'按累计失败',latencyRank:'按平均耗时',executionsRank:'按执行频率',
    records:'历史记录量',recordHint:'按结果时间统计当前仍留存的主结果历史行；不包含运行观测和过程证据。',
    objectType:'对象类型',template:'模板',output:'输出',valueType:'值类型',
    retained:'全部历史',cancel:'取消查询',retainedHint:'仅统计当前保留的数据，不自动刷新。',
    recordsTotal:'共 {count} 条',partial:'部分运行状态暂不可用，仅展示已获取的信息。',truncated:'分组已达查询上限，无法显示完整总数，请缩小范围。',
    currentHint:'展示执行失败、持续输入不可用或结果过期；正常等待数据、积累样本和主动空值不算异常。',
    noSamples:'当前暂无执行频率观测',noIssues:'当前未发现需要关注的异常',noRecords:'此范围没有历史记录',
    noFilteredIssues:'当前筛选下未发现异常',currentUnknown:'暂时无法确认异常情况',currentUnknownHint:'部分运行状态暂不可用，请稍后刷新。',refreshCurrent:'刷新状态',currentPartial:'仅展示已上报的异常，部分状态暂不可用。',
    affected:'{count} 个目标',searchHint:'搜索用于定位对象、配置和模板；运行状态来自内存，历史记录量使用所选时间范围。',
    unknown:'未识别指标',retry:'重试',targets:'目标',configuration:'配置',unavailable:'暂时无法读取统计，请稍后重试',
  },
  en:{
    failureDetails:'Recent execution failures',failureBatchHint:'Recent diagnostic references retained in memory by current runtime instances. Restarting, disabling or replacing an instance resets them.',
    failureReadFailed:'Failed records are temporarily unavailable',failureUnknown:'Some runtime observations are unavailable; recent failures cannot yet be determined',
    failureEvidenceHint:'Only the latest failure category and identity were retained, without inputs, raw exception text or the full execution process. Check service logs by object, step and time.',
    failureBatchTime:'Failure time',failureLastAt:'Latest failure',failureStep:'Failed step',failureVersion:'Data version',failureReference:'Execution reference',failureBatch:'Runtime instance',failureLocateCurrent:'View current metric',failureMore:'More failure references',
    stage_expression:'Expression',stage_applicability:'Applicability',stage_aggregation:'Aggregation',stage_calculator:'Calculator',stage_execution:'Execution',stage_unknown:'Stage not collected',
    kind_arithmetic:'Arithmetic error',kind_typeMismatch:'Type mismatch',kind_invalidArgument:'Invalid argument',kind_timeout:'Execution timeout',kind_execution:'Execution error',kind_unknown:'Reason not collected',

    noFailures:'No failures in current runtime instances',noFailureReferences:'Current runtime instances retain no failure references. Historical failures may predate a restart or replacement.',noMeasuredLatency:'No latency measurements in this scope',
    attention:'Needs attention now',
    evaluation:'Full evaluation',computation:'Computation',phaseHint:'Evaluation includes input and state reads. Computation covers measured synchronous segments only.',

    waiting:'Input unavailable',expired:'Expired results',failed:'Execution failed',all:'All',issueFirstSeen:'First observed {time}',
    '1h':'Last hour','24h':'Last 24 hours','7d':'Last 7 days','31d':'Last 31 days',


    issues:'Current issues',hotspots:'Current runtime hotspots',
    hotspotsHint:'In-memory failure totals, mean latency and recent smoothed execution rate. Independent of the history window; reset on restart, disable or replacement.',
    failuresRank:'By failure total',latencyRank:'By mean latency',executionsRank:'By execution rate',
    records:'Historical records',recordHint:'Existing main result rows by result time. Runtime observations and process evidence are excluded.',
    objectType:'Object type',template:'Template',output:'Output',valueType:'Value type',
    retained:'All history',cancel:'Cancel query',retainedHint:'Only currently retained records are counted. This query does not refresh automatically.',
    recordsTotal:'{count} records',partial:'Some runtime states are unavailable. Only observed information is shown.',truncated:'The group limit was reached. The full total is unavailable; narrow the scope.',
    currentHint:'Failed executions, persistent input problems and expired results. Waiting for data, accumulating samples and intentional empty values are excluded.',
    noSamples:'No current execution frequency observations',noIssues:'No issues currently need attention',noRecords:'No historical records in this window',
    noFilteredIssues:'No issues match this filter',currentUnknown:'Current issues cannot yet be determined',currentUnknownHint:'Some runtime states are unavailable. Please refresh shortly.',refreshCurrent:'Refresh status',currentPartial:'Showing reported issues. Some runtime states remain unavailable.',
    affected:'{count} targets',searchHint:'Search locates objects, configurations and templates. Runtime state comes from memory; record counts use the selected history window.',
    unknown:'Unidentified metric',retry:'Retry',targets:'Targets',configuration:'Configuration',unavailable:'Statistics are temporarily unavailable. Please try again.',
  },
  ja:{
    failureDetails:'最近の実行失敗',failureBatchHint:'現在の実行インスタンスがメモリに保持している直近の診断情報です。再起動・無効化・更新時にリセットされます。',
    failureReadFailed:'失敗記録を一時的に取得できません',failureUnknown:'一部の実行観測を取得できないため、直近の失敗状況を確認できません',
    failureEvidenceHint:'直近の失敗の分類と識別情報のみを保持しています。当時の入力・例外原文・実行過程の全体は含みません。対象・処理・時刻でサービスログを確認できます。',
    failureBatchTime:'失敗時刻',failureLastAt:'直近の失敗',failureStep:'失敗した処理',failureVersion:'データバージョン',failureReference:'実行参照',failureBatch:'実行インスタンス',failureLocateCurrent:'現在の指標を見る',failureMore:'診断情報を追加表示',
    stage_expression:'式の計算',stage_applicability:'適用条件',stage_aggregation:'集計処理',stage_calculator:'アルゴリズム計算',stage_execution:'実行処理',stage_unknown:'処理段階は未収集',
    kind_arithmetic:'算術エラー',kind_typeMismatch:'型の不一致',kind_invalidArgument:'無効な引数',kind_timeout:'実行タイムアウト',kind_execution:'実行エラー',kind_unknown:'原因は未収集',

    noFailures:'現在の実行インスタンスに失敗記録はありません',noFailureReferences:'現在の実行インスタンスに失敗の診断情報は保持されていません。履歴の失敗は再起動や更新より前に発生した可能性があります。',noMeasuredLatency:'この範囲に処理時間の測定値はありません',
    attention:'現在の要確認設定',
    evaluation:'評価全体',computation:'計算のみ',phaseHint:'評価全体には入力・状態の読み取りを含みます。計算時間は測定済みの同期処理のみが対象です。',

    waiting:'入力を利用不可',expired:'結果の期限切れ',failed:'実行失敗',all:'すべて',issueFirstSeen:'最初の検出 {time}',
    '1h':'過去 1 時間','24h':'過去 24 時間','7d':'過去 7 日','31d':'過去 31 日',


    issues:'現在の異常',hotspots:'現在の実行ランキング',
    hotspotsHint:'メモリ内の累積失敗数・平均処理時間・直近の平滑化した実行頻度です。履歴期間とは独立し、再起動・無効化・更新時にリセットされます。',
    failuresRank:'累積失敗数順',latencyRank:'平均処理時間順',executionsRank:'実行頻度順',
    records:'履歴レコード数',recordHint:'結果時刻で集計した、現在保存されている主結果の行数です。実行観測と処理証跡は含みません。',
    objectType:'オブジェクト種別',template:'テンプレート',output:'出力',valueType:'値の型',
    retained:'全履歴',cancel:'取得をキャンセル',retainedHint:'現在保持されているデータのみを集計します。自動更新されません。',
    recordsTotal:'合計 {count} 件',partial:'一部の実行状態を取得できません。取得できた情報のみを表示しています。',truncated:'グループ数が上限に達しました。総数を表示できません。範囲を絞ってください。',
    currentHint:'実行失敗・継続する入力の問題・結果の期限切れを表示します。通常の入力待ち、サンプル収集中、意図的な空値は異常に含みません。',
    noSamples:'現在の実行頻度の観測はありません',noIssues:'現在、対応が必要な異常は見つかっていません',noRecords:'この期間に履歴レコードはありません',
    noFilteredIssues:'この条件に一致する異常はありません',currentUnknown:'現在の異常状況をまだ確認できません',currentUnknownHint:'一部の実行状態を取得できません。しばらくしてから更新してください。',refreshCurrent:'状態を更新',currentPartial:'報告済みの異常のみを表示しています。一部の実行状態は取得できません。',
    affected:'対象 {count} 件',searchHint:'検索で対象・設定・テンプレートを探せます。実行状態はメモリ観測、履歴件数は選択した期間に基づきます。',
    unknown:'不明な指標',retry:'再試行',targets:'対象',configuration:'設定',unavailable:'統計を一時的に取得できません。再試行してください。',
  },
}
