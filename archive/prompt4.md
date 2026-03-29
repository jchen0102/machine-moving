最后进行【第四阶段：动态执行轨 (Live Timeline) 与终端模拟】。

当管理员在状态为 `READY_FOR_EXECUTION` 的会话中，点击“确认流转”后，我们需要在聊天流中新增一条 `type: 'timeline'` 的消息。

请创建一个 `ExecutionTimeline` 组件：
1. 这是一个垂直的步骤条，模拟 Agent 正在执行复杂任务。
2. 包含以下步骤，利用 `useEffect` 和 `setTimeout` 模拟步骤的推进：
   - 步骤 1: `[✓] 锁定目标靶机 11.87.16.194`
   - 步骤 2: `[✓] 执行 Double-Commit 数据校验 (耗时 0.2s)`
   - 步骤 3: `[⏳] 正在调用 K8s API 执行 Cordon 与 Label 变更...` (此处有个 loading spinner)
   - 步骤 4: `[✓] 流转成功，已归档。`
3. 步骤全部走完后，更新 Session 状态为 `COMPLETED`。

请确保整个动画过程流畅，展现出极强的“AI 自主执行”的极客观感。