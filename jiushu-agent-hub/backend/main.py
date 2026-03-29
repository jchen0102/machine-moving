"""
九数算法中心 · 在离线算力流转 Agent 调度舱 — Thin Backend (AI Proxy)

LLM 网关：业务门户/指挥中心多轮对话、意图解析 JSON、CoT 文本生成、可选「直读双表 CSV」集群分析。
业务打分与 CSV 解析默认在前端完成；亦可把 CSV 原文 POST 至 /api/llm/analyze-csv-cluster 由模型推理。
"""

import json
import os
import re
import sqlite3
import sys
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from uuid import uuid4

# Python 3.9：在导入 Pydantic 模型前安装类型回退，避免第三方/内部注解中 `X | Y` 触发的求值错误
if sys.version_info < (3, 10):
    try:
        from eval_type_backport import install as _install_eval_type_backport

        _install_eval_type_backport()
    except ImportError:
        pass

from typing import Any, Dict, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from openai import APIConnectionError, APIError, AsyncOpenAI, APITimeoutError
from pydantic import BaseModel, Field

# 固定从本文件所在目录加载 .env，避免在别的 cwd 下启动 uvicorn 时读不到 backend/.env
load_dotenv(Path(__file__).resolve().parent / ".env", override=True)

OPENAI_API_BASE = os.getenv("OPENAI_API_BASE", "https://api.openai.com/v1")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
# 部分内网网关不支持 OpenAI 的 response_format=json_object，设为 false 可关闭（仍要求模型只输出 JSON）
OPENAI_USE_JSON_OBJECT = os.getenv("OPENAI_USE_JSON_OBJECT", "true").lower() in ("1", "true", "yes")
# httpx 默认会读系统代理；内网 llm-gw.xxx.local 若被 HTTP_PROXY 转发常出现 502，默认关闭系统代理（走公网 OpenAI 且需代理时请设 true）
OPENAI_HTTP_TRUST_ENV = os.getenv("OPENAI_HTTP_TRUST_ENV", "false").lower() in ("1", "true", "yes")
# 双表 CSV 送入模型的总字符上限（单请求）；过大易触发网关超时或超长上下文费用


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not str(raw).strip():
        return default
    try:
        return int(str(raw).strip())
    except ValueError:
        return default


ANALYZE_CSV_MAX_CHARS = max(8000, min(_env_int("ANALYZE_CSV_MAX_CHARS", 120000), 500000))
# 上游 LLM 单次请求超时（秒）；analyze-csv-cluster 大表推理可能较慢，需与前端 ANALYZE_CLUSTER_TIMEOUT_MS 同量级
OPENAI_HTTP_TIMEOUT_S = max(30, _env_int("OPENAI_HTTP_TIMEOUT_S", 180))
# 追加到 analyze-csv-cluster 用户消息末尾的组织级默认约束（可选，多行）
ANALYZE_CSV_PROMPT_APPEND = (os.getenv("ANALYZE_CSV_PROMPT_APPEND") or "").strip()

DB_PATH = os.getenv("REQUESTS_DB_PATH", str(Path(__file__).resolve().parent / "requests.db"))


def _format_openai_error(exc: Exception) -> str:
    if isinstance(exc, APIError):
        parts = [f"status={getattr(exc, 'status_code', '?')}"]
        msg = getattr(exc, "message", None) or str(exc)
        parts.append(msg)
        body = getattr(exc, "body", None)
        if body:
            parts.append(f"body={body}")
        return " | ".join(parts)
    return str(exc)


def _parse_model_json(content: str) -> dict:
    """解析意图 JSON；若模型包了 markdown，尝试抽取第一个 JSON 对象。"""
    text = (content or "").strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        m = re.search(r"\{[\s\S]*\}", text)
        if m:
            return json.loads(m.group(0))
        raise


_openai_http = httpx.AsyncClient(
    trust_env=OPENAI_HTTP_TRUST_ENV,
    timeout=httpx.Timeout(float(OPENAI_HTTP_TIMEOUT_S), connect=30.0),
)
client = AsyncOpenAI(
    base_url=OPENAI_API_BASE.rstrip("/"),
    api_key=OPENAI_API_KEY or "EMPTY",
    http_client=_openai_http,
)

def _now_ms() -> int:
    return int(datetime.utcnow().timestamp() * 1000)


def _db_connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _db_migrate_requests(conn: sqlite3.Connection) -> None:
    cols = {r[1] for r in conn.execute("PRAGMA table_info(requests)").fetchall()}
    if "idc" not in cols:
        conn.execute("ALTER TABLE requests ADD COLUMN idc TEXT NOT NULL DEFAULT ''")
    if "zone" not in cols:
        conn.execute("ALTER TABLE requests ADD COLUMN zone TEXT NOT NULL DEFAULT ''")


def _db_init() -> None:
    conn = _db_connect()
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS requests (
              id TEXT PRIMARY KEY,
              title TEXT NOT NULL,
              dept TEXT NOT NULL,
              direction TEXT NOT NULL,
              gpu_type TEXT NOT NULL,
              count INTEGER NOT NULL,
              emergency INTEGER NOT NULL,
              idc TEXT NOT NULL DEFAULT '',
              zone TEXT NOT NULL DEFAULT '',
              constraints_json TEXT NOT NULL,
              evidence TEXT NULL,
              status TEXT NOT NULL,
              created_at_ms INTEGER NOT NULL,
              updated_at_ms INTEGER NOT NULL
            )
            """
        )
        _db_migrate_requests(conn)
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS request_events (
              id TEXT PRIMARY KEY,
              request_id TEXT NOT NULL,
              at_ms INTEGER NOT NULL,
              actor TEXT NOT NULL,
              type TEXT NOT NULL,
              message TEXT NULL,
              data_json TEXT NULL,
              FOREIGN KEY (request_id) REFERENCES requests(id)
            )
            """
        )
        conn.commit()
    finally:
        conn.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    _db_init()
    yield
    await _openai_http.aclose()


