# 基于 Agent 的集群节点在离线自动化流转系统设计文档

| 文档属性 | 说明 |
| :--- | :--- |
| **产品归属** | 九数算法中心 · 算力治理底座 · **机器在离线流转系统**（核心子模块） |
| **文档类型** | 系统设计 / PRD / 架构评审输入 |
| **版本** | v1.2（§2.5 / §10：双角色前端与数据字典字段对齐）；v1.18 起 §12.1 工单状态与 §3 腾挪任务状态分层说明 |
| **读者** | 产品经理、平台架构师、K8s / 调度工程、Agent 工程 |

---

## 1. 产品背景与价值主张

### 1.1 业务背景

在 GPU 集群治理中，**在线推理与离线训练**对节点标签、资源隔离与 SLA 的要求不同。业务侧常提出「将若干台机器从在线池腾挪至离线池（或反向）」的配额调整诉求。当前流程以**人工协调**为主：跨表核对、主观选机、IM 逐人沟通、人肉等待任务清空后再改 Label——沟通成本高、周期长，且**缺乏可审计的状态机与统一编排**，难以规模化支撑多租户算力运营。

### 1.2 痛点归纳

| 环节 | 现状 | 风险 |
| :--- | :--- | :--- |
| 需求接入 | 口头/文档，与集群事实数据割裂 | 意图与执行不一致，易返工 |
| 选机 | 人工比对「宿主机占用表」与「容器占用表」 | 主观、难复现，跨部门沟通成本不可控 |
| 阻断 | 手动禁用/Cordon，易遗漏或误操作 | 集群行为与预期不一致 |
| 协同 | IM 逐个找 OWNER 催办 | 链路长、无 SLA、无闭环 |
| 收尾 | 人肉确认 Pod 清空后改 Label | 无统一状态机，异常难诊断 |

### 1.3 价值主张

本模块将上述链路重构为 **Agentic Workflow**：在**可观测数据**（两张核心表 + K8s API）之上，由 **Agent** 完成意图理解、数据汇聚、**可解释的选机打分（Cost Model）**、自动化 Cordon、**按 OWNER/部门的定向通知**、以及基于 **Watch/轮询** 的异步收尾与 Label 变更。

**一句话价值**：把「人脑排期 + IM 催办」升级为「**策略可配置、过程可观测、状态可回放**」的在离线流转引擎，使算力治理与九数算法中心的算法与调度能力形成闭环。

### 1.4 核心产品衡量指标（KPIs）

上线后用于证明系统价值与持续迭代方向；指标需可采集、可下钻到 `task_id`。

| KPI | 定义 | 目标方向（示例，落地时按基线修订） |
| :--- | :--- | :--- |
| **流转周期（MTTR）** | 从「配额需求被系统受理」到「节点 Label/池归属变更完成」的 **P50/P95 耗时** | 相对人工流程 **显著下降**（如从数天级 → 数小时级，以实际基线为准） |
| **零沟通自动闭环率** | 在统计窗口内，**无人工介入节点**（无驳回、无转人工、无卡点升级）即达 `Converted` 的任务占比 | 逐步提升；与策略成熟度正相关 |
| **卡点平均恢复时间** | 进入 `Blocked_PDB` / `Timeout_Suspended` 等状态后，到恢复推进或终态的耗时 | 缩短；依赖 Escalation 与 Owner 响应 |
| **数据一致性差错率** | 选机所依据快照与 K8s 实况在校验规则下的 **不一致工单比例** | 趋近于 0；触发则阻断写路径 |
| **算力空转/等待损失（可选）** | 处于 `Cordoning`/`Draining` 但长期无法收尾导致的资源不可用时长或等价 GPU·时 | 下降 |
| **审批一次通过率** | 进入 `Wait_Approve` 后首次即通过的比例 | 反映需求质量与选机可解释性 |

> 以上指标需在控制台与观测平台（日志 / Metrics）中可查询，并与 §3 状态机终态、§6 审批事件对齐。

### 1.5 设计原则

- **数据驱动**：选机结论必须可追溯至表字段与打分项，而非黑盒。
- **最小化跨部门摩擦**：评分显式偏好「本部门在当前节点占卡比例高」的机器，体现「割自己的肉填自己的配额」。
- **云原生语义**：Cordon、Drain、Label、PDB 等与 K8s 概念对齐，异常路径可映射到可观测信号。
- **人机协同可演进**：首期强制 **审批卡点（HITL）**；策略成熟后按租户/池逐步放开自动执行（仍保留审计与回滚）。

---

## 2. 人工步骤的系统产品化设计

本节将当前**纯人肉流程**逐条抽象为可交付的**系统产品形态**：包含产品对象、能力边界、关键产物与在整体工作流中的位置，便于 PRD 拆项与研发排期。

### 2.1 人工链路 → 产品全景映射

| 人工步骤（现状） | 系统产品对象 | 核心能力（Capability） | 典型产物 / 界面 |
| :--- | :--- | :--- | :--- |
| ① 接业务方**配额调整需求** | **流转需求单（Flow Request）** | 需求结构化：池方向、卡型/数量、需求部门、截止时间、审批策略引用 | 需求详情页、工单号、与后续 `task_id` 绑定 |
| ② **跨表比对**宿主机表与容器表，主观选「牵扯少、本部门占比高」的机器 | **数据汇聚与选机决策（Inventory + Rank）** | 双表关联校验、Cost Model 打分、可解释排序、人工确认/策略自动通过 | 《选机报告》快照、`snapshot_id`、Top-K 候选列表 |
| ③ 挑出机器后**手动禁用**，防新任务调度 | **调度阻断（Pre-drain Guard）** | Cordon / 可选 Taint、幂等与审计、失败重试与回滚策略入口 | 节点进入 `Cordoned` 可观测事件、操作审计日志 |
| ④ **IM 逐个找 OWNER** 催腾挪、停训 | **协同与触达中心（Collaboration Hub）** | 按 OWNER/部门聚合通知、卡片模板、催办节奏、已读/回执（若平台支持） | IM 消息 ID、触达记录、关联 `task_id` |
| ⑤ **人肉等待**任务清空后**改 Label** | **异步收尾与池化归属（Finalize）** | Watch/轮询、空载判定、Label/池 API、异常升级（PDB/卡住） | 任务状态机终态、Label 变更记录、完成/失败通知 |

