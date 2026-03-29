import type { PortalChatTurn } from '@/lib/chatTranscript';

const BASE = import.meta.env.VITE_API_BASE ?? '';

async function throwIfBad(r: Response): Promise<never> {
  const text = await r.text();
  let msg = text || `HTTP ${r.status}`;
  try {
    const j = JSON.parse(text) as { detail?: unknown };
    if (j.detail != null) {
      msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
    }
  } catch {
    // 非 JSON 时沿用原文
  }
  throw new Error(msg);
}

export type ParseIntentResult = {
  direction: 'serving_to_train' | 'train_to_serving';
  count: number;
  dept: string;
  gpu_type?: string | null;
  emergency?: boolean | null;
  raw?: Record<string, unknown>;
};

export async function portalChat(
  body: {
    persona: 'requester' | 'admin';
    messages: PortalChatTurn[];
    admin_context?: string | null;
  },
  options?: { signal?: AbortSignal },
): Promise<{ reply: string }> {
  const r = await fetch(`${BASE}/api/llm/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      persona: body.persona,
      messages: body.messages,
      admin_context: body.admin_context?.trim() || undefined,
    }),
    signal: options?.signal,
  });
  if (!r.ok) await throwIfBad(r);
  return r.json();
}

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
    /** 可选：对模型的额外推理约束/提示词（与后端系统提示共同生效） */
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