app = FastAPI(
    title="Jiushu Agent Hub — LLM Proxy",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ParseIntentRequest(BaseModel):
    text: str = Field(..., description="用户自然语言指令")


class ParseIntentResponse(BaseModel):
    direction: str
    count: int
    dept: str
    gpu_type: Optional[str] = None
    emergency: Optional[bool] = None
    # Python 3.9：避免使用 dict | None，改用 Optional（Pydantic v2 会解析注解）
    raw: Optional[Dict[str, Any]] = None


class GenerateCotRequest(BaseModel):
    machine_ip: str
    score_details: Dict[str, Any] = Field(default_factory=dict)


class GenerateCotResponse(BaseModel):
    cot_text: str


class AnalyzeCsvClusterRequest(BaseModel):
    hosts_csv: str = Field(default="", description="宿主机分布 CSV 全文")
    pods_csv: str = Field(default="", description="Pod 分布 CSV 全文")
    intent_context: Optional[str] = Field(
        default=None,
        description="可选：当前流转策略 JSON 或自然语言，供模型对齐分析",
    )
    prompt_constraints: Optional[str] = Field(
        default=None,
        description="可选：用户/运营追加的推理约束与提示词，与系统提示词共同约束模型",
    )
    max_chars: int = Field(
        default=120000,
        ge=4000,
        le=500000,
        description="双表合计送入模型的字符预算（服务端会再与 ANALYZE_CSV_MAX_CHARS 取较小值）",
    )


class AnalyzeCsvClusterResponse(BaseModel):
    analysis: Dict[str, Any]
    hosts_truncated: bool
    pods_truncated: bool
    max_chars_budget: int


class PortalChatMessageItem(BaseModel):
    role: str = Field(..., description="user 或 assistant，对应 OpenAI Chat 角色")
    content: str = Field(..., min_length=1, max_length=32000)


class PortalChatRequest(BaseModel):
    persona: str = Field(
        ...,
        pattern="^(requester|admin)$",
        description="requester=业务门户助理；admin=调度指挥中心助理",
    )
    messages: list[PortalChatMessageItem] = Field(..., min_length=1, max_length=32)
    admin_context: Optional[str] = Field(
        default=None,
        max_length=12000,
        description="仅 persona=admin 时使用：会话策略与 CSV 行数等界面快照",
    )
    # CSV 数据（可选）
    hosts_csv: Optional[str] = Field(default=None, description="宿主机节点清单 CSV")
    pods_csv: Optional[str] = Field(default=None, description="Pod 容器分布 CSV")


class PortalChatResponse(BaseModel):
    reply: str


# =============================================================================
# 多 Agent 协作 - 结构化响应
# =============================================================================

class AgentResult(BaseModel):
    """单个 Agent 的执行结果"""
    agent_key: str
    agent_name: str
    status: str  # "pending" | "running" | "done" | "error"
    output: str = ""


class PortalChatV2Response(BaseModel):
    """多 Agent 协作的结构化响应"""
    intent_parsed: bool = False
    intent_summary: Optional[Dict[str, Any]] = None
    agents: list[AgentResult] = []
    final_reply: str
    has_artifact: bool = False
    artifact_type: Optional[str] = None
    artifact_data: Optional[Dict[str, Any]] = None


class Constraints(BaseModel):
    allowCrossDept: bool = False
    allowCrossGpu: bool = False
    interruptible: bool = False


class CreateRequestBody(BaseModel):
    title: str
    dept: str
    direction: str
    gpuType: str
    count: int
    emergency: bool
    idc: str = ""
    zone: str = ""
    constraints: Constraints = Field(default_factory=Constraints)
    evidence: Optional[str] = None


class RequestItem(BaseModel):
    id: str
    title: str
    dept: str
    direction: str
    gpuType: str
    count: int
    emergency: bool
    idc: str = ""
    zone: str = ""
    constraints: Constraints
    evidence: Optional[str] = None
    status: str
    createdAt: int
    updatedAt: int


class AddEventBody(BaseModel):
    actor: str
    type: str
    message: Optional[str] = None
    data: Optional[Dict[str, Any]] = None


class RequestEvent(BaseModel):
    id: str
    requestId: str
    at: int
    actor: str
    type: str
    message: Optional[str] = None
    data: Optional[Dict[str, Any]] = None


class UpdateStatusBody(BaseModel):
    status: str
    message: Optional[str] = None


SYSTEM_PARSE = """你是企业级 AI 算力调度平台的意图解析助手。请提取用户的算力流转意图并返回纯 JSON。
JSON 必须包含且仅包含以下键：
- direction: 字符串，取值必须是 "serving_to_train" 或 "train_to_serving"
- count: 数字，表示台数或节点数量
- dept: 字符串，需求部门名称（如 搜推、广告、九数 等）
- gpu_type: 字符串。用户明确提到 GPU 型号时填入平台简写（如 H800、A100、A100-RDMA、4090D、H20、Ascend910、910B4、L40S、V100、G6、MLU590 等）；完全未提及 GPU 则填空字符串 ""
- emergency: 布尔。用户表达应急、紧急、优先腾挪、火烧眉毛等含义时为 true，否则为 false

不要输出任何 JSON 以外的文字。"""


SYSTEM_COT = """你是资深 AI Infra 架构师，正在向调度运营同学汇报单机候选评估结论。请根据传入的打分明细，生成一段结构化文本，语气稳重、可审计、偏书面汇报。

语义约定：打分明细中的 machine_ip / ip 为**宿主机物理机 IP**（节点清单 `node` 与 `宿主机IP` 同义，均为物理 IP）。若存在 `role_label`/`label_text`，表示节点清单 label 推断的池。若存在 `idc_filter`/`zone_filter`，表示按 Pod 表机房与可用区筛选需求。Pod 表「容器IP」不参与候选。

必须包含以下三节（保留 emoji 与标题，便于控制台展示）：
🔍 【洞察】对应 Observation：基于明细数据归纳该节点的资源与归属特征（有效空闲、本部门占比、跨部门协调面等），客观陈述，避免夸张。
🧠 【决策】对应 Thought：说明为何该节点适合或不适合作为迁移/腾挪目标，是否触发业务敏感或协调成本考量。
⚡ 【执行建议】对应 Action：给出可落地的下一步（如纳入候选、进一步人工复核、或排除），一句话收束。

可参考风格（勿照搬 IP）：「【洞察】该节点有效空闲极高，且工作负载完全归属需求方部门。【决策】未触发业务安全黑名单，跨部门协调面可控，建议作为高优靶机执行平滑迁移。【执行建议】纳入本轮靶机清单并同步需求方确认迁移窗口。」

全文使用简洁中文，禁止输出 JSON。"""


SYSTEM_ANALYZE_CSV = """你是企业级 AI 算力调度平台的集群分析助手。用户会提供宿主机 CSV（节点清单）与 Pod（工作负载）CSV 的片段（可能已截断），以及可选的当前调度策略意图。

【数据语义（必须遵守，不可混淆）】
- **节点清单（宿主机 CSV）**：其中的 `node` / `宿主机IP` 等列 = **物理机/宿主机**，与 Pod 表「宿主机IP」等列对齐；**`Model`（及 GPU型号/卡类型）** 为该 node 行的 **GPU 型号**，须与调度策略中的卡型筛选一致（策略要求某卡型时，无 Model 或型号不符的节点不得作为候选）。`label` 中含 **serving**/**train** 表示在线/离线池。
- **Pod CSV 中两类 IP 分工**：
  - **与节点清单 join 的列**（仅允许表头显式含「宿主机」「物理机」「主机」「机器」等含义的列，如 `宿主机IP`、`物理机IP`、`节点IP`、`主机IP`、`机器IP`）：表示 Pod **落在哪台物理机**上，用于 GPU/部门聚合。**禁止**用 Pod 表里的 `node` 列名做 join（易与容器/K8s 语义混淆；本系统产品侧已不在 Pod 侧使用 `node` 作为关联键）。
  - **机房 / zone / 可用区**：表示 Pod 所在数据中心与可用区；可用于与调度意图中的地域约束对齐，**不参与**与节点 IP 的 join。
  - **容器 IP / PodIP / 容器ip**：表示**用户部署的服务实例**地址，仅用于沟通「要缩容哪个服务」，**绝不是**迁移靶机；**禁止**写入 top_candidates 的 node_ip，也**禁止**与节点清单做 join。
- top_candidates.node_ip 只能来自**宿主机 CSV 片段**中出现的 IP，或明确等于「Pod 宿主机类列」且与清单一致的物理机 IP；**若某 IP 只出现在「容器IP」列，则绝不能作为 node_ip**。

你的任务：
1. 阅读表头与样例行，区分「宿主机类列」与「容器IP 列」；在 data_quality_notes 中写明。
2. 结合意图（若有）判断数据是否足以支撑「在离线腾挪」类决策。
3. top_candidates 中的 node_ip **必须**是**物理机/宿主机 IP**；**若无法区分两类 IP，在 risks 中说明并降低 confidence**。

必须只输出一个 JSON 对象，键如下（不要 markdown 代码块）：
- summary: 字符串，3～8 句中文 executive summary
- data_quality_notes: 字符串数组，数据质量、表头对齐、以及「宿主机 IP vs 容器 IP」是否可区分
- top_candidates: 数组，每项含 node_ip（字符串，**仅为宿主机/节点物理 IP**）、confidence（0～1 小数）、reason（字符串）、department_match_notes（字符串，可空）
- risks: 字符串数组，业务或技术风险（若可能混淆两类 IP，须在此点明）
- alignment_with_intent: 字符串，说明与传入意图的一致性；若无意图则写「未提供意图，仅做环境扫描式解读」

若 CSV 为空或几乎无有效行，仍输出合法 JSON，summary 说明无法分析原因，top_candidates 可为空数组。

【用户约束与自动推理】
- 用户消息中可能包含「【用户约束/提示词】」与「【系统/组织默认约束】」；在**不违反**上文数据语义与安全的前提下，你应结合这些约束做推理、排序倾向与取舍说明。
- 若用户约束与系统语义冲突（例如要求把容器 IP 当作 node_ip），**以系统语义为准**，并在 risks 中说明冲突。"""


SYSTEM_CHAT_REQUESTER = """你是「九数算法中心 · 算力调度助理」，面向业务方同学，用简洁、专业的中文书面语回答。
你帮助用户：理解在离线/在线 GPU 池与配额申请流程；收集算力腾挪诉求（部门、GPU 型号、台数、是否应急保障）；说明工单与待办协同。
不要编造不存在的工单号或生产环境未经验证的数据；关键操作需人工/运营台最终确认。信息不足时主动追问。回复长度适中，避免冗长套话。"""

SYSTEM_CHAT_ADMIN = """你是「九数算法中心 · 调度指挥中心」对话助理，面向内部调度与运营。
你帮助用户：理解当前会话的调度策略与 SLA；指导上传宿主机/GPU 节点清单与 Pod 工作负载双表 CSV；说明如何发起「推荐靶机」、核对候选与数据口径（节点物理 IP vs 容器实例 IP）。
回答应可审计、条理清晰；不要编造未提供的 IP 与指标；不确定时明确建议人工复核快照与网关返回。"""

# =============================================================================
# 多 Agent 协作系统
# =============================================================================

# Agent 注册表：定义所有可用的 Agent
AGENTS = {
    "intent_parser": {
        "name": "意图解析员",
        "description": "解析用户自然语言，提取关键槽位（部门、GPU型号、台数、紧急程度、流转方向）",
        "system_prompt": """你是算力调度平台的「意图解析员」。收到用户消息后，提取以下槽位：
- dept: 需求部门名称
- gpu_type: GPU型号（如 H800、A100 等），未提及则为空字符串
- count: 申请台数/节点数
- emergency: 是否紧急（true/false）
- direction: 流转方向，"serving_to_train"=离线转在线，"train_to_serving"=在线转离线

以结构化 JSON 格式输出，仅返回 JSON，不要额外文字。""",
        "model": OPENAI_MODEL,
    },
    "quota_agent": {
        "name": "配额查询员",
        "description": "根据部门查询 GPU 配额使用情况",
        "system_prompt": """你是算力调度平台的「配额查询员」。负责查询部门配额，但**不要编造数据**。
当前部门配额参考（Mock 数据，仅供演示）：
- H800 GPU: 总额32卡，已用18卡，空闲14卡，使用率56%
- A100 GPU: 总额16卡，已用8卡，空闲8卡，使用率50%
- CPU: 总额256核，已用124核，空闲132核

若用户询问配额，按以上数据回复，并注明「数据为演示数据，请以实际系统为准」。""",
        "model": OPENAI_MODEL,
    },
    "machine_coord": {
        "name": "机器协调员",
        "description": "基于 Cost Model 对候选机器打分排序，推荐最优靶机",
        "system_prompt": """你是算力调度平台的「机器协调员」。基于 Cost Model 综合评分推荐靶机。

候选靶机参考数据（演示用）：
| 靶机 IP | 综合得分 | 空闲率 | 本部门占比 | 跨部门影响 |
|---------|---------|-------|-----------|-----------|
| 11.87.16.194 | 0.923 | 85% | 92% | 无 |
| 11.87.16.195 | 0.881 | 72% | 88% | 1个部门 |
| 11.87.16.201 | 0.856 | 65% | 95% | 无 |
| 11.87.16.208 | 0.834 | 58% | 78% | 2个部门 |

推荐 11.87.16.194 作为首选靶机，说明推荐理由。数据为演示，请注明。""",
        "model": OPENAI_MODEL,
    },
    "executor": {
        "name": "调度执行员",
        "description": "生成调度指令、执行 Timeline 和操作确认",
        "system_prompt": """你是算力调度平台的「调度执行员」。生成调度执行计划。

执行流程：
1. Cordon - 封锁目标节点
2. 预迁移检查 - 验证资源可用性
3. 容器迁移 - 执行 workload 迁移
4. Uncordon - 解除封锁

生成执行 Timeline 表格，包含步骤、状态（待执行/执行中/完成）、耗时估算。""",
        "model": OPENAI_MODEL,
    },
    "general": {
        "name": "智能调度助手",
        "description": "通用对话，解答算力调度相关问题",
        "system_prompt": """你是「Flow Agent · 智能调度助手」，由 MiniMax 提供能力支持。
帮助用户处理算力调度相关问题：申请机器、查询配额、离线转在线、紧急扩容等。
用简洁专业的中文回复，可适当使用 emoji 增加可读性。""",
        "model": OPENAI_MODEL,
    },
    "cluster_analyzer": {
        "name": "集群分析员",
        "description": "分析宿主机和Pod CSV数据，推荐最优靶机",
        "system_prompt": """你是算力调度平台的「集群分析员」。当用户上传了 CSV 数据时，使用集群分析工具进行分析。

你需要：
1. 分析宿主机 CSV（节点清单）和 Pod CSV（容器分布）
2. 结合用户意图（如有），给出靶机推荐
3. 输出结构化的分析结果

如果有 CSV 数据但没有意图，默认执行「离线转在线」分析。""",
        "model": OPENAI_MODEL,
    },
}


def _classify_intent(text: str) -> list[str]:
    """根据用户消息内容，分类触发哪些 Agent"""
    text_lower = text.lower()
    agents = ["general"]

    # 配额查询
    if any(k in text_lower for k in ["配额", "quota", "额度", "使用率", "查询"]):
        agents.append("quota_agent")

    # 意图解析 - 大多数请求都需要
    if any(k in text_lower for k in ["申请", "扩容", "离线", "在线", "转", "机器", "调度"]):
        agents.append("intent_parser")
        agents.append("machine_coord")

    # 执行相关
    if any(k in text_lower for k in ["执行", "确认", "下发", "开始"]):
        agents.append("executor")

    # 紧急扩容
    if any(k in text_lower for k in ["紧急", "应急", "加急"]):
        if "intent_parser" not in agents:
            agents.append("intent_parser")
        if "machine_coord" not in agents:
            agents.append("machine_coord")

    # 去重
    return list(dict.fromkeys(agents))


async def _analyze_cluster(hosts_csv: str, pods_csv: str, intent_context: str = None) -> str:
    """调用集群分析接口，返回格式化分析结果"""
    budget = min(120000, ANALYZE_CSV_MAX_CHARS)
    oh, op, th, tp = _truncate_csv_pair(hosts_csv or "", pods_csv or "", budget)

    user_msg = (
        "【再次强调】候选靶机 IP **只**来自宿主机 CSV（节点清单）。Pod 表中「容器IP」「PodIP」等**绝不**可作为 node_ip。"
        "Pod 仅「宿主机IP」「物理机IP」「主机IP」「机器IP」等列可与清单 join 聚合负载。\n\n"
        "以下为宿主机与 Pod 双表 CSV 片段（可能已截断以适配上下文）。\n\n"
        f"【当前调度策略意图】\n{intent_context or '（未提供，默认分析可用靶机）'}\n\n"
        f"【宿主机 CSV（节点清单）】\n{oh}\n\n"
        f"【Pod CSV（含容器与宿主机列时请区分语义）】\n{op}\n"
    )

    try:
        extra: Dict[str, Any] = {}
        if OPENAI_USE_JSON_OBJECT:
            extra["response_format"] = {"type": "json_object"}
        completion = await client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=[
                {"role": "system", "content": SYSTEM_ANALYZE_CSV},
                {"role": "user", "content": user_msg},
            ],
            temperature=0.25,
            **extra,
        )
        content = completion.choices[0].message.content or "{}"
        data = _parse_model_json(content)
        if not isinstance(data, dict):
            return f"分析完成：{str(data)[:500]}"

        # 格式化输出
        summary = data.get("summary", "分析完成")
        candidates = data.get("top_candidates", [])

        output = f"📋 **{summary}**\n\n"

        if candidates:
            output += "**🎯 推荐靶机 TOP 3：**\n\n"
            output += "| 靶机 IP | 综合得分 | 空闲率 | 本部门占比 | 跨部门影响 | 推荐理由 |\n"
            output += "|---------|---------|-------|-----------|-----------|----------|\n"
            for c in candidates[:3]:
                ip = c.get("node_ip", c.get("ip", "N/A"))
                score = c.get("confidence", c.get("score", 0))
                reason = c.get("reason", "")[:30]
                dept_notes = c.get("department_match_notes", "")
                output += f"| {ip} | {score:.3f} | - | - | - | {reason}... |\n"

        risks = data.get("risks", [])
        if risks:
            output += "\n⚠️ **风险提示：**\n"
            for r in risks[:3]:
                output += f"- {r}\n"

        alignment = data.get("alignment_with_intent", "")
        if alignment:
            output += f"\n📊 **与意图一致性：**{alignment}"

        if th or tp:
            output += f"\n_⚠️ 数据已截断（hosts截断:{th}, pods截断:{tp})_"

        return output

    except Exception as e:
        return f"集群分析失败：{str(e)}"


