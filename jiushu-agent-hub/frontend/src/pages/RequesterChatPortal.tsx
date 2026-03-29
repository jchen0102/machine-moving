import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { newId, type Message, type RequestCardMessage, type RequestCardPayload } from '@/chat/messageTypes';
import { ChatInput } from '@/components/chat/ChatInput';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { parseIntent, portalChat, type ParseIntentResult } from '@/lib/api';
import { messagesToPortalTranscript } from '@/lib/chatTranscript';
import { normalizeGpuTypeFromIntent } from '@/lib/intentFlow';
import { RequesterTicketsSidebar } from '@/components/RequesterTicketsSidebar';
import { createRequest, getRequest, listRequests, REQUEST_STATUS_LABEL, type RequestItem } from '@/lib/requestsApi';
import {
  loadRequesterSessionsMap,
  saveRequesterSessionsMap,
  MOCK_SESSION_TS001,
  MOCK_SESSION_TS002,
  SESSION_COMPOSE_ID,
  ensureRemoteTicketSession,
  resetComposeSession,
  type RequesterSession,
} from '@/lib/requesterSessions';

const PLACEHOLDER_GPU = '（请与助理确认型号）';

function intentCardWorthy(p: ParseIntentResult): boolean {
  const d = (p.dept || '').trim();
  if (!d || d === '未知部门') return false;
  return Number(p.count) >= 1;
}

function buildRequestCardFromIntent(parsed: ParseIntentResult, userNl: string): RequestCardPayload {
  const rawGpu = normalizeGpuTypeFromIntent(parsed.gpu_type ?? undefined);
  return {
    title: parsed.emergency ? '应急算力流转 · 需求确认' : '算力流转 · 需求确认',
    dept: (parsed.dept || '').trim(),
    direction: parsed.direction,
    gpuType: rawGpu || PLACEHOLDER_GPU,
    count: parsed.count,
    emergency: !!parsed.emergency,
    evidence: userNl.trim(),
  };
}

function isMockSessionId(id: string): boolean {
  return id.startsWith('mock:') || id === SESSION_COMPOSE_ID;
}