**归纳**：①②对应「**想清楚选谁**」，③④对应「**拦住并让人动起来**」，⑤对应「**自动收尾**」——与 §4 Phase、§3 状态机一一对应。

### 2.2 产品模块划分（系统视角）

```mermaid
flowchart TB
    subgraph M1["① 流转需求中心 Flow Request"]
        R1[配额诉求录入]
        R2[审批/策略路由]
    end
    subgraph M2["② 算力画像与选机引擎"]
        D1[宿主机/容器数据汇聚]
        D2[Cost Model 与解释报告]
    end
    subgraph M3["③ 调度阻断与节点管控"]
        K1[Cordon/Taint 执行]
        K2[执行审计与回滚]
    end
    subgraph M4["④ 协同与触达中心"]
        I1[OWNER 聚合与卡片]
        I2[催办与升级]
    end
    subgraph M5["⑤ 异步收尾与状态机"]
        W1[工作负载监听]
        W2[Label/池化终态]
    end
    M1 --> M2 --> M3 --> M4 --> M5
```

| 模块 | 产品一句话 | 替代的人工动作 | 关键用户 |
| :--- | :--- | :--- | :--- |
| **流转需求中心** | 把「口头要机器」变成可执行、可追踪的工单对象 | ① | 算力 PM、业务接口人 |
| **算力画像与选机引擎** | 用双表事实 + 策略打分替代人脑拉表 | ② | 算力 PM、平台（可对外开放只读报告） |
| **调度阻断与节点管控** | 标准化 Cordon，替代各显神通的手动禁用 | ③ | 平台 SRE、经授权的操作主体（或 Agent） |
| **协同与触达中心** | 模板化、可度量的 IM，替代私聊轰炸 | ④ | 业务 OWNER、算力 PM |
| **异步收尾与状态机** | 自动监听 + 改 Label，替代死等与手改 | ⑤ | 平台、订阅任务状态的业务方 |

### 2.3 逐步骤：从人肉动作到「可交付规格」

> **补充（v1.1）**：任何写集群操作须在 **§3 状态机**内演进；高价值/非白名单路径必须经过 **§6 审批门**。

#### 步骤 ① 接配额需求 → **流转需求中心**

| 维度 | 系统产品规格 |
| :--- | :--- |
| **输入** | 自然语言（Agent）或表单：方向（在↔离）、卡型、台数/卡数、需求部门、期望完成时间、是否允许强杀/跨部门协调 |
| **处理** | 意图解析 → 校验集群策略 → 生成**需求单**并可选进入审批流 |
| **输出** | `request_id`、结构化 `spec`、与审计主体绑定 |
| **验收** | 任意历史需求可回放：规格、审批人、选机快照与 `task_id` |

#### 步骤 ② 跨表比对与选机 → **算力画像与选机引擎**

| 维度 | 系统产品规格 |
| :--- | :--- |
| **输入** | 宿主机占用表 + 容器占用表（CSV/API）；`request_id` 中的部门与约束 |
| **处理** | JOIN/聚合 → 一致性校验 → **Cost Model（含 §5 拓扑项）** → 解释性输出 |
| **输出** | 有序候选列表、《选机报告》可导出 |
| **验收** | 同数据下结果可复现；权重可 A/B |

#### 步骤 ③ 手动禁用防调度 → **调度阻断与节点管控**

| 维度 | 系统产品规格 |
| :--- | :--- |
| **输入** | 已确认节点列表（来自 ②）、`task_id` |
| **处理** | K8s Cordon（及可选 Taint）；幂等、重试、危险操作二次确认（可配置） |
| **输出** | 每节点 API 回执、审计日志 |
| **验收** | 与 kubectl 行为可核对 |

#### 步骤 ④ IM 找 OWNER 催促 → **协同与触达中心**

| 维度 | 系统产品规格 |
| :--- | :--- |
| **输入** | 容器表 OWNER、部门；待迁工作负载清单；模板变量 |
| **处理** | 按 OWNER/部门聚合；催办 + **Escalation（§7.3）** |
| **输出** | `message_id`、触达记录 |
| **验收** | 触达对象与表一致；节奏可配置 |

#### 步骤 ⑤ 死等清空后改 Label → **异步收尾与状态机**

| 维度 | 系统产品规格 |
| :--- | :--- |
| **输入** | `task_id`、目标节点、空载规则、**Grace Period（§3）** |
| **处理** | Watch/List → 满足则 ChangeLabel；否则 **PDB/超时按 §7** |
| **输出** | 终态 `Converted` / `Failed` 等；Label diff |
| **验收** | 终态与 K8s 一致；异常有 Runbook 入口 |

### 2.4 与 Phase、工具箱的对应关系

| 产品模块（§2.2） | Agent Phase（§4） | 主要 Tools（§8） |
| :--- | :--- | :--- |
| 流转需求中心 | Phase 1（意图） | `CreateFlowRequest`（编排层） |
| 算力画像与选机引擎 | Phase 1–2 | `GetHostInventory`、`GetContainerInventory`、`JoinAndAggregate`、`RankCandidates` |
| 调度阻断与节点管控 | Phase 3 | `CordonNode` |
| 协同与触达中心 | Phase 3 | `SendIMAlert` |
| 异步收尾与状态机 | Phase 4 | `WatchNodeWorkloads`、`ChangeNodeLabel`、`CreateOrUpdateFlowTask` |

### 2.5 双角色视角、人工链路对应与数据字段来源

为实现 **角色解耦**（业务方不感知底层「腾挪」细节，管理员全链路白盒化），控制台拆为 **业务方（User）** 与 **平台管理员（Admin）** 两类单页体验；工程参考实现见仓库 **`jiushu-flow-portal/`**（React + Ant Design + Tailwind，Mock 数据可替换为 API）。

#### 2.5.1 与 §2.1 人工五步的逐条对应