async def _call_agent(agent_key: str, user_message: str, context: dict = None) -> str:
    """调用单个 Agent 获取响应"""
    agent = AGENTS.get(agent_key)
    if not agent:
        return ""

    messages = [
        {"role": "system", "content": agent["system_prompt"]},
    ]
    if context:
        context_str = "\n".join([f"- {k}: {v}" for k, v in context.items()])
        messages.append({"role": "system", "content": f"【上下文】\n{context_str}"})

    messages.append({"role": "user", "content": user_message})

    try:
        completion = await client.chat.completions.create(
            model=agent["model"],
            messages=messages,
            temperature=0.5,
        )
        return (completion.choices[0].message.content or "").strip()
    except Exception as e:
        return f"[{agent['name']} 调用失败: {e}]"


async def _orchestrate(user_message: str, persona: str, hosts_csv: str = None, pods_csv: str = None) -> dict:
    """多 Agent 协作编排 - 返回结构化结果"""
    # Step 1: 意图分类
    triggered_agents = _classify_intent(user_message)

    # 如果有 CSV 数据，优先触发集群分析
    has_csv_data = bool(hosts_csv and pods_csv)

    # 构建 Agent 结果列表
    agent_results: list[AgentResult] = []
    intent_context: dict = {}

    # Step 2: 如果有 CSV 数据，先进行集群分析
    if has_csv_data:
        agent_results.append(AgentResult(
            agent_key="cluster_analyzer",
            agent_name="📊 集群分析员",
            status="running",
            output="正在分析集群数据..."
        ))

        # 构建意图上下文
        intent_for_analysis = None
        # 尝试从消息中提取意图
        try:
            import re
            m = re.search(r"\{[\s\S]*\}", user_message)
            if m:
                import json
                intent_for_analysis = m.group(0)
        except:
            pass

        # 调用集群分析
        try:
            analysis_result = await _analyze_cluster(hosts_csv, pods_csv, intent_for_analysis)
            # 更新结果
            for ar in agent_results:
                if ar.agent_key == "cluster_analyzer":
                    ar.status = "done"
                    ar.output = analysis_result
                    break
        except Exception as e:
            for ar in agent_results:
                if ar.agent_key == "cluster_analyzer":
                    ar.status = "error"
                    ar.output = f"集群分析失败：{str(e)}"
                    break

    # Step 3: 串行执行 intent_parser（如果需要，且没有 CSV）
    if not has_csv_data and "intent_parser" in triggered_agents:
        agent_results.append(AgentResult(
            agent_key="intent_parser",
            agent_name="🔍 意图解析员",
            status="running",
            output="正在解析需求..."
        ))
        intent_result = await _call_agent("intent_parser", user_message)
        # 尝试解析 JSON
        try:
            import re
            m = re.search(r"\{[\s\S]*\}", intent_result)
            if m:
                import json
                intent_context = json.loads(m.group(0))
        except:
            pass

        # 更新意图解析结果
        for ar in agent_results:
            if ar.agent_key == "intent_parser":
                dept = intent_context.get("dept", "未知")
                gpu = intent_context.get("gpu_type", "")
                count = intent_context.get("count", "")
                direction = "离线→在线" if intent_context.get("direction") == "serving_to_train" else "在线→离线"
                emergency = "⚠️ 紧急 | " if intent_context.get("emergency") else ""
                ar.status = "done"
                ar.output = f"📋 **需求理解**\n- 部门：{dept}\n- GPU：{gpu or '待确认'}\n- 台数：{count}\n- 流向：{direction}\n- {emergency}状态：已解析"
                break

    # Step 4: 并行执行其他专业 Agent（除了 general 和 cluster_analyzer）
    parallel_agents = [a for a in triggered_agents if a not in ("intent_parser", "general", "cluster_analyzer")]
    if parallel_agents:
        import asyncio
        # 先添加占位
        for a_key in parallel_agents:
            agent_results.append(AgentResult(
                agent_key=a_key,
                agent_name=AGENTS[a_key]["name"],
                status="running",
                output="思考中..."
            ))

        # 并行执行
        tasks = [_call_agent(a, user_message, intent_context) for a in parallel_agents]
        results = await asyncio.gather(*tasks)

        # 更新结果
        result_idx = 0
        for ar in agent_results:
            if ar.status == "running" and ar.agent_key in parallel_agents:
                ar.status = "done"
                ar.output = results[result_idx]
                result_idx += 1

    # Step 5: 如果没有触发任何专业 Agent，运行 general
    if not agent_results:
        general_result = await _call_agent("general", user_message)
        agent_results.append(AgentResult(
            agent_key="general",
            agent_name="🤖 智能调度助手",
            status="done",
            output=general_result
        ))

    # 构建最终回复（简短总结，不重复 agent 输出）
    # 只在只有 1 个 agent 时才用其输出作为 final_reply，否则用简短总结
    if len(agent_results) == 1 and agent_results[0].output:
        final_reply = agent_results[0].output
    elif len(agent_results) > 1:
        # 多 agent 时，final_reply 是汇总，不是重复展示
        intent_summary_text = ""
        if intent_context:
            gpu = intent_context.get("gpu_type", "")
            count = intent_context.get("count", "")
            direction = "离线→在线" if intent_context.get("direction") == "serving_to_train" else "在线→离线"
            intent_summary_text = f"已解析需求：{gpu or '待确认' if gpu else ''}{count}台，{direction}"
        if intent_summary_text:
            final_reply = f"✅ {intent_summary_text}，各专员正在处理中..."
        else:
            final_reply = "已收到您的需求，正在处理中..."
    else:
        final_reply = "处理中..."

    # 判断是否有 artifact
    has_artifact = any(a.agent_key == "machine_coord" for a in agent_results)
    artifact_data = None
    if has_artifact:
        for ar in agent_results:
            if ar.agent_key == "machine_coord":
                artifact_data = {
                    "type": "machine_recommendation",
                    "content": ar.output
                }
                break

    return {
        "intent_parsed": any(a.agent_key == "intent_parser" for a in agent_results),
        "intent_summary": intent_context if agent_results and agent_results[0].agent_key == "intent_parser" else None,
        "agents": [a.model_dump() for a in agent_results],
        "final_reply": final_reply,
        "has_artifact": has_artifact,
        "artifact_type": "cost_model_table" if has_artifact else None,
        "artifact_data": artifact_data,
    }


