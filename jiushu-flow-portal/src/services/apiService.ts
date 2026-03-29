/**
 * API 服务 — 通过 Vite 代理转发到后端 8789
 */

const BASE = import.meta.env.VITE_API_BASE ?? '';

async function throwIfBad(r: Response): Promise<never> {
  const text = await r.text();
  let msg = text || `HTTP ${r.status}`;
  try {
    const j = JSON.parse(text) as { detail?: unknown };
    if (j.detail != null) {
      msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
    }
  } catch { /* 非 JSON 沿用原文 */ }
  throw new Error(msg);
}

/* ─────────────── 对话 ─────────────── */

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  persona: 'requester' | 'admin';
  messages: ChatMessage[];
  admin_context?: string;
  /** CSV 数据 */
  hosts_csv?: string;
  pods_csv?: string;
}

export async function chat(
  request: ChatRequest,
  options?: { signal?: AbortSignal },
): Promise<{ reply: string }> {
  const r = await fetch(`${BASE}/api/llm/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      persona: request.persona,
      messages: request.messages,
      admin_context: request.admin_context?.trim() || undefined,
    }),
    signal: options?.signal,
  });
  if (!r.ok) await throwIfBad(r);
  return r.json();
}

/** 多 Agent 协作接口 - 返回结构化结果 */
export interface AgentResult {
  agent_key: string;
  agent_name: string;
  status: 'pending' | 'running' | 'done' | 'error';
  output: string;
}

export interface ChatV2Result {
  intent_parsed: boolean;
  intent_summary: Record<string, unknown> | null;
  agents: AgentResult[];
  final_reply: string;
  has_artifact: boolean;
  artifact_type: string | null;
  artifact_data: Record<string, unknown> | null;
}

export async function chatV2(
  request: ChatRequest,
  options?: { signal?: AbortSignal },
): Promise<ChatV2Result> {
  const r = await fetch(`${BASE}/api/llm/chat-v2`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      persona: request.persona,
      messages: request.messages,
      admin_context: request.admin_context?.trim() || undefined,
      hosts_csv: request.hosts_csv || undefined,
      pods_csv: request.pods_csv || undefined,
    }),
    signal: options?.signal,
  });
  if (!r.ok) await throwIfBad(r);
  return r.json();
}

/* ─────────────── 意图解析 ─────────────── */

export type ParseIntentResult = {
  direction: 'serving_to_train' | 'train_to_serving';
  count: number;
  dept: string;
  gpu_type?: string | null;
  emergency?: boolean | null;
  raw?: Record<string, unknown>;
};

export async function parseIntent(
  text: string,
  options?: { signal?: AbortSignal },
): Promise<ParseIntentResult> {
  const r = await fetch(`${BASE}/api/llm/parse-intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal: options?.signal,
  });
  if (!r.ok) await throwIfBad(r);
  return r.json();
}

/* ─────────────── CoT 生成 ─────────────── */

export async function generateCot(
  machineIp: string,
  scoreDetails: Record<string, unknown>,
  options?: { signal?: AbortSignal },
): Promise<string> {
  const r = await fetch(`${BASE}/api/llm/generate-cot`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ machine_ip: machineIp, score_details: scoreDetails }),
    signal: options?.signal,
  });
  if (!r.ok) await throwIfBad(r);
  const data = (await r.json()) as { cot_text: string };
  return data.cot_text;
}

/* ─────────────── CSV 集群分析 ─────────────── */

export type AnalyzeCsvClusterResult = {
  analysis: Record<string, unknown>;
  hosts_truncated: boolean;
  pods_truncated: boolean;
  max_chars_budget: number;
};

export async function analyzeClusterCsv(
  body: {
    hosts_csv: string;
    pods_csv: string;
    intent_context?: string | null;
    prompt_constraints?: string | null;
    max_chars?: number;
  },
  options?: { signal?: AbortSignal },
): Promise<AnalyzeCsvClusterResult> {
  const r = await fetch(`${BASE}/api/llm/analyze-csv-cluster`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      hosts_csv: body.hosts_csv,
      pods_csv: body.pods_csv,
      intent_context: body.intent_context ?? undefined,
      prompt_constraints: body.prompt_constraints?.trim() || undefined,
      max_chars: body.max_chars,
    }),
    signal: options?.signal,
  });
  if (!r.ok) await throwIfBad(r);
  return r.json();
}