| 人工步骤 | 业务方界面（心智：配额与待办） | 管理员界面（心智：水位、卡点、状态机） |
| :--- | :--- | :--- |
| **① 接配额调整需求** | 顶部 **在线/离线配额余量**、**进行中的流转申请**；主操作 **「配额调整申请」**（台数防呆：不超过当前池余量） | 全局需求/任务由工作台与列表承载（Demo 以任务表为主）；与 `request_id` / `task_id` 绑定方式不变 |
| **② 跨表比对与选机** | **不展开** Cost Model；业务方仅看到「影响我服务的动作」摘要 | **Agent 选机结果确认**：候选节点、**总分**、**爆炸半径**（见下表与 `agent-flow-demo/demodocs/数据字典.md`） |
| **③ 手动禁用（Cordon）** | 不暴露集群写操作 | 任务列表 **微型步骤条** 中 **「封锁中」** ↔ §3 `Cordoning` |
| **④ IM 找 OWNER** | **待办协作**：如「服务 + **宿主机 IP**」需释放；主按钮 **「我已完成释放」**（对应人工确认已腾挪） | **一键催办 (IM)**、`SendIMAlert` 触达记录；卡点任务可操作 |
| **⑤ 等清空后改 Label** | 「进行中申请」计数与状态感知（不展示 Label 细节） | **驱逐卡点 / 完成** 步骤；**强制驱逐**、**回滚** 等高危操作与 §3 `Force_Evicting` / 人工回滚策略对齐（需权限与审计） |

#### 2.5.2 管理员微型步骤条与 §3 状态机（展示层映射）

面向非技术干系人时 UI 文案可简化为四段；与持久化状态键对应关系如下（实现时可二选一：**展示简写** 或 **直接展示 §3 英文键**）。

| UI 简写（Stepper） | 典型对应 §3 状态 |
| :--- | :--- |
| 待选机 | `Pending`（含排队选机） |
| 封锁中 | `Cordoning` |
| 驱逐卡点 | `Draining`、`Blocked_PDB`、`Timeout_Suspended` 等「需介入」类 |
| 完成 | `Converted` 或失败终态前的成功路径终点 |

> **说明**：`Wait_Approve` 可在列表上以 Badge 或子状态呈现，未在简写四段中单独拆分时，可归入「待选机」或「封锁前」的产品决策由实现统一。

#### 2.5.3 与「人工流程爬取」数据字典的字段对齐

`agent-flow-demo/demodocs/数据字典.md` 中 **宿主机占用表**、**容器占用表** 为当前离线爬取/导入的事实源；前端 **Agent 选机确认表**、**待办卡片** 应优先绑定下列字段（与 `jiushu-flow-portal` Mock 命名对照）。

| 界面元素 | 建议绑定字段（数据字典表头 / 推导） | 说明 |
| :--- | :--- | :--- |
| 待办中的机器 **IP** | 容器表 **`宿主机IP`**（与宿主机表 JOIN 键一致） | 与 K8s Node 映射见宿主机表 **`宿主机IP`** / `GetHostInventory.hosts[].ip` |
| 候选行 **节点 / 机架** | 宿主机 **`宿主机HostName`** 或节点名；**`RACK` / 机房-ZONE** | 拓扑展示与 §5 Rack/Zone 一致 |
| **运行中 Pod 数**（爆炸半径） | 宿主机表 **`容器数`**，或容器表按 **`宿主机IP`** + **`状态`**=Running **行数聚合** | 与 JOIN 校验参考 `数据字典.md` §1「容器数」 |
| **涉及业务方数**（爆炸半径） | 容器表按 **`宿主机IP`** 分组后 **不同 `部门`（或 `一级部门`）个数**，或 **不同 `OWNER` 个数** | IM 聚合维度与 §2.1 步骤④、`SendIMAlert` 一致 |
| **空闲率 / 本部门占比得分** | 宿主机 **`总卡数/已用卡数`** + 容器表按部门聚合 GPU → §5 Cost Model | UI Tooltip 展示分项（如「空闲率得分 + 本部门业务占比得分」） |
| 业务方 **配额余量** | 非爬取表字段：来自 **配额/租户策略服务** 或运营配置；与步骤①「台数」诉求对齐 | Demo 中为 `onlineRemaining` / `offlineRemaining` |

**归纳**：人工流程中的 **跨表比对**（②）在系统中由 `GetHostInventory` + `GetContainerInventory` + `JoinAndAggregate` 实现；**前端**在管理员侧用 **总分 + 爆炸半径列** 承接可解释性与影响面，在业务方侧用 **IP + 服务名** 承接协同（④），与设计原则 **数据驱动**、**最小化跨部门摩擦** 一致。

---

## 3. 腾挪任务状态机（State Machine）与超时兜底

### 3.1 设计目标

- 每个 `task_id` 在任意时刻处于**唯一主状态**（及可选子状态），可持久化、可审计、可驱动 UI 与告警。
- **Grace Period（宽限期）**：从进入 `Draining`（或策略规定的起点）起，允许业务在配置时间内完成腾挪；**超时**后不得无限等待。
- **超时兜底**：超时后进入 **`Timeout_Suspended`（挂起待决策）** 或 **`Force_Evicting`（按策略强杀/强制驱逐）** 之一，由策略与权限决定，**禁止**无配置无限期 `Draining`。

### 3.2 状态枚举表

| 状态 | 英文键 | 含义 | 典型触发 |
| :--- | :--- | :--- | :--- |
| 待选机 / 排队 | `Pending` | 需求已受理，尚未产出有效选机结果 | 创建任务后 |
| 待审批 | `Wait_Approve` | 选机报告已出，**等待 HITL 通过**（见 §6） | Phase 2 结束且策略要求审批 |
| 已驳回 | `Rejected` | 审批驳回，不执行集群写操作 | 审批人驳回 |
| 封锁中 | `Cordoning` | 对目标节点执行 Cordon（及可选 Taint） | 审批通过或策略免审后 |
| 驱逐腾挪中 | `Draining` | 等待工作负载离开 / 可驱逐 | Cordon 成功后 |
| **超时挂起** | `Timeout_Suspended` | **Grace Period 耗尽**仍未满足收尾条件，**停止自动强操作**，等待人决策（延长、换节点、回滚等） | 计时器触发且策略为「挂起」 |
| **强杀执行中** | `Force_Evicting` | 超时后策略为 **Force**，执行强制驱逐/删 Pod 等（受 RBAC 与策略约束） | 计时器触发且策略为「强杀」 |
| PDB 卡点 | `Blocked_PDB` | PDB 等约束导致无法安全驱逐 | K8s 事件/驱逐失败 |
| 流转成功 | `Converted` | Label/池变更完成，任务成功终态 | Phase 4 成功 |
| 失败 / 已取消 | `Failed` / `Cancelled` | 不可恢复失败或用户/系统取消 | 多次重试失败、人工取消等 |

