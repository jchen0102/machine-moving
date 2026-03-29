你现在是一位资深的 AI 前端架构师。我们需要开发「九数算力调度底座」的 MVP，采用类似 Manus / Claude 的 Agentic UI 范式。
技术栈：React + TypeScript + Tailwind CSS + shadcn/ui。

【当前任务：构建核心数据结构与状态管理】
请在 `src/types` 或相应的类型声明文件中，定义以下核心接口，并在全局状态（推荐使用 React Context 或 Zustand）中实现它们：

1. `Session` (会话)：包含 id, title, role ('user' | 'admin'), status (枚举: PENDING_REVIEW, EVALUATING, WAITING_USER_ACTION, READY_FOR_EXECUTION, COMPLETED)。
2. `Message` (消息)：包含 id, sessionId, role ('user' | 'agent'), type ('text' | 'request_card' | 'action_card' | 'cot_card' | 'timeline')。
3. `Artifact` (动态画布数据)：包含 id, sessionId, type ('topology_graph' | 'cost_model_table' | 'json_diff'), data (any)。

要求：
- 请先编写类型定义文件，然后创建一个 `useStore` 或 Context 来管理 `sessions`, `activeSessionId`, `messages`, `activeArtifact`。
- 请写几个 Mock 数据，包含 1 个处于 WAITING_USER_ACTION 状态的用户会话，和 1 个处于 PENDING_REVIEW 状态的管理员会话。
- 写完后请解释你的状态树设计，等待我的下一步指令。