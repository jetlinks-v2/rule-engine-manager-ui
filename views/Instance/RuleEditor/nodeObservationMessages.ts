const messages = {
  zh: {
    title: '监控', nodeMetrics: '节点指标', loading: '正在获取运行数据', unavailable: '运行数据不可用', inactive: '观测已暂停',
    pinStatus: '在画布上固定显示', runtimeError: '执行异常', normal: '正常', abnormal: '异常', details: '指标详情',
    running: '运行中', paused: '已暂停', stopped: '未运行', partial: '数据不完整', partialRunning: '部分运行', unknown: '状态未知',
    replicas: '运行副本',
    sampledAt: '采样时间', worker: '运行宿主', task: '任务实例', viewLogs: '查看相关日志',
    pauseRefresh: '暂停刷新', resumeRefresh: '恢复刷新', refresh: '重新获取', showStatus: '显示节点状态',
    onlyDeployed: '运行数据来自已部署流程，尚未部署的更改不会立即生效。',
    empty: '当前节点暂无运行实例', selectNode: '选择画布节点，查看实时运行信息。',
    emptyCanvas: '当前画布暂无运行节点',
    observedOnly: '部分宿主缺测，以下数值仅覆盖已观测任务。',
  },
  en: {
    title: 'Monitoring', nodeMetrics: 'Node metrics', loading: 'Loading runtime data', unavailable: 'Runtime data unavailable', inactive: 'Observation paused',
    pinStatus: 'Keep visible on canvas', runtimeError: 'Execution error', normal: 'Normal', abnormal: 'Error', details: 'Metric details',
    running: 'Running', paused: 'Paused', stopped: 'Not running', partial: 'Incomplete data', partialRunning: 'Partially running', unknown: 'Unknown state',
    replicas: 'Task replicas',
    sampledAt: 'Sampled at', worker: 'Runtime host', task: 'Task instance', viewLogs: 'View related logs',
    pauseRefresh: 'Pause refresh', resumeRefresh: 'Resume refresh', refresh: 'Retry', showStatus: 'Show node status',
    onlyDeployed: 'Runtime data belongs to the deployed flow. Undeployed changes are not running yet.',
    empty: 'No runtime instance for this node', selectNode: 'Select canvas nodes to inspect their runtime.',
    emptyCanvas: 'No running nodes in this workspace',
    observedOnly: 'Some hosts are unavailable. Values cover observed tasks only.',
  },
  ja: {
    title: '監視', nodeMetrics: 'ノード指標', loading: '実行データを取得中', unavailable: '実行データを取得できません', inactive: '観測を停止中',
    pinStatus: 'キャンバスに固定表示', runtimeError: '実行エラー', normal: '正常', abnormal: 'エラー', details: '指標の詳細',
    running: '実行中', paused: '一時停止', stopped: '未実行', partial: '一部のデータが不明', partialRunning: '一部実行中', unknown: '状態不明',
    replicas: 'タスク複製',
    sampledAt: '取得時刻', worker: '実行ホスト', task: 'タスク', viewLogs: '関連ログを表示',
    pauseRefresh: '更新を一時停止', resumeRefresh: '更新を再開', refresh: '再取得', showStatus: 'ノード状態を表示',
    onlyDeployed: 'デプロイ済みフローの実行データです。未デプロイの変更は反映されません。',
    empty: 'このノードの実行インスタンスはありません', selectNode: 'ノードを選択すると実行状況を表示します。',
    emptyCanvas: 'このワークスペースに実行中のノードはありません',
    observedOnly: '一部のホストが不明です。観測できたタスクのみを表示します。',
  },
}

export function nodeObservationLabels(locale: string) {
  const language = locale.split(/[-_]/)[0] as keyof typeof messages
  return messages[language] || messages.en
}