> **与 UI/旧文案映射**：原「卡点」可对应 `Blocked_PDB`、`Timeout_Suspended` 等子类；对外展示可合并为「需介入」类终态前状态。

### 3.3 Grace Period 与超时兜底策略

| 配置项 | 说明 |
| :--- | :--- |
| **Grace Period 起点** | 建议可配置为：`Draining` 进入时刻 **或** 首次 `SendIMAlert` 成功时刻（二者择一，全平台统一） |
| **Grace Period 时长** | 如 **24h**（可按池/卡型/租户覆盖）；支持「工作日/自然日」语义（产品配置层声明） |
| **超时后动作（二选一或分级）** | **Suspend**：进入 `Timeout_Suspended`，IM 升级 + 控制台待办，**不自动**强杀。<br>**Force**：进入 `Force_Evicting`，按策略调用 **Force Evict**（或等价 API），并全量审计。 |
| **升级路径** | 超时后无论 Suspend 或 Force，均应产生 **Escalation 事件**（见 §7.3），与 KPI「卡点恢复时间」对齐。 |

### 3.4 Mermaid：主状态流转图

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Wait_Approve: 选机完成且需审批
    Pending --> Cordoning: 选机完成且策略免审
    Wait_Approve --> Cordoning: 审批通过
    Wait_Approve --> Rejected: 驳回
    Rejected --> [*]

    Cordoning --> Draining: Cordon 成功
    Cordoning --> Failed: Cordon 失败不可恢复

    Draining --> Converted: 空载且 Label/池成功
    Draining --> Blocked_PDB: PDB/不可驱逐

    Blocked_PDB --> Draining: 人工干预后恢复重试
    Blocked_PDB --> Timeout_Suspended: 超过 Grace 且策略挂起

    Draining --> Timeout_Suspended: Grace 超时且策略挂起
    Draining --> Force_Evicting: Grace 超时且策略强杀

    Force_Evicting --> Converted: 强杀后收尾成功
    Force_Evicting --> Failed: 仍失败/拒绝

    Timeout_Suspended --> Draining: 延长窗口/条件满足后
    Timeout_Suspended --> Failed: 人工终止
    Timeout_Suspended --> Cordoning: 换节点重开(新任务或子流程)

    Converted --> [*]
    Failed --> [*]
    Cancelled --> [*]
```

### 3.5 节点级与任务级状态

生产实现建议：**任务级状态**（上文）+ **节点级子状态**（每台机器独立 `Cordoned`/`Draining`/…），便于部分成功与按节点重试；对外详情页以任务级为主，节点级为展开表格。

---

## 4. Agent 工作流与时序

### 4.1 四阶段总览（Phases）

| Phase | 名称 | 目标 |
| :--- | :--- | :--- |
| **Phase 1** | 意图识别与数据汇聚 | 自然语言/结构化输入触发；拉取并关联宿主机表、容器表 |
| **Phase 2** | 智能决策与靶机挑选 | Cost Model 打分排序，输出可解释候选集；**可在此之后进入 `Wait_Approve`** |
| **Phase 3** | 自动化阻断与定向发牌 | Cordon；按 OWNER/部门聚合的 IM 卡片与催办；**进入 `Cordoning`→`Draining`** |
| **Phase 4** | 异步监听与收尾执行 | Watch/轮询直至可腾挪条件满足；改 Label / 池化归属；**Grace/超时在 Phase 4 内计时** |

### 4.2 Mermaid：端到端 Workflow（含审批门）

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户/工单系统
    participant A as 流转 Agent (Orchestrator)
    participant D as 数据层 (CSV/API)
    participant S as 选机引擎 (Cost Model)
    participant K as Kubernetes API
    participant I as IM 机器人 (飞书/企微)
    participant W as 状态机 / Watch 服务

    U->>A: 自然语言或结构化意图
    A->>D: GetHostTable + GetContainerTable
    D-->>A: 宿主机占用 + 容器占用 (按 IP 关联)
    A->>S: Phase2: 打分排序
    S-->>A: 有序候选列表 + 解释信息
    alt 策略要求 HITL
        A->>U: 选机报告 → Wait_Approve
        U->>A: 确认 / 驳回 / 改节点
    end
    A->>K: Phase3: CordonNode
    K-->>A: 成功/失败与原因
    A->>I: SendIMAlert (聚合 OWNER)
    I-->>A: message_id
    A->>W: 注册任务 + Grace Period 计时
    loop Phase4
        W->>K: Watch Pods / List Pods on Node
        alt 成功收尾
            W->>K: ChangeLabel / 池归属
        else 超时
            W->>W: Timeout_Suspended / Force_Evicting
        end
    end
```

### 4.3 Mermaid：Phase 2 选机子流程（数据流）

```mermaid
flowchart LR
    subgraph Input["输入"]
        H[宿主机占用表]
        C[容器占用表]
        Req[需求上下文<br/>部门/配额/方向]
    end
    subgraph Join["关联"]
        J[按 宿主机IP JOIN]
    end
    subgraph Score["Cost Model"]
        F1[空闲倾向]
        F2[部门对齐]
        F3[拓扑亲和/碎片化惩罚]
        F4[硬约束过滤]
    end
    subgraph Out["输出"]
        R[排序列表 + 每条解释]
    end
    H --> J
    C --> J
    Req --> Score
    J --> Score
    Score --> R
```

---

## 5. 核心智能选机算法（Cost Model）

### 5.1 符号与输入

