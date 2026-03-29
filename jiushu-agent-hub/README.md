# 九数算法中台 · 在离线算力流转 Agent 调度（全栈 MVP）

> **文档最高标准**：本工作区要求「代码/配置改动与 Markdown 同步」。总则见上级目录 [《项目维护与文档标准.md》](../项目维护与文档标准.md)；架构与 Agent Hub 工程摘要见 [《基于Agent的集群节点在离线自动化流转系统设计文档.md》](../基于Agent的集群节点在离线自动化流转系统设计文档.md)。

**Thick Frontend + Thin Backend**：前端完成 CSV 解析与确定性 Cost Model；后端 FastAPI 作 OpenAI 协议兼容的 LLM 代理，并支持将**双表 CSV 原文**送入模型做「Agent 直读」解读（`/api/llm/analyze-csv-cluster`，与前端打分并行、可对照）。前端视觉对齐司内中台浅色风格（主色约 `#1677ff`）。

## 目录树

```text
jiushu-agent-hub/
├── README.md
├── backend/
│   ├── main.py              # FastAPI + AsyncOpenAI + CORS（含 analyze-csv-cluster）
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    ├── package.json
    ├── vite.config.ts       # /api 代理到 8789
    ├── .env.example
    └── src/
        ├── App.tsx           # 双角色壳：智能助理 / 调度指挥中心
        ├── main.tsx
        ├── index.css
        ├── types.ts
        ├── samples.ts
        ├── lib/
        │   ├── utils.ts     # cn() shadcn 风格
        │   ├── dataContract.ts  # 节点/Pod 字段语义（node、label、Model、宿主机IP、容器IP）
        │   ├── csv.ts             # pickInventoryHostIp / pickInventoryGpuModel / pickPodHostIp / 机房·zone
        │   ├── gpuTypes.ts        # GPU_TYPE_OPTIONS、卡型归一化匹配、意图 gpu 归一
        │   ├── hostRole.ts        # 节点 label 推断 serving/train 池 + 与方向筛选候选
        │   ├── intentFlow.ts
        │   ├── csvCacheKeys.ts
        │   ├── csvForAgent.ts   # 双表 CSV 原文（IndexedDB 优先，否则 unparse）
        │   ├── api.ts       # parse-intent / generate-cot / analyze-csv-cluster / portal chat（AbortSignal）
        │   ├── requestsApi.ts # 工单 API、REQUEST_STATUS_LABEL / REQUEST_MAIN_FLOW
        │   └── storage.ts    # localStorage 读写封装
        ├── hooks/
        │   └── useCalculateScores.ts
        ├── pages/
        │   ├── RequesterChatPortal.tsx  # 业务对话 + 意图卡片 → createRequest
        │   ├── AdminChatConsole.tsx     # 管理员：一会话一工单、CSV 门禁、推荐、状态主路径
        │   ├── RequesterPortal.tsx
        │   └── AdminConsole.tsx
        └── components/
            ├── ui/          # Button, Card（shadcn 风格）
            ├── ChatPanel.tsx
            ├── FlowConfigPanel.tsx
            ├── DataUploader.tsx
            ├── AgentFlowSummary.tsx
            ├── AgentExecPanel.tsx
            └── ScoreBoard.tsx
```

## 后端

- 需 **Python 3.9+**。**推荐 Python 3.10+**（对 `|` 联合类型注解最省心）。若必须用 3.9，本项目已在 `main.py` 中启用 `eval-type-backport`，并在 `requirements.txt` 中声明依赖；安装后若仍见旧报错，可删除 `backend/__pycache__` 再启动。
- 项目根目录在本地为：`…/machine调整/jiushu-agent-hub/`（**不在** `agent-flow-demo` 内）。请用绝对路径进入 `backend`，并用 `python3 -m uvicorn` 避免找不到命令。
- 终端里**不要**把以 `#` 开头的注释单独粘贴成一行执行，否则会出现 `zsh: command not found: #`。

```bash
cd "/Users/jiaochen.jason/Desktop/aicoding/machine调整/jiushu-agent-hub/backend"

python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate

python3 -m pip install -r requirements.txt
cp .env.example .env        # 填入 OPENAI_API_BASE / OPENAI_API_KEY

python3 -m uvicorn main:app --reload --port 8789
```

`load_dotenv` 已固定读取 **`backend/.env`**（与你在哪个目录执行 `uvicorn` 无关）。改完 `.env` 后保存，reload 会自动生效。

### LLM 与环境变量（实现要点摘要）

