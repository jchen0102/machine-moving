# Flow Agent · 九数算力调度 Agentic UI

类 Manus 风格的对话驱动在离线算力流转 Agent 调度系统。

## 架构

```
jiushu-flow-portal/
├── backend/          # FastAPI 后端（LLM 代理、工单 CRUD、CSV 集群分析）
│   ├── main.py       # 唯一入口，含全部 API
│   ├── .env          # 本地环境变量（不入库）
│   └── requirements.txt
└── src/              # React 前端（Manus 风格 Agentic UI）
    ├── App.tsx       # 冷启动居中页 ↔ 左右分栏工作台
    ├── components/   # Sidebar、ChatArea、Canvas、AdminCanvas、UserCanvas
    ├── services/     # apiService（真实 API）/ mockService（Mock 模式）
    ├── store/        # Zustand 状态管理
    ├── lib/          # CSV 解析、GPU 匹配、选机打分、工单 API
    ├── hooks/        # useCalculateScores（Cost Model）
    └── types/        # 类型定义
```

## 启动

### 后端

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # 填入 OPENAI_API_BASE / OPENAI_API_KEY
python3 -m uvicorn main:app --reload --port 8789
```

### 前端

```bash
npm install
npm run dev
```

前端默认 `http://localhost:5178`，通过 Vite 代理 `/api` → `http://127.0.0.1:8789`。

## 核心功能

- **冷启动居中页**：Gemini 风格欢迎页 + 快捷指令胶囊
- **左右分栏工作台**：左 40% 对话控制流 + 右 60% Artifact 交付画布
- **双角色**：业务方（智能助理）/ 管理员（调度指挥中心）
- **对话驱动**：自然语言 → 意图解析 → 推荐方案 → 画布展示
- **Mock / 真实双模式**：`src/services/mockService.ts` 中 `USE_MOCK` 切换

## 后端 API

| 端点 | 说明 |
|:---|:---|
| `POST /api/llm/chat` | 对话（支持 requester / admin 双角色） |
| `POST /api/llm/parse-intent` | 意图解析（方向、台数、部门、卡型） |
| `POST /api/llm/generate-cot` | 生成选机推理链 |
| `POST /api/llm/analyze-csv-cluster` | CSV 集群智能分析 |
| `GET/POST /api/requests` | 工单 CRUD |
| `PATCH /api/requests/:id/status` | 工单状态更新 |

## 环境变量

| 变量 | 说明 |
|:---|:---|
| `OPENAI_API_BASE` | 只填到 `/v1`，不带 `/chat/completions` |
| `OPENAI_API_KEY` | LLM API 密钥 |
| `OPENAI_MODEL` | 模型名称 |