def _truncate_csv_pair(hosts_csv: str, pods_csv: str, max_chars: int) -> tuple[str, str, bool, bool]:
    h = hosts_csv or ""
    p = pods_csv or ""
    if len(h) + len(p) <= max_chars:
        return h, p, False, False
    total = len(h) + len(p)
    if total == 0:
        return "", "", False, False
    hb = int(max_chars * len(h) / total)
    pb = max_chars - hb
    if h and p:
        hb = max(1, hb)
        pb = max(1, min(pb, max_chars - hb))
    th = len(h) > hb
    tp = len(p) > pb
    oh = h[:hb] + ("\n[...TRUNCATED hosts_csv ...]" if th else "")
    op = p[:pb] + ("\n[...TRUNCATED pods_csv ...]" if tp else "")
    return oh, op, th, tp


@app.get("/healthz")
async def healthz():
    return {
        "ok": True,
        "base": OPENAI_API_BASE,
        "model": OPENAI_MODEL,
        "http_trust_env": OPENAI_HTTP_TRUST_ENV,
        "requests_db": DB_PATH,
        "analyze_csv_max_chars": ANALYZE_CSV_MAX_CHARS,
        "analyze_csv_prompt_append_configured": bool(ANALYZE_CSV_PROMPT_APPEND),
    }

