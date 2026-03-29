const BASE = import.meta.env.VITE_API_BASE ?? '';

async function throwIfBad(r: Response): Promise<never> {
  const text = await r.text();
  let msg = text || `HTTP ${r.status}`;
  try {
    const j = JSON.parse(text) as { detail?: unknown };
    if (j.detail != null) msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
  } catch {
    // ignore
  }
  throw new Error(msg);
}

export type RequestStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'NEED_INFO'
  | 'TRIAGED'
  | 'PLAN_READY'
  | 'APPROVED'
  | 'EXECUTING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CANCELLED';

/** 界面展示用中文（与后端 SQLite `requests.status` 英文键一致） */
export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  DRAFT: '草稿',
  SUBMITTED: '已提交',
  NEED_INFO: '待补充',
  TRIAGED: '已分诊',
  PLAN_READY: '方案就绪',
  APPROVED: '已批准',
  EXECUTING: '执行中',
  SUCCEEDED: '已完成',
  FAILED: '失败',
  CANCELLED: '已取消',
};

/** 工单主路径（业务创建 → 调度处理 → 执行闭环）；与 §3 腾挪任务状态机不同，见设计文档 §12.1 */
export const REQUEST_MAIN_FLOW: RequestStatus[] = [
  'SUBMITTED',
  'TRIAGED',
  'PLAN_READY',
  'APPROVED',
  'EXECUTING',
  'SUCCEEDED',
];

export function isTerminalRequestStatus(s: RequestStatus): boolean {
  return s === 'SUCCEEDED' || s === 'FAILED' || s === 'CANCELLED';
}

export type RequestItem = {
  id: string;
  title: string;
  dept: string;
  direction: 'serving_to_train' | 'train_to_serving';
  gpuType: string;
  /** 预期机房（业务申请侧自由文本；管理员工作台可按 Pod 表再对齐） */
  idc?: string;
  zone?: string;
  count: number;
  emergency: boolean;
  constraints: {
    allowCrossDept: boolean;
    allowCrossGpu: boolean;
    interruptible: boolean;
  };
  evidence?: string;
  status: RequestStatus;
  createdAt: number;
  updatedAt: number;
};

export type RequestEvent = {
  id: string;
  requestId: string;
  at: number;
  actor: 'requester' | 'admin' | 'system';
  type: string;
  message?: string;
  data?: Record<string, unknown>;
};

export async function listRequests(params?: {
  status?: RequestStatus;
  limit?: number;
}): Promise<RequestItem[]> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.limit) qs.set('limit', String(params.limit));
  const r = await fetch(`${BASE}/api/requests?${qs.toString()}`);
  if (!r.ok) await throwIfBad(r);
  return r.json();
}

export async function getRequest(id: string): Promise<{ request: RequestItem; events: RequestEvent[] }> {
  const r = await fetch(`${BASE}/api/requests/${encodeURIComponent(id)}`);
  if (!r.ok) await throwIfBad(r);
  return r.json();
}

export async function createRequest(body: Omit<RequestItem, 'id' | 'status' | 'createdAt' | 'updatedAt'>): Promise<RequestItem> {
  const r = await fetch(`${BASE}/api/requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) await throwIfBad(r);
  return r.json();
}

export async function updateRequestStatus(
  id: string,
  body: { status: RequestStatus; message?: string },
): Promise<RequestItem> {
  const r = await fetch(`${BASE}/api/requests/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) await throwIfBad(r);
  return r.json();
}

export async function addRequestEvent(
  id: string,
  body: { actor: RequestEvent['actor']; type: string; message?: string; data?: Record<string, unknown> },
): Promise<RequestEvent> {
  const r = await fetch(`${BASE}/api/requests/${encodeURIComponent(id)}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) await throwIfBad(r);
  return r.json();
}