| 变量 | 说明 |
|------|------|
| `OPENAI_API_BASE` | 只填到 `/v1`，不要带 `/chat/completions` |
| `OPENAI_USE_JSON_OBJECT` | 内网网关若对 `response_format=json_object` 返回 502，可设为 `false`，仍要求模型只输出 JSON；后端会做 Markdown 包裹 JSON 的兜底解析 |
| `OPENAI_HTTP_TRUST_ENV` | 默认 `false`：`httpx` 不读系统 `HTTP_PROXY`，避免内网 `*.local` 被代理转发出 502；访问公网且必须走公司代理时可设为 `true` |
| `ANALYZE_CSV_MAX_CHARS` | 双表 CSV 合计送入模型的字符上限（默认 `120000`）；与请求体 `max_chars` 取较小值，超大表会按比例截断 |

- `POST /api/llm/parse-intent`：返回 `direction`、`count`、`dept`，以及可选的 `gpu_type`、`emergency`（与 NL 对齐，供前端写入流转配置）；可选带 `response_format`（由 `OPENAI_USE_JSON_OBJECT` 控制）。
- `POST /api/llm/generate-cot`：返回 `{ "cot_text": "..." }`。
- `POST /api/llm/analyze-csv-cluster`：请求体 `{ "hosts_csv", "pods_csv", "intent_context"?, "prompt_constraints"?, "max_chars"? }`，返回 `{ "analysis", "hosts_truncated", "pods_truncated", "max_chars_budget" }`。`analysis` 为模型输出的 JSON（摘要、候选、风险等）。`prompt_constraints` 为可选的**用户/运营追加提示词**，与后端 `SYSTEM_ANALYZE_CSV` 及环境变量 **`ANALYZE_CSV_PROMPT_APPEND`**（组织默认约束）一起约束模型推理；**与系统语义冲突时以系统提示为准**（模型应在 risks 中说明）。
- `REQUESTS_DB_PATH`：本地工单 SQLite 路径；默认 `backend/requests.db`（用于**申请/审批/事件**持久化，避免刷新/重启丢历史记录）。
- 上游错误通过 FastAPI `detail` 返回；常见 502 多与网关参数、代理或模型兼容性有关。

## 前端

```bash
cd "/Users/jiaochen.jason/Desktop/aicoding/machine调整/jiushu-agent-hub/frontend"
npm install
npm run dev
```

默认 `http://localhost:5175`，通过 Vite 代理将 `/api` 转发到 `http://127.0.0.1:8789`。

生产构建可设置 `VITE_API_BASE` 为完整网关地址。

### 本地如何验证「推荐 IP = 宿主机、不是容器 IP」

1. 打开**管理员控制台** → 调度工作台 → 在「环境快照接入」卡片点 **清除缓存**，再点 **加载内置样例 CSV**（样例 Pod 表含 **容器IP** 列，与 **宿主机IP** 不同网段）。  
2. 用 Copilot 描述需求并 **确认策略**，在「推荐候选」卡片中：  
   - 列表中 IP 均为 **节点清单** 中的宿主机地址（样例多为 `11.87.x`）；  
   - **不会出现** Pod 表「容器IP」列（样例为 `172.20.x`）——若仍无「容器IP」列，说明浏览器仍在用旧 IndexedDB，请再执行步骤 1。  
3. 卡片内 **「如何看出效果？」** 蓝框为固定说明，可与 Pod 表 CSV 对照。

### CSV 表头约定（后续上传不变）

为避免出现「无匹配候选」（通常是因为宿主机 IP / 卡型 / 总卡数列名对不上），本项目已按你提供的双表表头做了适配，建议后续**保持一致**。

- **宿主机节点 CSV（必需列）**：
  - **`node` / `宿主机IP` / `物理机IP` / `主机IP` 等**：均为**宿主机物理 IP**（与 Pod 表「宿主机IP」**同值**；`pick` 顺序上 `宿主机IP` 略优先于 `node`，二者填其一即可）。语义见 `frontend/src/lib/dataContract.ts`。
  - `GPU总量` / `总卡数`（总卡数）
  - **`Model`（优先）** / `GPU型号` / `卡类型`：与每条 node 行对应的 **GPU 型号**；策略里选了卡型时，清单**必须**能解析到型号且**包含**该简写（如 H800），否则该节点**不会**进入推荐（见 `HOST_INVENTORY_GPU_MODEL_KEYS`）。
  - **离在线池（label）**：**优先**在 `label` 列（及 `role`/`pool` 等别名列）中用 **`serving`** 表示在线池、**`train`/`training`** 表示离线训练池；该列为空时再扫描整行其它单元格。与算力流转方向共同筛选候选（在线→离线优先 serving 池；离线→在线优先 train 池；详见 `frontend/src/lib/hostRole.ts`）
  - `label_jdos_jd_com_rack` / `RACK`（机架，可选但推荐）