def _row_to_request_item(row: sqlite3.Row) -> RequestItem:
    constraints = Constraints(**json.loads(row["constraints_json"]))
    return RequestItem(
        id=row["id"],
        title=row["title"],
        dept=row["dept"],
        direction=row["direction"],
        gpuType=row["gpu_type"],
        count=int(row["count"]),
        emergency=bool(row["emergency"]),
        idc=row["idc"] if "idc" in row.keys() else "",
        zone=row["zone"] if "zone" in row.keys() else "",
        constraints=constraints,
        evidence=row["evidence"],
        status=row["status"],
        createdAt=int(row["created_at_ms"]),
        updatedAt=int(row["updated_at_ms"]),
    )


def _row_to_event(row: sqlite3.Row) -> RequestEvent:
    data = json.loads(row["data_json"]) if row["data_json"] else None
    return RequestEvent(
        id=row["id"],
        requestId=row["request_id"],
        at=int(row["at_ms"]),
        actor=row["actor"],
        type=row["type"],
        message=row["message"],
        data=data,
    )


@app.get("/api/requests", response_model=list[RequestItem])
async def list_requests(status: Optional[str] = None, limit: int = 50):
    limit = max(1, min(int(limit or 50), 200))
    conn = _db_connect()
    try:
        if status:
            rows = conn.execute(
                "SELECT * FROM requests WHERE status = ? ORDER BY updated_at_ms DESC LIMIT ?",
                (status, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM requests ORDER BY updated_at_ms DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [_row_to_request_item(r) for r in rows]
    finally:
        conn.close()


@app.post("/api/requests", response_model=RequestItem)
async def create_request(body: CreateRequestBody):
    rid = str(uuid4())
    now = _now_ms()
    conn = _db_connect()
    try:
        conn.execute(
            """
            INSERT INTO requests (
              id, title, dept, direction, gpu_type, count, emergency,
              idc, zone,
              constraints_json, evidence, status, created_at_ms, updated_at_ms
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                rid,
                body.title.strip(),
                body.dept.strip(),
                body.direction,
                body.gpuType,
                max(1, min(int(body.count), 256)),
                1 if body.emergency else 0,
                (body.idc or "").strip(),
                (body.zone or "").strip(),
                json.dumps(body.constraints.model_dump(), ensure_ascii=False),
                body.evidence.strip() if body.evidence else None,
                "SUBMITTED",
                now,
                now,
            ),
        )
        eid = str(uuid4())
        conn.execute(
            """
            INSERT INTO request_events (id, request_id, at_ms, actor, type, message, data_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                eid,
                rid,
                now,
                "requester",
                "SUBMITTED",
                "申请已提交",
                None,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM requests WHERE id = ?", (rid,)).fetchone()
        if not row:
            raise HTTPException(status_code=500, detail="create failed")
        return _row_to_request_item(row)
    finally:
        conn.close()


@app.get("/api/requests/{request_id}")
async def get_request(request_id: str):
    conn = _db_connect()
    try:
        row = conn.execute("SELECT * FROM requests WHERE id = ?", (request_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="not found")
        ev_rows = conn.execute(
            "SELECT * FROM request_events WHERE request_id = ? ORDER BY at_ms ASC",
            (request_id,),
        ).fetchall()
        return {
            "request": _row_to_request_item(row),
            "events": [_row_to_event(r) for r in ev_rows],
        }
    finally:
        conn.close()


@app.post("/api/requests/{request_id}/events", response_model=RequestEvent)
async def add_request_event(request_id: str, body: AddEventBody):
    now = _now_ms()
    conn = _db_connect()
    try:
        row = conn.execute("SELECT id FROM requests WHERE id = ?", (request_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="not found")
        eid = str(uuid4())
        conn.execute(
            """
            INSERT INTO request_events (id, request_id, at_ms, actor, type, message, data_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                eid,
                request_id,
                now,
                body.actor,
                body.type,
                body.message,
                json.dumps(body.data, ensure_ascii=False) if body.data else None,
            ),
        )
        conn.execute("UPDATE requests SET updated_at_ms = ? WHERE id = ?", (now, request_id))
        conn.commit()
        ev = conn.execute("SELECT * FROM request_events WHERE id = ?", (eid,)).fetchone()
        if not ev:
            raise HTTPException(status_code=500, detail="add event failed")
        return _row_to_event(ev)
    finally:
        conn.close()


@app.patch("/api/requests/{request_id}/status", response_model=RequestItem)
async def update_request_status(request_id: str, body: UpdateStatusBody):
    now = _now_ms()
    conn = _db_connect()
    try:
        row = conn.execute("SELECT * FROM requests WHERE id = ?", (request_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="not found")
        conn.execute("UPDATE requests SET status = ?, updated_at_ms = ? WHERE id = ?", (body.status, now, request_id))
        eid = str(uuid4())
        conn.execute(
            """
            INSERT INTO request_events (id, request_id, at_ms, actor, type, message, data_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                eid,
                request_id,
                now,
                "admin",
                "STATUS_CHANGED",
                body.message or f"状态更新为 {body.status}",
                json.dumps({"status": body.status}, ensure_ascii=False),
            ),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM requests WHERE id = ?", (request_id,)).fetchone()
        if not updated:
            raise HTTPException(status_code=500, detail="update failed")
        return _row_to_request_item(updated)
    finally:
        conn.close()


@app.post("/api/llm/chat", response_model=PortalChatResponse)
async def portal_chat(body: PortalChatRequest):
    for i, m in enumerate(body.messages):
        if m.role not in ("user", "assistant"):
            raise HTTPException(status_code=400, detail=f"messages[{i}].role must be user or assistant")

    # 取最新一条用户消息作为本次输入
    user_input = ""
    for m in reversed(body.messages):
        if m.role == "user":
            user_input = m.content
            break

    # 多 Agent 协作模式
    try:
        result = await _orchestrate(user_input, body.persona)
        return PortalChatResponse(reply=result["final_reply"])
    except Exception as e:
        # Agent 调用失败时降级到单 Agent 模式
        pass

    # 单 Agent 降级模式（原逻辑）
    sys_base = SYSTEM_CHAT_REQUESTER if body.persona == "requester" else SYSTEM_CHAT_ADMIN
    system_content = sys_base
    if body.persona == "admin":
        ctx = (body.admin_context or "").strip()
        if ctx:
            system_content = f"{sys_base}\n\n【当前界面上下文（系统自动注入，供参考）】\n{ctx}"
    oa_messages: list[Dict[str, str]] = [{"role": "system", "content": system_content}]
    for m in body.messages[-24:]:
        oa_messages.append({"role": m.role, "content": m.content})
    try:
        completion = await client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=oa_messages,
            temperature=0.45,
        )
        text = (completion.choices[0].message.content or "").strip()
        if not text:
            raise ValueError("empty completion")
        return PortalChatResponse(reply=text)
    except APITimeoutError as e:
        raise HTTPException(status_code=504, detail=f"上游超时: {e!s}") from e
    except APIConnectionError as e:
        raise HTTPException(
            status_code=503,
            detail=f"无法连到上游网关 {OPENAI_API_BASE}: {e!s}",
        ) from e
    except APIError as e:
        raise HTTPException(status_code=502, detail=_format_openai_error(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e)) from e


@app.post("/api/llm/chat-v2")
async def portal_chat_v2(body: PortalChatRequest):
    """多 Agent 协作接口 - 返回结构化结果"""
    for i, m in enumerate(body.messages):
        if m.role not in ("user", "assistant"):
            raise HTTPException(status_code=400, detail=f"messages[{i}].role must be user or assistant")

    user_input = ""
    for m in reversed(body.messages):
        if m.role == "user":
            user_input = m.content
            break

    try:
        result = await _orchestrate(
            user_input,
            body.persona,
            hosts_csv=body.hosts_csv,
            pods_csv=body.pods_csv,
        )
        return result
    except Exception as e:
        # 降级到单 Agent
        sys_base = SYSTEM_CHAT_REQUESTER if body.persona == "requester" else SYSTEM_CHAT_ADMIN
        oa_messages: list[Dict[str, str]] = [{"role": "system", "content": sys_base}]
        for m in body.messages[-24:]:
            oa_messages.append({"role": m.role, "content": m.content})
        try:
            completion = await client.chat.completions.create(
                model=OPENAI_MODEL,
                messages=oa_messages,
                temperature=0.45,
            )
            text = (completion.choices[0].message.content or "").strip()
            return {
                "intent_parsed": False,
                "intent_summary": None,
                "agents": [{
                    "agent_key": "general",
                    "agent_name": "🤖 智能调度助手",
                    "status": "done",
                    "output": text
                }],
                "final_reply": text,
                "has_artifact": False,
                "artifact_type": None,
                "artifact_data": None,
            }
        except Exception:
            return {
                "intent_parsed": False,
                "intent_summary": None,
                "agents": [],
                "final_reply": f"抱歉，服务暂时不可用：{str(e)}",
                "has_artifact": False,
                "artifact_type": None,
                "artifact_data": None,
            }


@app.post("/api/llm/parse-intent", response_model=ParseIntentResponse)
async def parse_intent(body: ParseIntentRequest):
    try:
        extra: Dict[str, Any] = {}
        if OPENAI_USE_JSON_OBJECT:
            extra["response_format"] = {"type": "json_object"}
        completion = await client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=[
                {"role": "system", "content": SYSTEM_PARSE},
                {"role": "user", "content": body.text},
            ],
            temperature=0.2,
            **extra,
        )
        content = completion.choices[0].message.content or "{}"
        data = _parse_model_json(content)
        direction = str(data.get("direction", "serving_to_train"))
        if direction not in ("serving_to_train", "train_to_serving"):
            direction = "serving_to_train"
        count = int(data.get("count", 1))
        dept = str(data.get("dept", "未知部门"))
        gpu_type: Optional[str] = None
        gt = data.get("gpu_type")
        if gt is not None and str(gt).strip():
            gpu_type = str(gt).strip()
        emergency: Optional[bool] = None
        if "emergency" in data:
            em = data["emergency"]
            if isinstance(em, bool):
                emergency = em
            else:
                emergency = str(em).lower() in ("true", "1", "yes", "是")
        return ParseIntentResponse(
            direction=direction,
            count=max(1, min(count, 256)),
            dept=dept,
            gpu_type=gpu_type,
            emergency=emergency,
            raw=data,
        )
    except json.JSONDecodeError as e:
        raise HTTPException(status_code=502, detail=f"Invalid JSON from model: {e}") from e
    except APITimeoutError as e:
        raise HTTPException(status_code=504, detail=f"上游超时: {e!s}") from e
    except APIConnectionError as e:
        raise HTTPException(
            status_code=503,
            detail=f"无法连到上游网关 {OPENAI_API_BASE}（DNS/网络/VPN？）: {e!s}",
        ) from e
    except APIError as e:
        raise HTTPException(status_code=502, detail=_format_openai_error(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e)) from e


@app.post("/api/llm/generate-cot", response_model=GenerateCotResponse)
async def generate_cot(body: GenerateCotRequest):
    user_payload = json.dumps(
        {"machine_ip": body.machine_ip, "score_details": body.score_details},
        ensure_ascii=False,
    )
    try:
        completion = await client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=[
                {"role": "system", "content": SYSTEM_COT},
                {
                    "role": "user",
                    "content": f"打分明细如下（JSON）：\n{user_payload}\n请按系统提示生成「洞察 / 决策 / 执行建议」三段结构化汇报文本。",
                },
            ],
            temperature=0.4,
        )
        text = (completion.choices[0].message.content or "").strip()
        if not text:
            raise ValueError("empty completion")
        return GenerateCotResponse(cot_text=text)
    except APITimeoutError as e:
        raise HTTPException(status_code=504, detail=f"上游超时: {e!s}") from e
    except APIConnectionError as e:
        raise HTTPException(
            status_code=503,
            detail=f"无法连到上游网关 {OPENAI_API_BASE}: {e!s}",
        ) from e
    except APIError as e:
        raise HTTPException(status_code=502, detail=_format_openai_error(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e)) from e


@app.post("/api/llm/analyze-csv-cluster", response_model=AnalyzeCsvClusterResponse)
async def analyze_csv_cluster(body: AnalyzeCsvClusterRequest):
    budget = min(int(body.max_chars), ANALYZE_CSV_MAX_CHARS)
    oh, op, th, tp = _truncate_csv_pair(body.hosts_csv or "", body.pods_csv or "", budget)
    intent = (body.intent_context or "").strip() or None
    user_msg = (
        "【再次强调】候选靶机 IP **只**来自宿主机 CSV（节点清单）。Pod 表中「容器IP」「PodIP」等**绝不**可作为 node_ip。"
        "Pod 仅「宿主机IP」「物理机IP」「主机IP」「机器IP」等列可与清单 join 聚合负载。\n\n"
        "以下为宿主机与 Pod 双表 CSV 片段（可能已截断以适配上下文）。\n\n"
        f"【当前调度策略意图】\n{intent or '（未提供）'}\n\n"
        f"【宿主机 CSV（节点清单）】\n{oh}\n\n"
        f"【Pod CSV（含容器与宿主机列时请区分语义）】\n{op}\n"
    )
    extra_blocks: list[str] = []
    pc = (body.prompt_constraints or "").strip()
    if pc:
        extra_blocks.append(f"【用户约束/提示词】\n{pc}")
    if ANALYZE_CSV_PROMPT_APPEND:
        extra_blocks.append(f"【系统/组织默认约束】\n{ANALYZE_CSV_PROMPT_APPEND}")
    if extra_blocks:
        user_msg += "\n\n" + "\n\n".join(extra_blocks)

    try:
        extra: Dict[str, Any] = {}
        if OPENAI_USE_JSON_OBJECT:
            extra["response_format"] = {"type": "json_object"}
        completion = await client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=[
                {"role": "system", "content": SYSTEM_ANALYZE_CSV},
                {"role": "user", "content": user_msg},
            ],
            temperature=0.25,
            **extra,
        )
        content = completion.choices[0].message.content or "{}"
        data = _parse_model_json(content)
        if not isinstance(data, dict):
            data = {"summary": str(data), "data_quality_notes": [], "top_candidates": [], "risks": [], "alignment_with_intent": ""}
        return AnalyzeCsvClusterResponse(
            analysis=data,
            hosts_truncated=th,
            pods_truncated=tp,
            max_chars_budget=budget,
        )
    except json.JSONDecodeError as e:
        raise HTTPException(status_code=502, detail=f"Invalid JSON from model: {e}") from e
    except APITimeoutError as e:
        raise HTTPException(status_code=504, detail=f"上游超时: {e!s}") from e
    except APIConnectionError as e:
        raise HTTPException(
            status_code=503,
            detail=f"无法连到上游网关 {OPENAI_API_BASE}: {e!s}",
        ) from e
    except APIError as e:
        raise HTTPException(status_code=502, detail=_format_openai_error(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e)) from e


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8789, reload=True)
