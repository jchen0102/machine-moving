状态管理很好。现在进行【第二阶段：Manus 风格的全局 UI 骨架搭建】。

请重构主页面（如 App.tsx 或 MainLayout.tsx），实现以下布局：
1. **全局容器**：满屏显示，深色主题 (bg-zinc-950)，极客风格。
2. **左侧边栏 (Sidebar - 20%宽度)**：展示 `sessions` 列表。
   - 顶部有一个切换角色的 Toggle (业务方 User / 管理员 Admin)。
   - 列表项需展示标题，以及基于 Session status 的 SLA 状态标签（如 🔴 紧急、⏳ 等待用户等）。
3. **中间对话区 (Chat Stream - 40%宽度)**：
   - 渲染当前 `activeSessionId` 对应的 `messages`。
   - 底部是一个极简的输入框，输入框上方提供 3 个胶囊按钮 (Proactive Chips)，如“✨ 申请 4 台 H800”。
4. **右侧动态画布区 (Artifacts Canvas - 40%宽度)**：
   - 默认隐藏或展示大盘骨架屏。
   - 当 `activeArtifact` 有值时，优雅地滑出展示（加入 transition 动画）。

请创建这些布局组件，并确保点击左侧会话时，中间的聊天流和右侧的画布能正确切换，绝不能出现“串线”。