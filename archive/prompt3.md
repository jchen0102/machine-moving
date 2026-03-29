布局很棒。现在进行【第三阶段：消息渲染与交互卡点】。

请实现一个强大的 `MessageBubble` 组件，根据 message 的 `type` 渲染不同的 UI：
1. **type: 'text'**：普通的 Markdown 气泡。
2. **type: 'request_card' (业务方视角)**：显示需求摘要表单，底部有绿色的 [ ✅ 确认提交 ] 按钮。
3. **type: 'action_card' (待办卡片)**：醒目的红色边框，文案“🚨 需释放宿主机任务”，附带 [确认我已释放资源] 按钮。点击后调用 store 改变该会话状态。
4. **type: 'cot_card' (Agent 思维链卡片，管理员视角)**：
   - 使用 Accordion (折叠面板) 渲染 🔍洞察、🧠决策、⚡行动。
   - 底部有 [ 📥 锁定方案并通知业务方 ] 按钮。
   - **交互卡点铁律**：如果当前 session 的 status 是 `WAITING_USER_ACTION`，该卡片底部的所有执行按钮必须渲染为禁用状态 (disabled)，并提示“等待业务方释放资源中”。

请完善这些 UI 组件，确保它们具备精美的 Tailwind 样式（毛玻璃、悬浮阴影等）。