- 设需求方部门为 \(D^\*\)（来自工单或对话解析）。
- 对每台宿主机 \(i\)（来自宿主机表）：
  - \(G_i\)：总卡数  
  - \(U_i\)：已用卡数  
  - \(F_i = G_i - U_i\)：空闲卡数（可用于「空闲倾向」）
- 将容器表按宿主机 IP 聚合到 \(i\)：
  - \(\mathrm{GPU}_{i,d}\)：部门 \(d\) 在该节点上的 GPU 占用合计  
  - \(\mathrm{GPU}^{tot}_i = \sum_d \mathrm{GPU}_{i,d}\)（应与宿主机维度已用卡一致或经校验对齐）

**硬约束（示例）**：卡型匹配、节点状态为可调度、不在集群黑名单、不满足 PDB/独占业务强规则的可配置排除等（实现层以策略引擎表达）。

### 5.2 评分直觉

1. **空闲倾向**：优先「已用卡少 / 空闲多」，降低驱逐量。  
2. **部门对齐**：本部门 \(D^\*\) 在该节点 GPU 占比高者优先，减少跨部门沟通。  
3. **拓扑亲和 / 反碎片化（生产必补）**：多机分布式训练（NCCL 等）时，**同一批选中节点**应倾向于落在 **同一 ZONE / 同一机架（Rack）或同一 ToR 交换机域**；若候选集过度分散，即使单机分数高，也应通过 **集合级优化** 或 **惩罚项** 降低「碎片化组合」的优先级。

### 5.3 建议打分公式（单机项 + 集合级约束）

**单机分数**（与 v1.0 一致，略扩展惩罚项）：

- \[
  s^{idle}_i = 1 - \frac{U_i}{\max(G_i,\epsilon)}
  \]
- \[
  r_i = \frac{\mathrm{GPU}_{i,D^\*}}{\mathrm{GPU}^{tot}_i} \quad (\mathrm{GPU}^{tot}_i>0)
  \]
- \[
  P^{cross}_i = 1 - r_i \quad \text{（跨部门占比惩罚）}
  \]
- **拓扑惩罚（单机或边）**（示例）：  
  - 若已知节点 \(i\) 的 **Rack/ToR/Zone** 为 \(\mathrm{loc}(i)\)，在一批候选集合 \(S\) 上定义 **分散度** \(\mathrm{spread}(S)=\left|\{\mathrm{loc}(i)\mid i\in S\}\right|\)。  
  - 对给定批量大小 \(k\)，在枚举或贪心选 \(k\) 台时，加入项 \(-\delta \cdot \mathrm{spread}(S)\) 或对跨 Rack 边 \((i,j)\) 加惩罚 \(\lambda \cdot \mathbb{1}[\mathrm{Rack}(i)\neq \mathrm{Rack}(j)]\)。  
  - **实现建议**：Phase 2 输出 **Top-M 单机排序** 后，增加 **二次组合优化**：在 M 中取 \(k\) 台使「加权单机分之和 − 碎片化惩罚」最大（或约束 Rack 种类数 ≤ R_max）；M、R_max、\(\delta,\lambda\) 可配置。

**综合（示意）**：

\[
\mathrm{Score}_i = \alpha \cdot s^{idle}_i + \beta \cdot r_i - \gamma \cdot P^{cross}_i - \eta \cdot p^{topo}_i
\]

其中 \(p^{topo}_i\) 可为「与已选集合的 Rack 不一致」的指示惩罚，或在集合选定后统一计算。

输出需附带 **可解释字段**：单机 \(U_i/G_i\)、\(r_i\)、**Rack/Zone**、**组合分散度** 等，供审批与排障。

### 5.4 Python 伪代码

```python
from dataclasses import dataclass
from typing import List, Dict

@dataclass
class HostRow:
    ip: str
    total_gpu: int
    used_gpu: int
    gpu_type: str
    status: str
    rack: str = ""   # 生产：来自 CMDB / 节点标签
    zone: str = ""

@dataclass
class ContainerRow:
    host_ip: str
    owner: str
    dept: str
    app: str
    gpu: int
    status: str

def aggregate_gpu_by_dept(rows: List[ContainerRow], host_ip: str) -> Dict[str, int]:
    m: Dict[str, int] = {}
    for r in rows:
        if r.host_ip == host_ip:
            m[r.dept] = m.get(r.dept, 0) + r.gpu
    return m

def score_hosts(
    hosts: List[HostRow],
    containers: List[ContainerRow],
    demand_dept: str,
    alpha: float = 0.45,
    beta: float = 0.55,
    gamma: float = 0.15,
    eta: float = 0.0,
) -> List[dict]:
    """单机分；若 eta>0 需配合 p_topo（与已选集合 Rack 差）在组合阶段调用。"""
    results = []
    for h in hosts:
        if h.status not in ("Ready", "可调度"):
            continue
        G = max(h.total_gpu, 1)
        U = h.used_gpu
        s_idle = 1.0 - U / G

        by_dept = aggregate_gpu_by_dept(containers, h.ip)
        total = sum(by_dept.values())
        self_gpu = by_dept.get(demand_dept, 0)
        r = (self_gpu / total) if total > 0 else 0.0
        other = max(total - self_gpu, 0)
        p_cross = other / total if total > 0 else 0.0

        score = alpha * s_idle + beta * r - gamma * p_cross
        # p_topo 在选定集合 S 后计算：eta * p_topo_i

        results.append({
            "ip": h.ip,
            "score": score,
            "rack": h.rack,
            "zone": h.zone,
            "explain": {
                "used_ratio": U / G,
                "idle_ratio": s_idle,
                "dept_self_ratio_on_node": r,
                "demand_dept": demand_dept,
                "gpu_by_dept": by_dept,
            },
        })

    results.sort(key=lambda x: x["score"], reverse=True)
    return results


def pick_k_hosts_greedy(candidates: List[dict], k: int) -> List[dict]:
    """在已按 score 排序的 candidates 上，贪心优先同一 rack（示例）。"""
    picked: List[dict] = []
    racks: set = set()
    for c in candidates:
        if len(picked) >= k:
            break
        r = c.get("rack") or ""
        if not picked or r in racks or len(racks) < 2:
            picked.append(c)
            if r:
                racks.add(r)
    return picked
```