- **Pod CSV（必需列）**：
  - **与节点清单 join 的列**（表示 Pod 跑在哪台物理机上，与宿主机表的 `node`/`宿主机IP` **数值一致**）：**仅**使用表头显式为宿主机含义的列——`宿主机IP`、`物理机IP`、`节点IP`、`主机IP`、`机器IP`、`HostIP` 等（见 `frontend/src/lib/csv.ts` 中 `POD_HOST_BIND_KEYS`）。**Pod 表中的 `node` 列不参与 join**（避免与容器/K8s 语义混淆）；若导出里只有 `node` 且其值实为宿主机 IP，请**重命名列为 `宿主机IP`** 或增加一列 `宿主机IP`。
  - **机房 / Zone（可选，筛选用）**：`机房`、`IDC`、`数据中心`；`zone`、`可用区`、`availability_zone` 等（见 `POD_IDC_KEYS` / `POD_ZONE_KEYS`）。管理员「算力流转策略」中可选机房与 Zone；打分要求该宿主机上至少有一条 **Running** Pod 同时命中所选值（未选的维度不限制）。选项由**当前上传的 Pod 快照**去重生成。
  - **容器 IP**（`容器IP`/`PodIP`/`容器ip` 等）：用户服务实例地址，**仅**用于识别服务/通知业务缩容；**绝不**参与与节点清单的关联，**也绝不会**出现在推荐候选 IP 中（候选**只**来自节点清单行）。
  - `GPU` 或 `VGPU`
  - `状态`（`Running`/`running` 均可）
  - `部门` 或 `一级部门`
  - `应用名称`（用于广告特征识别，可选但推荐）

### 交互说明（双角色：智能助理 / 调度指挥中心）

1. 侧栏切换：**智能助理**（`RequesterChatPortal`）与 **调度指挥中心**（`AdminChatConsole`）。
2. **智能助理**：对话 + 意图解析；确认需求卡片后**创建工单**（`POST /api/requests`，初始状态 **SUBMITTED**），可在侧栏查看工单列表与详情。
3. **调度指挥中心**：左侧为工单队列（与业务侧创建的工单同源）；**每个工单独立会话与画布**。须**先上传宿主机与 Pod 两份 CSV**（解析成功且至少各 1 行）后，才能使用「开始推荐」；流水线为本地 Cost Model + `analyze-csv-cluster` + `generate-cot`，对话走 `POST /api/llm/chat`。
4. **工单状态**（`requests.status`）与总则文档 **§3 腾挪任务状态机**分层：前者为申请/受理/批准等门闩，后者为集群执行语义。见设计文档 **§12.1** 主路径图；管理员顶栏展示主路径与快捷按钮（受理→TRIAGED、需补充→NEED_INFO、批准→APPROVED、取消→CANCELLED）及英文键说明。
5. 会话与画布持久化见 `lib/chatStorage.ts`；**CSV 原文在 IndexedDB**；工单与事件在 **`backend/requests.db`**。
6. **推荐候选 IP** 均为宿主机物理地址（见上文「本地如何验证」）；容器 IP 不参与 join。

## 说明

- **Cost Model** 仅在前端计算；**意图解析 / CoT 文案** 走后端 LLM。
- **意图与数据/推荐对齐**：解析结果会更新 `flow` 中的台数、`gpuType`（见 `GPU_TYPE_OPTIONS`）、`emergency`；机房/Zone 由管理员在策略面板按 Pod 快照选择，不由 NL 解析。**推荐列表 TopK = 台数**（上限 50）。打分使用 **需求部门、GPU 筛选（Model 与策略 SKU 归一化包含匹配）、Pod 机房/Zone、紧急模式、易协调迁移关键字**；**流转方向 + 节点清单 label 池（serving/train）** 先筛候选，**同池内**再按 Cost Model 得分排序；`flow.direction` 与 CoT 文案联动。未从 NL 写出的项默认保留表单初值。
- **执行模拟**为纯前端 Mock（`AgentExecPanel`），不调用真实 K8s。
- 架构级设计见仓库上级目录《基于Agent的集群节点在离线自动化流转系统设计文档.md》；**该文档不包含本仓库的工程配置与前后端联调细节**，请以本 README 与 `backend/.env.example` 为准。
