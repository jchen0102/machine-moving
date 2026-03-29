import { readLocalJson, writeLocalJson } from '@/lib/storage';
import type { CotCandidateRow, Message } from '@/chat/messageTypes';

export type AdminTicketShellPersist = {
  artifactMode: 'summary' | 'recommendation';
  artifactCandidates: CotCandidateRow[] | null;
  clusterAgentSummary: string | null;
  fileChips: { id: string; name: string; hint?: string }[];
};

/** 调度台 · 各工单画布状态（推荐视图、集群摘要、附件 chips） */
export const ADMIN_TICKET_SHELL_KEY = 'jiushu-agent-hub.admin.ticketShell.v1';

export function loadAdminTicketShellMap(): Record<string, AdminTicketShellPersist> {
  const raw = readLocalJson<Record<string, AdminTicketShellPersist>>(ADMIN_TICKET_SHELL_KEY);
  return raw && typeof raw === 'object' ? raw : {};
}

export function saveAdminTicketShellMap(map: Record<string, AdminTicketShellPersist>): void {
  writeLocalJson(ADMIN_TICKET_SHELL_KEY, map);
}

/** 业务门户 · 单会话对话持久化 */
export const CHAT_REQUESTER_KEY = 'jiushu-agent-hub.chat.requester.v1';

/** 调度台 · 按会话 ID 分桶持久化 */
export const CHAT_ADMIN_SESSIONS_KEY = 'jiushu-agent-hub.chat.admin.sessions.v1';

export function loadRequesterMessages(fallback: Message[]): Message[] {
  const raw = readLocalJson<Message[]>(CHAT_REQUESTER_KEY);
  if (raw && Array.isArray(raw) && raw.length > 0) return raw;
  return fallback;
}

export function saveRequesterMessages(messages: Message[]): void {
  writeLocalJson(CHAT_REQUESTER_KEY, messages);
}

export function loadAdminSessionMap(): Record<string, Message[]> {
  const raw = readLocalJson<Record<string, Message[]>>(CHAT_ADMIN_SESSIONS_KEY);
  return raw && typeof raw === 'object' ? raw : {};
}

export function saveAdminSessionMap(map: Record<string, Message[]>): void {
  writeLocalJson(CHAT_ADMIN_SESSIONS_KEY, map);
}