### 5.5 Go 伪代码片段（排序核心）

```go
type Host struct {
    IP       string
    TotalGPU int
    UsedGPU  int
    Rack     string
    Zone     string
}

type ScoredHost struct {
    IP    string
    Score float64
    Meta  map[string]any
}

func RankHosts(hosts []Host, byHostDeptGPU map[string]map[string]int, demandDept string, alpha, beta, gamma float64) []ScoredHost {
    out := make([]ScoredHost, 0, len(hosts))
    for _, h := range hosts {
        g := float64(max(h.TotalGPU, 1))
        u := float64(h.UsedGPU)
        sIdle := 1.0 - u/g

        deptGPU := byHostDeptGPU[h.IP]
        total := 0.0
        for _, v := range deptGPU {
            total += float64(v)
        }
        self := float64(deptGPU[demandDept])
        r := 0.0
        if total > 0 {
            r = self / total
        }
        pCross := 0.0
        if total > 0 {
            pCross = (total - self) / total
        }
        score := alpha*sIdle + beta*r - gamma*pCross
        out = append(out, ScoredHost{IP: h.IP, Score: score, Meta: map[string]any{"r": r, "rack": h.Rack, "zone": h.Zone}})
    }
    sort.Slice(out, func(i, j int) bool { return out[i].Score > out[j].Score })
    return out
}
```

---

## 6. 人机协同（Human-in-the-Loop）与审批节点边界

### 6.1 原则

- **高价值 GPU、跨部门影响大、或策略未白名单** 的场景：**禁止** Agent 自动从 Phase 2 跳入 Phase 3 执行写集群操作。
- **审批是显式状态**：对应 §3 的 `Wait_Approve`，与「仅通知」不同——**未通过则状态不得进入 `Cordoning`**。

### 6.2 审批门（Approval Gates）

| 门 | 位置 | 准入条件 | 通过动作 | 驳回/修改 |
| :--- | :--- | :--- | :--- | :--- |
| **G1：选机结果确认** | Phase 2 结束后 | 选机报告、`snapshot_id`、Cost 解释齐全 | 进入 `Cordoning`（或自动策略跳过） | `Rejected` 或返回 Phase 2 改权重/约束 |
| **G2：强杀与高危操作** | 进入 `Force_Evicting` 前（可合并为子审批） | 超时策略为 Force 且影响 SLA | 执行强制驱逐 | 改为 `Timeout_Suspended` 仅人工处理 |

### 6.3 角色与权限（示例）

| 角色 | 可执行操作 |
| :--- | :--- |
| 算力 PM / 业务接口人 | G1 通过/驳回、指定替换节点列表 |
| 平台 SRE | G2、回滚 Cordon、延长 Grace |
| 租户策略（自动化） | 白名单内 **跳过 G1**（只记录审计） |

### 6.4 与状态机的关系

- `Wait_Approve` **仅允许** 审批通过 → `Cordoning`；驳回 → `Rejected`。
- 审批记录必须包含：**操作者、时间、结论、节点列表快照版本**。

---

## 7. 异常场景与兜底策略

### 7.1 数据不一致（宿主机表 vs K8s 实况）

| 场景 | 策略 |
| :--- | :--- |
| 表显已用 8 卡，K8s 实况 4 卡 | **以 K8s API 为最终 Source of Truth（写路径与驱逐）**；表用于选机初筛与离线报表。进入 Phase 3 前做一次 **Reconcile**：若差异超阈值，**阻断自动 Cordon**，状态 `Pending`/`Wait_Approve` 并提示「数据漂移」，要求刷新快照或人工确认。 |
| 容器汇总 GPU 与宿主机已用卡不一致 | **告警 + 降权**：该节点可标为「低置信」，Cost Model 降低权重或剔除，直至校验任务修复。 |

### 7.2 驱逐死锁（PDB 等）

| 场景 | Agent 表现 |
| :--- | :--- |
| 在线→离线，PDB 导致无法迁出 | 进入 `Blocked_PDB`，**不**自动无限重试；`SendIMAlert` @业务 + 控制台卡点详情；可选策略：**不自动 Uncordon**（保持现状）或 **超时后按 §3 进入 Timeout_Suspended / Force**（需审批与 RBAC）。 |
| 是否自动回滚 Cordon | **默认不自动回滚**（避免与业务预期冲突）；提供 **显式「回滚封锁」** 按钮（SRE），并审计。 |

### 7.3 Owner 失联与 Escalation

| 层级 | 动作 |
| :--- | :--- |
| T+0 | 首次 IM 卡片 @OWNER |
| T+Grace 内定时催办 | 可配置间隔 |
| 超时无响应 | **Escalation**：@直属主管 / 部门群 / 升级工单（与组织架构绑定）；任务进入 `Timeout_Suspended` 或保持 `Blocked_*` 并计入 KPI |
| Owner 离职/无效 | **组织架构兜底**：按应用或部门路由到备用接口人；无法解析则 **仅人工队列** |

### 7.4 其他边界

- **部分节点成功**：任务级 `Converted` 需定义「全部成功」或「部分成功+剩余子任务」；禁止静默半成功。  
- **联邦集群**：`task_id` 与集群上下文绑定，禁止跨集群误操作。

---

## 8. Agent 工具箱（Tools）定义

以下为 Orchestrator Agent 应挂载的**最小工具集**；实际生产可拆分为只读工具与写操作工具，并配合 **RBAC、审批令牌、幂等键**。

### 8.1 GetHostInventory

| 项目 | 说明 |
| :--- | :--- |
| **用途** | 拉取宿主机占用表（CSV 导入结果或内部 API） |
| **入参** | `filters`: `{ gpu_type?, status?, pool?, zone? }`；`cursor?` |
| **出参** | `hosts[]`: `{ ip, total_gpu, used_gpu, gpu_type, status, rack?, zone?, ... }` |
| **错误** | 数据源不可用、Schema 变更 |

### 8.2 GetContainerInventory

| 项目 | 说明 |
| :--- | :--- |
| **用途** | 拉取容器占用表 |
| **入参** | `filters`: `{ host_ip?, dept? }`；分页 |
| **出参** | `containers[]`: `{ host_ip, container, owner, dept, app, gpu, status }` |