export function RequesterChatPortal() {
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [sessionsById, setSessionsById] = useState<Record<string, RequesterSession>>(() => loadRequesterSessionsMap());
  const [activeSessionId, setActiveSessionId] = useState<string>(SESSION_COMPOSE_ID);

  const [requestDetail, setRequestDetail] = useState<Awaited<ReturnType<typeof getRequest>> | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const detailRequestId = useMemo(() => {
    if (!activeSessionId || isMockSessionId(activeSessionId)) return null;
    return requests.some((r) => r.id === activeSessionId) ? activeSessionId : null;
  }, [activeSessionId, requests]);

  const loadRequests = useCallback(async () => {
    setRequestsLoading(true);
    try {
      const list = await listRequests({ limit: 100 });
      setRequests(list);
    } catch {
      setRequests([]);
    } finally {
      setRequestsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    saveRequesterSessionsMap(sessionsById);
  }, [sessionsById]);

  useEffect(() => {
    if (!detailRequestId) {
      setRequestDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    void getRequest(detailRequestId)
      .then((data) => {
        if (!cancelled) setRequestDetail(data);
      })
      .catch(() => {
        if (!cancelled) setRequestDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [detailRequestId]);

  useEffect(() => {
    setSessionsById((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const r of requests) {
        if (!next[r.id]) {
          next[r.id] = ensureRemoteTicketSession(r);
          changed = true;
        } else {
          const st = REQUEST_STATUS_LABEL[r.status];
          if (next[r.id].title !== r.title || next[r.id].status !== st) {
            next[r.id] = { ...next[r.id], title: r.title, status: st };
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [requests]);

  const patchSession = useCallback((id: string, fn: (s: RequesterSession) => RequesterSession) => {
    setSessionsById((prev) => {
      const cur = prev[id];
      if (!cur) return prev;
      return { ...prev, [id]: fn(cur) };
    });
  }, []);

  const appendToSession = useCallback((sessionId: string, m: Message) => {
    setSessionsById((prev) => {
      const s = prev[sessionId];
      if (!s) return prev;
      return { ...prev, [sessionId]: { ...s, messages: [...s.messages, m] } };
    });
  }, []);

  const messages = sessionsById[activeSessionId]?.messages ?? [];
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const submitLockRef = useRef(false);

  const [typingTextId, setTypingTextId] = useState<string | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const requestAbortRef = useRef<AbortController | null>(null);

  const cancelInFlight = useCallback(() => {
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setChatBusy(false);
  }, []);

  const removeMessage = useCallback(
    (id: string) => {
      patchSession(activeSessionId, (s) => ({
        ...s,
        messages: s.messages.filter((m) => m.id !== id),
      }));
      setTypingTextId((tid) => (tid === id ? null : tid));
    },
    [activeSessionId, patchSession],
  );

  const handleTypewriterDone = useCallback(() => {
    setTypingTextId(null);
  }, []);

  const handleSend = useCallback(
    async (text: string) => {
      const sid = activeSessionId;
      if (isMockSessionId(sid) && sid !== SESSION_COMPOSE_ID) {
        appendToSession(sid, {
          id: newId('sys'),
          role: 'agent',
          type: 'text',
          content: '此为演示会话，请在「发起新需求」中提交真实工单。',
          createdAt: Date.now(),
        });
        return;
      }

      requestAbortRef.current?.abort();
      const ac = new AbortController();
      requestAbortRef.current = ac;
      const signal = ac.signal;

      const userEntry: Message = {
        id: newId('u'),
        role: 'user',
        type: 'text',
        content: text,
        createdAt: Date.now(),
      };
      appendToSession(sid, userEntry);

      const curMsgs = [...messagesRef.current, userEntry];
      const transcript = messagesToPortalTranscript(curMsgs);
      if (transcript.length === 0 || transcript[transcript.length - 1]?.role !== 'user') {
        requestAbortRef.current = null;
        return;
      }

      setChatBusy(true);
      try {
        const [chatRes, parsed] = await Promise.all([
          portalChat({ persona: 'requester', messages: transcript }, { signal }),
          parseIntent(text, { signal }).catch(() => null as ParseIntentResult | null),
        ]);

        if (signal.aborted) return;

        const tid = newId('a');
        appendToSession(sid, {
          id: tid,
          role: 'agent',
          type: 'text',
          content: chatRes.reply,
          createdAt: Date.now(),
        });
        setTypingTextId(tid);

        if (parsed && intentCardWorthy(parsed)) {
          const payload = buildRequestCardFromIntent(parsed, text);
          const rc: RequestCardMessage = {
            id: newId('rc'),
            role: 'agent',
            type: 'request_card',
            payload,
            submitted: false,
            createdAt: Date.now(),
          };
          appendToSession(sid, rc);
        }
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return;
        appendToSession(sid, {
          id: newId('a'),
          role: 'agent',
          type: 'text',
          content: `智能推理服务暂时不可用：${e instanceof Error ? e.message : '未知错误'}`,
          createdAt: Date.now(),
        });
      } finally {
        if (requestAbortRef.current === ac) {
          requestAbortRef.current = null;
        }
        setChatBusy(false);
      }
    },
    [activeSessionId, appendToSession],
  );

  const onRequestSubmit = useCallback(
    async (id: string) => {
      if (activeSessionId !== SESSION_COMPOSE_ID) return;
      if (submitLockRef.current) return;
      const card = messagesRef.current.find((m): m is RequestCardMessage => m.id === id && m.type === 'request_card');
      if (!card || card.submitted) return;

      submitLockRef.current = true;
      const p = card.payload;
      const gpuType =
        !p.gpuType || p.gpuType === PLACEHOLDER_GPU ? '' : p.gpuType.replace(PLACEHOLDER_GPU, '').trim();
      try {
        const created = await createRequest({
          title: p.title,
          dept: p.dept,
          direction: p.direction,
          gpuType,
          idc: '',
          zone: '',
          count: p.count,
          emergency: p.emergency,
          constraints: { allowCrossDept: false, allowCrossGpu: false, interruptible: false },
          evidence: p.evidence,
        });

        setSessionsById((prev) => {
          const compose = prev[SESSION_COMPOSE_ID];
          if (!compose) return prev;
          const withCard = compose.messages.map((m) =>
            m.id === id && m.type === 'request_card' ? { ...m, submitted: true } : m,
          );
          const ack: Message = {
            id: newId('ack'),
            role: 'agent',
            type: 'text',
            content: `✅ 工单已写入队列，编号 ${created.id}。已为本工单创建独立会话，可在左侧切换查看。`,
            createdAt: Date.now(),
          };
          const base = ensureRemoteTicketSession(created);
          const thread = [...withCard, ack].filter((m) => m.role !== 'system');
          const ticketSession: RequesterSession = {
            id: created.id,
            title: created.title,
            status: REQUEST_STATUS_LABEL[created.status],
            messages: [base.messages[0]!, ...thread],
          };
          return {
            ...prev,
            [SESSION_COMPOSE_ID]: resetComposeSession(),
            [created.id]: ticketSession,
          };
        });

        void loadRequests();
        setActiveSessionId(created.id);
      } catch (e) {
        appendToSession(SESSION_COMPOSE_ID, {
          id: newId('err'),
          role: 'agent',
          type: 'text',
          content: `提交失败：${e instanceof Error ? e.message : '未知错误'}`,
          createdAt: Date.now(),
        });
      } finally {
        submitLockRef.current = false;
      }
    },
    [appendToSession, loadRequests, activeSessionId],
  );

  const onActionConfirm = useCallback(
    (id: string) => {
      patchSession(activeSessionId, (s) => ({
        ...s,
        messages: s.messages.map((m) => (m.id === id && m.type === 'action_card' ? { ...m, done: true } : m)),
      }));
    },
    [activeSessionId, patchSession],
  );

  const sessionListItems = useMemo(() => {
    const sorted = [...requests].sort((a, b) => b.updatedAt - a.updatedAt);
    const rows: { id: string; title: string; status: string; subtitle?: string }[] = [];
    const push = (id: string, title: string, status: string, subtitle?: string) => {
      if (rows.some((r) => r.id === id)) return;
      rows.push({ id, title, status, subtitle });
    };
    const s = sessionsById;
    push(SESSION_COMPOSE_ID, s[SESSION_COMPOSE_ID]?.title ?? '✨ 发起新需求', s[SESSION_COMPOSE_ID]?.status ?? '—', '新建会话');
    push(MOCK_SESSION_TS001, s[MOCK_SESSION_TS001]?.title ?? '历史工单 TS-001', s[MOCK_SESSION_TS001]?.status ?? '已提交', 'Mock');
    push(MOCK_SESSION_TS002, s[MOCK_SESSION_TS002]?.title ?? '待办工单 TS-002', s[MOCK_SESSION_TS002]?.status ?? '待协同', 'Mock');
    for (const r of sorted) {
      const row = s[r.id];
      push(r.id, row?.title ?? r.title, row?.status ?? REQUEST_STATUS_LABEL[r.status], r.id);
    }
    return rows;
  }, [requests, sessionsById]);

  return (
    <div className="flex min-h-[calc(100vh-48px-32px)] w-full max-w-[1600px] flex-col-reverse gap-4 lg:flex-row lg:items-stretch">
      <RequesterTicketsSidebar
        sessions={sessionListItems}
        activeSessionId={activeSessionId}
        onSelectSession={setActiveSessionId}
        requests={requests}
        loading={requestsLoading}
        onRefresh={loadRequests}
        detail={requestDetail}
        detailLoading={detailLoading}
        detailTargetId={detailRequestId}
      />

      <div className="flex min-h-[min(640px,calc(100vh-120px))] min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm">
        <div className="flex flex-col gap-0.5 border-b border-[hsl(var(--border))] bg-white px-4 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-sm font-semibold text-gray-900">智能助理 · 配额与调度协同</h1>
            <p className="text-[10px] text-gray-400">按会话隔离 · 确认卡片即创建后端工单</p>
          </div>
          <p className="text-[10px] text-gray-500">
            当前会话：<span className="font-medium text-gray-800">{sessionsById[activeSessionId]?.title ?? '—'}</span>
            {detailRequestId ? (
              <>
                {' '}
                · 详情同步{' '}
                <span className="font-mono text-[hsl(var(--primary))]">{detailRequestId}</span>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto bg-gray-50/60 px-5 py-5">
          {messages.map((m) => (
            <MessageBubble
              key={m.id}
              message={m}
              animateText={m.type === 'text' && m.role === 'agent' && m.id === typingTextId}
              onTypewriterDone={m.id === typingTextId ? handleTypewriterDone : undefined}
              onRequestSubmit={onRequestSubmit}
              onActionConfirm={onActionConfirm}
              onDeleteMessage={removeMessage}
            />
          ))}
        </div>
        <div className="border-t border-[hsl(var(--border))] bg-white p-4">
          <ChatInput
            disabled={chatBusy || (isMockSessionId(activeSessionId) && activeSessionId !== SESSION_COMPOSE_ID)}
            busy={chatBusy}
            onCancelBusy={cancelInFlight}
            onSend={handleSend}
            proactiveChips={
              activeSessionId === SESSION_COMPOSE_ID
                ? [
                    { label: '✨ 申请在线转离线配额', prompt: '搜推急需 4 台 H800。' },
                    { label: '🚨 处理需要我释放的机器 (1 项待办)', prompt: '打开我的资源释放待办，涉及 11.87.16.194。' },
                    { label: '📊 查阅本部门可用配额', prompt: '查阅本部门可用配额' },
                  ]
                : undefined
            }
          />
        </div>
      </div>
    </div>
  );
}