### 8.3 JoinAndAggregate

| 项目 | 说明 |
| :--- | :--- |
| **用途** | 按 `宿主机IP` 关联两表并聚合部门 GPU、OWNER；输出校验报告 |
| **入参** | `host_snapshot_id`, `container_snapshot_id` |
| **出参** | 聚合结构 + **drift 指标**（供 §7.1） |

### 8.4 RankCandidates（Cost Model）

| 项目 | 说明 |
| :--- | :--- |
| **用途** | §5 打分；支持 `topology_mode: single | batch_k` 与 Rack/Zone 字段 |
| **入参** | `demand_dept`, `direction`, `weights`, `constraints`, `batch_size?` |
| **出参** | `ranked[]` + `explain`（含拓扑项） |

### 8.5 CordonNode / UncordonNode

| 项目 | 说明 |
| :--- | :--- |
| **用途** | Cordon；**Uncordon** 用于人工回滚（§7.2） |
| **入参** | `node_name` / IP 映射；`reason`; `idempotency_key` |

### 8.6 SendIMAlert

| 项目 | 说明 |
| :--- | :--- |
| **用途** | 飞书/企微卡片；支持 Escalation 模板 |
| **入参** | `recipients[]`; `escalation_level?`; `payload` |

### 8.7 WatchNodeWorkloads / ListPodsOnNode

| 项目 | 说明 |
| :--- | :--- |
| **用途** | 监听空载、PDB 原因采集 |
| **出参** | `blocking_pods[]`（含 pdb 原因） |

### 8.8 ChangeNodeLabel / FinalizePoolMove

| 项目 | 说明 |
| :--- | :--- |
| **用途** | 池化终态 |
| **入参** | `label_patch` / `target_pool`; `idempotency_key` |

### 8.9 CreateOrUpdateFlowTask

| 项目 | 说明 |
| :--- | :--- |
| **用途** | 持久化 `task_id` 与 **§3 状态**、Grace 截止时间、审批记录 |

### 8.10 ForceEvict / EvictPod（可选，强杀路径）

| 项目 | 说明 |
| :--- | :--- |
| **用途** | `Force_Evicting` 状态下按策略驱逐 |
| **入参** | `pod`, `grace_period_seconds`, `approval_token` |
| **约束** | 必须双重控制：策略 + RBAC + 审计 |

---

## 9. 落地演进路线（三期）

| 期次 | 范围 | 目标 | 关键产出 |
| :--- | :--- | :--- |
| **一期：数据辅助选机** | Phase 1–2 + **§3 状态持久化（读多写少）** | 表接入、校验、Cost Model（含 **拓扑项 MVP**：至少 Zone/Rack 展示与手工选批） | 选机报告、漂移告警 |
| **二期：审批 + 通知 + Grace** | Phase 3–4 + **§6 HITL** + **§3 超时** | Cordon、IM、**Wait_Approve**、**Timeout_Suspended** | 可度量闭环、Escalation |
| **三期：全托管与强策略** | 白名单自动、**Force 路径**（强审计） | 自动比例提升、与观测/Runbook 深度集成 | KPI 达标、SLO |

风险与前置：一期必须落地 **Source of Truth 规则（§7.1）**；三期 **Force** 与业务 SLA 需法务/业务签认。

---

## 10. 前端工程参考与文档同步说明

| 项目 | 说明 |
| :--- | :--- |
| **双角色演示** | `jiushu-flow-portal/`：路由 **`/user`**（业务方）、**`/admin`**（管理员）；Mock：`userTasks`、`adminTasks`（见 `src/mock/data.ts`）。 |
| **与本文一致性** | §2.1 人工五步 ↔ §2.5 界面映射；§3 状态机 ↔ 腾挪**任务**；**§12.1** 工单 `requests.status` ↔ 管理员 `AdminChatConsole` 顶栏主路径；§5 打分 ↔ 选机表 Tooltip 分项；`agent-flow-demo/demodocs/数据字典.md` ↔ §2.5.3 字段。 |
| **关联 UI 文档** | 《基于 Agent 的集群节点在离线自动化流转-UI与信息架构设计.md》v1.1 起补充双角色与字段表。 |

---

## 11. 附录：与非功能需求的衔接（建议）

- **安全**：写操作强制 OAuth/RBAC + **审批令牌**（§6）；Force 路径双人复核或工单系统。  
- **可观测**：Prometheus：`task_state` 分布、Grace 超时次数、PDB 卡点数、MTTR。  
- **合规**：IM 与审计日志保留策略。

---

## 12. jiushu-agent-hub（Agent 调度舱）工程落地与配置

本节补充**全栈演示工程** `jiushu-agent-hub/` 的启动方式与环境变量，与上文架构（打分、意图、CoT）对应；**细节以仓库内 `jiushu-agent-hub/README.md` 与 `backend/.env.example` 为准**，本文不重复维护端口与依赖版本。

| 项目 | 说明 |
| :--- | :--- |
| **定位** | **Thick Frontend**（浏览器内 CSV 解析 + Cost Model）+ **Thin Backend**（FastAPI，OpenAI 兼容 LLM 代理：`parse-intent`、`generate-cot`、可选 **`analyze-csv-cluster`** 将双表 CSV 原文送入模型做解读，与确定性打分并行）。执行终端为前端 Mock，不接真实 K8s 写接口。 |
| **目录** | 与 `jiushu-flow-portal/`、`agent-flow-demo/` 并列；路径示例：`…/machine调整/jiushu-agent-hub/`。 |
| **后端启动** | `backend/` 下 Python 虚拟环境安装依赖后：`python3 -m uvicorn main:app --reload --port 8789`。`load_dotenv` 固定读取 **`backend/.env`**，与当前工作目录无关。 |
| **前端启动** | `frontend/`：`npm install` → `npm run dev`（默认 Vite 端口 **5175**）；`/api` 代理到 `http://127.0.0.1:8789`。生产可设 `VITE_API_BASE`。 |
| **OPENAI_API_BASE** | 仅填到 **`/v1`**，不要拼接 `/chat/completions`（SDK 自动追加）。 |
| **OPENAI_USE_JSON_OBJECT** | 内网网关若对 `response_format=json_object` 返回 502，可设为 **`false`**；后端仍要求模型输出 JSON，并对 Markdown 包裹做解析兜底。 |
| **OPENAI_HTTP_TRUST_ENV** | 默认 **`false`**：`httpx` 不使用系统代理，避免内网域名被 `HTTP_PROXY` 转发导致 502；必须经公司代理访问公网推理时再设为 `true`。 |
| **REQUESTS_DB_PATH** | 本地工单 SQLite 文件路径；默认 `backend/requests.db`。用于演示「申请人门户 / 管理员处理」的**工单与事件持久化**（刷新/重启不丢历史）。 |
| **ANALYZE_CSV_MAX_CHARS** | `analyze-csv-cluster` 双表合计字符上限（默认约 12 万）；超大 CSV 服务端按比例截断，避免网关超时。 |
| **Python 3.9** | 仓库内已用 `Optional` 等兼容写法并依赖 `eval-type-backport`；推荐 3.10+。 |
| **前端交互** | **双角色**：侧栏「智能助理」= `RequesterChatPortal`（意图卡片确认后 `POST /api/requests` 写入工单，默认 **SUBMITTED**）；「调度指挥中心」= **`AdminChatConsole`**（左侧工单列表 = 一会话一工单；对话走 `POST /api/llm/chat`；**须先上传宿主机 + Pod 双表 CSV** 后才可「开始推荐」，经 `analyze-csv-cluster` + 本地打分 + `generate-cot`）。不接真实 K8s 写接口。 |
| **与 §5 / 本文关系** | 演示 **§5** 打分维度与 NL 意图 → 结构化字段联动：`parse-intent` 含 `direction` / `count` / `dept` / 可选 `gpu_type` / `emergency`；推荐 **TopK 与台数对齐**；**流转方向 + 节点清单 label 池（serving/train）** 先筛候选，同池内再按 Cost Model 排序；CoT 带 `role_label` 等明细。 |
| **Pod 双 IP 语义** | Pod 表用 **宿主机IP/物理机IP/主机IP** 等与节点清单 join；**容器IP** 仅服务实例、不参与 join；**Pod 侧 `node` 列不作为关联键**（避免歧义）。候选 IP **只**来自节点清单。可选列 **机房 / zone（可用区）** 供策略筛选：宿主机须存在至少一条 Running Pod 同时命中所选机房与 zone。 |
| **工单状态（Request）** | 见 **§12.1**，与 §3 **腾挪任务（Task）** 状态机分层；管理员顶栏展示主路径与 `PATCH /api/requests/{id}/status` 快捷按钮映射。 |

### 12.1 工单状态（Request）与 §3 腾挪任务状态（Task）的分层

| 维度 | **工单 `requests.status`（jiushu-agent-hub）** | **腾挪任务 §3（如 `Pending`→`Cordoning`→…）** |
| :--- | :--- | :--- |
| **对象** | 业务侧「流转申请」一条记录（SQLite `requests`） | 绑定集群写操作与 Grace 的编排任务（未来 `task_id`） |
| **持久化** | `PATCH /api/requests/{id}/status` + `request_events` 审计 | 设计目标为 `CreateOrUpdateFlowTask` + 可观测指标 |
| **典型用途** | 受理、待补充、批准、取消等 **人读得懂的 SLA 门闩** | Cordon/Drain/Converted 等 **集群语义** |
| **关系** | 工单 **APPROVED / EXECUTING** 后可挂载或生成腾挪任务；Demo 中二者未强绑定 | 全托管期由编排器推进 |

**工单英文键与中文（与前端 `REQUEST_STATUS_LABEL` 一致）**：`DRAFT` 草稿 · `SUBMITTED` 已提交（创建默认）· `NEED_INFO` 待补充 · `TRIAGED` 已分诊 · `PLAN_READY` 方案就绪 · `APPROVED` 已批准 · `EXECUTING` 执行中 · `SUCCEEDED` 已完成 · `FAILED` 失败 · `CANCELLED` 已取消。

**主路径（产品语义）**：

```mermaid
flowchart LR
  A[SUBMITTED 已提交] --> B[TRIAGED 已分诊]
  B --> C[PLAN_READY 方案就绪]
  C --> D[APPROVED 已批准]
  D --> E[EXECUTING 执行中]
  E --> F[SUCCEEDED 已完成]
  A -.-> N[NEED_INFO 待补充]
  B -.-> N
  N -.-> B
  A --> X[CANCELLED]
  B --> X
  D --> Y[FAILED]
```

管理员控制台 **快捷按钮** 当前映射：`受理`→`TRIAGED`，`需补充`→`NEED_INFO`，`批准`→`APPROVED`，`取消`→`CANCELLED`。其余状态可由 **同一 PATCH 接口** 或后续自动化写入；事件流中记 `STATUS_CHANGED`。
| **离在线池（label）** | 节点清单 **`node` / `宿主机IP` 均为宿主机物理 IP**，与 Pod `宿主机IP` 对齐；**`label` 列优先**解析，含 **serving**=在线、**train/training**=离线（无值时再扫描同行其它字段）。**在线→离线**= **serving 节点 → train**；**离线→在线**= **train 节点 → serving**（未识别池仍参与、略降权）。 |
| **GPU 型号** | 节点清单 **`Model`（优先）**/ GPU型号/卡类型 为每行 GPU 型号；策略卡型取自 `GPU_TYPE_OPTIONS`（含 4090、4090D、910B4、A10、A100、A100-RDMA、A30、Ascend910、H800、L40S、P40、V100、HC、G1、G2、H20、MLU590、G6、G5、A800 等），与清单做 **SKU 归一化包含**匹配；无型号或不相符者**不进入**推荐。 |

---

## 13. 文档与变更治理（最高标准）

本工作区（`machine调整/`）内对功能、体验、配置、打分与业务规则等方面的**修改与优化**，须在相应 **Markdown** 中同步修订，并与代码变更**同批次交付**；分层规则、自检清单与「文档即交付」的完整约定见同目录 **《[项目维护与文档标准.md](./项目维护与文档标准.md)》**。

---

*文档结束（v1.18）。*
