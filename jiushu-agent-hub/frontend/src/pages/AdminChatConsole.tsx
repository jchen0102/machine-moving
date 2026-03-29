import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react';
import { ChevronRight, HardDrive, LayoutList, RefreshCw, Server } from 'lucide-react';
import Papa from 'papaparse';
import { newId, type CotCandidateRow, type CotStepBlock, type Message } from '@/chat/messageTypes';
import { AdminArtifactsPanel } from '@/components/chat/AdminArtifactsPanel';
import { ChatInput, type FileChip } from '@/components/chat/ChatInput';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { parseCsvText } from '@/lib/csv';
import { CSV_CACHE_KEYS } from '@/lib/csvCacheKeys';
import {
  loadAdminSessionMap,
  saveAdminSessionMap,
  loadAdminTicketShellMap,
  saveAdminTicketShellMap,
  type AdminTicketShellPersist,
} from '@/lib/chatStorage';
import { idbGet, idbSet } from '@/lib/idb';
import { analyzeClusterCsv, generateCot, portalChat } from '@/lib/api';
import { parseCotTextToSteps } from '@/lib/cotSteps';
import { messagesToPortalTranscript } from '@/lib/chatTranscript';
import { getCsvTextsForAgent } from '@/lib/csvForAgent';
import { toScoreDetails, type FlowConfig, type RecordRow, type ScoredCandidate } from '@/types';
import { buildScoresForRecommend } from '@/lib/recommendScores';
import { cn } from '@/lib/utils';
import {
  addRequestEvent,
  listRequests,
  isTerminalRequestStatus,
  REQUEST_MAIN_FLOW,
  REQUEST_STATUS_LABEL,
  updateRequestStatus,
  type RequestItem,
  type RequestStatus,
} from '@/lib/requestsApi';
import { readLocalJson, writeLocalJson } from '@/lib/storage';
import { ADMIN_TICKET_FSM_KEY, TICKET_STATUS_LABEL, type TicketStatus } from '@/lib/ticketFsm';

type CachedCsv = { name: string; text: string; at: number };

/** 防止 analyze / generate-cot 挂死导致 recommendBusy 永不解除（需与后端 httpx 上游超时同量级） */
const ANALYZE_CLUSTER_TIMEOUT_MS = 180_000;
const GENERATE_COT_TIMEOUT_MS = 45_000;

function buildExecScript(primary: string, fallback: string): string[] {
  const p = primary || '—';
  const f = fallback || '—';
  return [
    '> [调度] 编排演练启动：进入配额腾挪与流转编排（沙箱）。',
    '> [调度] Double-Commit 校验：对照 Pod 聚合用量与环境快照一致性…',
    `> [洞察] 目标节点 ${p} 与快照偏差超出阈值，建议排除该靶机并顺延备选。`,
    '> [决策] 已排除当前节点，切换至备选池继续评估。',
    `> [执行] 备选节点 ${f} 校验通过；模拟下发 Cordon，暂停该宿主机新增调度。`,
    '> [协同] 已向需求方发送迁移协同通知（资源腾挪提醒）。',
    '> [调度] 演练结束（沙箱环境，未对生产集群执行写操作）。',
  ];
}

function ticketStatusFromRequestStatus(s: RequestStatus): TicketStatus {
  if (s === 'SUCCEEDED' || s === 'FAILED' || s === 'CANCELLED') return 'COMPLETED';
  if (s === 'EXECUTING') return 'READY_FOR_EXECUTION';
  if (s === 'APPROVED') return 'READY_FOR_EXECUTION';
  if (s === 'PLAN_READY') return 'WAITING_USER_ACTION';
  if (s === 'TRIAGED') return 'EVALUATING';
  if (s === 'NEED_INFO') return 'PENDING_REVIEW';
  if (s === 'SUBMITTED') return 'PENDING_REVIEW';
  return 'PENDING_REVIEW';
}

function raceTimeout<T>(
  p: Promise<T>,
  ms: number,
  label: string,
  onTimeout?: () => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tid = window.setTimeout(() => {
      onTimeout?.();
      reject(new Error(`${label} 已超过 ${Math.round(ms / 1000)} 秒，已安全中断`));
    }, ms);
    p.then(
      (v) => {
        window.clearTimeout(tid);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(tid);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

const DEFAULT_FLOW: FlowConfig = {
  direction: 'serving_to_train',
  count: 4,
  dept: '搜推',
  gpuType: 'H800',
  idc: '',
  zone: '',
  emergency: true,
  quickMigrateDeptKeywords: '迁移',
};

function requestToFlow(r: RequestItem): FlowConfig {
  return {
    direction: r.direction,
    count: r.count,
    dept: r.dept,
    gpuType: r.gpuType || '',
    idc: r.idc || '',
    zone: r.zone || '',
    emergency: r.emergency,
    quickMigrateDeptKeywords: '迁移',
  };
}

function buildWelcomeMessages(req: RequestItem): Message[] {
  return [
    {
      id: newId('sys'),
      role: 'system',
      type: 'text',
      content: `已绑定工单「${req.title}」· ${req.id}`,
      createdAt: Date.now(),
    },
    {
      id: newId('a0'),
      role: 'agent',
      type: 'text',
      content:
        '操作指引：① 用自然语言描述诉求（策略上下文来自本工单）；② 请先完成「同步最新宿主机状态」与「同步最新容器分布」环境快照接入（可拖拽或点右侧图标，两侧各至少 1 行解析成功）；③ 发送「开始推荐」或点下方快捷按钮，将依次完成集群解读与目标靶机调度推理；④ 右侧画布切换为推荐视图；⑤ 顶部可更新工单状态。',
      createdAt: Date.now(),
    },
  ];
}

function candidateToCotRow(c: ScoredCandidate): CotCandidateRow {
  return {
    ip: c.ip,
    score: c.totalScore,
    steps: {
      insight: [
        `节点 ${c.ip} 池归属：${c.roleLabel}；标签摘要 ${c.labelText || '—'}`,
        `得分拆解 · 有效空闲配额维度 ${c.idleScore.toFixed(1)}；本部门已用占比维度 ${c.purityScore.toFixed(1)}`,
        c.adTag ? `风险提示：${c.adTag}` : '未发现高风险业务敏感标记',
      ],
      decision: [
        `综合评分 ${c.totalScore.toFixed(1)}，在当前策略与快照口径下排序靠前`,
        `跨部门协调成本 ${c.crossPenalty.toFixed(1)}；可快速协调腾挪约 ${c.crossGpuQuickMigrate.toFixed(1)} 卡`,
      ],
      action: [
        '建议：双重核对快照与口径后继续；若偏差超阈，排除此节点并重算',
        '演练环境：锁定后将下发封锁类指令模拟（非生产写操作）',
      ],
    },
  };
}

function defaultTicketShell(): AdminTicketShellPersist {
  return {
    artifactMode: 'summary',
    artifactCandidates: null,
    clusterAgentSummary: null,
    fileChips: [],
  };
}

function mockCotRows(): CotCandidateRow[] {
  return [
    {
      ip: '11.87.16.38',
      score: 86.2,
      steps: {
        insight: ['【洞察】在线池负载处于中等水平', '与容器聚合用量一致'],
        decision: ['【决策】可作为首选目标靶机进入复核队列'],
        action: ['【执行建议】若纳入方案，将同步协同通知草稿'],
      },
    },
    {
      ip: '11.87.16.143',
      score: 81.4,
      steps: {
        insight: ['【洞察】备选池顺位靠后', '需跨部门协调配额成本略高'],
        decision: ['【决策】主选异常时可升格为替补'],
        action: ['【执行建议】保留为滚动备选'],
      },
    },
  ];
}

export function AdminChatConsole() {
  const [queue, setQueue] = useState<RequestItem[]>([]);
  const [queueBusy, setQueueBusy] = useState(true);
  const [queueErr, setQueueErr] = useState<string | null>(null);
  const queueRef = useRef(queue);
  queueRef.current = queue;

  const refreshQueue = useCallback(async () => {
    setQueueBusy(true);
    setQueueErr(null);
    try {
      setQueue(await listRequests({ limit: 100 }));
    } catch (e) {
      setQueueErr(e instanceof Error ? e.message : '工单队列加载失败');
    } finally {
      setQueueBusy(false);
    }
  }, []);

  useEffect(() => {
    void refreshQueue();
  }, [refreshQueue]);

  const queueSorted = useMemo(
    () => [...queue].sort((a, b) => b.updatedAt - a.updatedAt),
    [queue],
  );

  const [activeId, setActiveId] = useState<string>('');

  useEffect(() => {
    if (queue.length === 0) {
      setActiveId('');
      return;
    }
    setActiveId((prev) => (prev && queue.some((r) => r.id === prev) ? prev : queue[0].id));
  }, [queue]);

  const activeRequest = useMemo(
    () => queue.find((r) => r.id === activeId),
    [queue, activeId],
  );

  const [sessionMessages, setSessionMessages] = useState<Record<string, Message[]>>(() => loadAdminSessionMap());
  const [ticketShell, setTicketShell] = useState<Record<string, AdminTicketShellPersist>>(() => loadAdminTicketShellMap());
  const [sessionActivity, setSessionActivity] = useState<Record<string, { chat?: boolean; recommend?: boolean }>>({});

  const activeIdRef = useRef(activeId);
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    if (!activeId) return;
    const req = queue.find((r) => r.id === activeId);
    if (!req) return;
    setSessionMessages((prev) => {
      if (prev[activeId]?.length) return prev;
      return { ...prev, [activeId]: buildWelcomeMessages(req) };
    });
  }, [activeId, queue]);

  const messages =
    activeId && sessionMessages[activeId] ? sessionMessages[activeId] : [];

  const setMessages = useCallback(
    (action: SetStateAction<Message[]>) => {
      setSessionMessages((prev) => {
        const req = queueRef.current.find((r) => r.id === activeId);
        const cur = prev[activeId] ?? (req ? buildWelcomeMessages(req) : []);
        const nextList = typeof action === 'function' ? (action as (p: Message[]) => Message[])(cur) : action;
        return { ...prev, [activeId]: nextList };
      });
    },
    [activeId],
  );

  useEffect(() => {
    saveAdminSessionMap(sessionMessages);
  }, [sessionMessages]);

  useEffect(() => {
    saveAdminTicketShellMap(ticketShell);
  }, [ticketShell]);

  const appendToSession = useCallback((requestId: string, m: Message) => {
    setSessionMessages((prev) => {
      const cur = prev[requestId] ?? [];
      return { ...prev, [requestId]: [...cur, m] };
    });
  }, []);

  const patchShell = useCallback((requestId: string, patch: Partial<AdminTicketShellPersist>) => {
    setTicketShell((prev) => ({
      ...prev,
      [requestId]: { ...defaultTicketShell(), ...prev[requestId], ...patch },
    }));
  }, []);

  const setSessionChatBusy = useCallback((id: string, busy: boolean) => {
    setSessionActivity((prev) => ({ ...prev, [id]: { ...prev[id], chat: busy } }));
  }, []);

  const setSessionRecommendBusy = useCallback((id: string, busy: boolean) => {
    setSessionActivity((prev) => ({ ...prev, [id]: { ...prev[id], recommend: busy } }));
  }, []);

  const [typingTextId, setTypingTextId] = useState<string | null>(null);

  const [hosts, setHosts] = useState<RecordRow[]>([]);
  const [pods, setPods] = useState<RecordRow[]>([]);
  const recommendLocksRef = useRef<Set<string>>(new Set());

  const [ticketFsm, setTicketFsm] = useState<Record<string, TicketStatus>>(() => {
    const raw = readLocalJson<Record<string, TicketStatus>>(ADMIN_TICKET_FSM_KEY);
    return raw && typeof raw === 'object' ? raw : {};
  });

  useEffect(() => {
    writeLocalJson(ADMIN_TICKET_FSM_KEY, ticketFsm);
  }, [ticketFsm]);

  const activeShell = useMemo(
    () => (activeId ? { ...defaultTicketShell(), ...ticketShell[activeId] } : defaultTicketShell()),
    [ticketShell, activeId],
  );

  const activeBusy =
    !!activeId && !!(sessionActivity[activeId]?.chat || sessionActivity[activeId]?.recommend);

  const hasParallelActivityElsewhere = useMemo(
    () =>
      Object.entries(sessionActivity).some(
        ([id, v]) => id !== activeId && (v.chat || v.recommend),
      ),
    [sessionActivity, activeId],
  );

  const [statusNote, setStatusNote] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  const hostInputRef = useRef<HTMLInputElement>(null);
  const podInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [ch, cp] = await Promise.all([
          idbGet<CachedCsv>(CSV_CACHE_KEYS.hosts),
          idbGet<CachedCsv>(CSV_CACHE_KEYS.pods),
        ]);
        if (cancelled) return;
        if (ch?.text) {
          const rows = await parseCsvText(ch.text);
          if (!cancelled) setHosts((prev) => (prev.length === 0 ? rows : prev));
        }
        if (cp?.text) {
          const rows = await parseCsvText(cp.text);
          if (!cancelled) setPods((prev) => (prev.length === 0 ? rows : prev));
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const flowForScores = activeRequest ? requestToFlow(activeRequest) : DEFAULT_FLOW;
  const recommendBundle = useMemo(
    () => buildScoresForRecommend(hosts, pods, flowForScores),
    [hosts, pods, flowForScores],
  );
  const scores = recommendBundle.scores;
  const scoringRelaxedNote = recommendBundle.relaxedNote;
  const topK = Math.min(4, Math.max(1, flowForScores.count));
  const hasBothCsv = hosts.length > 0 && pods.length > 0;

  const activeTicketStatus: TicketStatus = useMemo(() => {
    if (!activeId || !activeRequest) return 'PENDING_REVIEW';
    return ticketFsm[activeId] ?? ticketStatusFromRequestStatus(activeRequest.status as RequestStatus);
  }, [activeId, activeRequest, ticketFsm]);

  useEffect(() => {
    if (!activeId || !activeRequest) return;
    const derived = ticketStatusFromRequestStatus(activeRequest.status as RequestStatus);
    setTicketFsm((prev) => (prev[activeId] ? prev : { ...prev, [activeId]: derived }));
  }, [activeId, activeRequest]);

  const radarHint = useMemo(() => {
    const c = scores[0];
    if (!c) return undefined;
    return {
      idle: Math.min(100, Math.round((c.idleScore / 40) * 100)),
      purity: Math.min(100, Math.round((c.purityScore / 60) * 100)),
      cross: Math.max(0, Math.min(100, 100 - Math.round(c.crossPenalty * 6))),
      total: Math.min(100, Math.round(c.totalScore)),
    };
  }, [scores]);

  const attachHostsFile = useCallback(async (file: File) => {
    Papa.parse<RecordRow>(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (res) => {
        setHosts(res.data as RecordRow[]);
        try {
          const text = await file.text();
          await idbSet(CSV_CACHE_KEYS.hosts, { name: file.name, text, at: Date.now() } satisfies CachedCsv);
        } catch {
          /* ignore */
        }
      },
    });
  }, []);

  const attachPodsFile = useCallback(async (file: File) => {
    Papa.parse<RecordRow>(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (res) => {
        setPods(res.data as RecordRow[]);
        try {
          const text = await file.text();
          await idbSet(CSV_CACHE_KEYS.pods, { name: file.name, text, at: Date.now() } satisfies CachedCsv);
        } catch {
          /* ignore */
        }
      },
    });
  }, []);

  const guessCsvRole = useCallback((name: string, index: number): 'hosts' | 'pods' => {
    const n = name.toLowerCase();
    if (/pod|容器|workload|workloads/.test(n)) return 'pods';
    if (/host|宿主机|节点|inventory|machine|物理/.test(n)) return 'hosts';
    return index % 2 === 0 ? 'hosts' : 'pods';
  }, []);

  const handleDroppedFiles = useCallback(
    (files: File[]) => {
      const sid = activeIdRef.current;
      if (!sid) return;
      const newChips: FileChip[] = [];
      files.forEach((file, i) => {
        const role = guessCsvRole(file.name, i);
        if (role === 'hosts') void attachHostsFile(file);
        else void attachPodsFile(file);
        newChips.push({
          id: newId('f'),
          name: `${role === 'hosts' ? '同步最新宿主机状态' : '同步最新容器分布'} · ${file.name}`,
          hint: '可基于此环境快照重新评估',
        });
      });
      setTicketShell((prev) => {
        const base = { ...defaultTicketShell(), ...prev[sid] };
        return { ...prev, [sid]: { ...base, fileChips: [...base.fileChips, ...newChips] } };
      });
      appendToSession(sid, {
        id: newId('snap'),
        role: 'agent',
        type: 'text',
        content:
          '快照文件已解析并入库。请确认「同步最新宿主机状态」与「同步最新容器分布」均已就绪后，再发送「开始推荐」以刷新右侧画布。',
        createdAt: Date.now(),
      });
    },
    [attachHostsFile, attachPodsFile, guessCsvRole, appendToSession],
  );

  const switchSession = useCallback((id: string) => {
    setActiveId(id);
    setSessionMessages((prev) => {
      if (prev[id]?.length) return prev;
      const req = queueRef.current.find((r) => r.id === id);
      return req ? { ...prev, [id]: buildWelcomeMessages(req) } : prev;
    });
    setTypingTextId(null);
  }, []);

  const runRecommendPipeline = useCallback(
    async (ctx: {
      requestId: string;
      flow: FlowConfig;
      hosts: RecordRow[];
      pods: RecordRow[];
      topK: number;
    }) => {
      const { requestId, flow, hosts: h, pods: p, topK: tk } = ctx;
      if (!h.length || !p.length) {
        appendToSession(requestId, {
          id: newId('csv'),
          role: 'agent',
          type: 'text',
          content:
            '请先完成「同步最新宿主机状态」与「同步最新容器分布」环境快照接入（两侧各至少 1 行有效数据，可拖拽到输入区或点右侧图标），再发送「开始推荐」。',
          createdAt: Date.now(),
        });
        return;
      }
      if (recommendLocksRef.current.has(requestId)) return;
      recommendLocksRef.current.add(requestId);
      setSessionRecommendBusy(requestId, true);
      patchShell(requestId, { clusterAgentSummary: null });

      const k = Math.min(4, Math.max(1, flow.count));

      try {
        appendToSession(requestId, {
          id: newId('ag0'),
          role: 'agent',
          type: 'text',
          content:
            '正在执行智能调度分析：已接入双表时将完成集群环境解读；随后对本地评分靠前的候选依次生成调度推理说明（各步有超时保护，避免界面长时间无响应）。',
          createdAt: Date.now(),
        });

        const { scores: scoreList, relaxedNote: scoreRelaxed } = buildScoresForRecommend(h, p, flow);
        if (scoreRelaxed) {
          appendToSession(requestId, {
            id: newId('agRelax'),
            role: 'agent',
            type: 'text',
            content: `ℹ️ ${scoreRelaxed}`,
            createdAt: Date.now(),
          });
        }

        let summaryText: string | null = null;
        try {
          const { hostsCsv, podsCsv } = await getCsvTextsForAgent(h, p);
          if (hostsCsv.trim() && podsCsv.trim()) {
            const ar = await raceTimeout(
              analyzeClusterCsv({
                hosts_csv: hostsCsv,
                pods_csv: podsCsv,
                intent_context: JSON.stringify(flow),
              }),
              ANALYZE_CLUSTER_TIMEOUT_MS,
              '环境快照集群解读',
            );
            const a = ar.analysis as Record<string, unknown>;
            const s = a.summary;
            summaryText =
              typeof s === 'string' && s.trim() ? s.trim() : JSON.stringify(a).slice(0, 4000);
            patchShell(requestId, { clusterAgentSummary: summaryText });
          }
        } catch (e) {
          appendToSession(requestId, {
            id: newId('agE1'),
            role: 'agent',
            type: 'text',
            content: `集群环境智能解读未完成：${e instanceof Error ? e.message : '错误'}。将继续使用本地评分与调度推理模板。`,
            createdAt: Date.now(),
          });
        }

        const slice = scoreList.slice(0, tk);
        const toAnalyse = slice.length ? slice.slice(0, k) : [];
        const rows: CotCandidateRow[] = [];

        const summaryHint =
          summaryText && summaryText.length > 2800 ? `${summaryText.slice(0, 2800)}…` : summaryText;

        for (const c of toAnalyse) {
          try {
            const details: Record<string, unknown> = {
              ...toScoreDetails(c),
              flow_direction: flow.direction,
              demand_dept: flow.dept,
              emergency: flow.emergency,
              gpu_filter: flow.gpuType,
              idc_filter: flow.idc,
              zone_filter: flow.zone,
            };
            if (summaryHint) details.agent_cluster_summary = summaryHint;

            const cc = new AbortController();
            const cotText = await raceTimeout(
              generateCot(c.ip, details, { signal: cc.signal }),
              GENERATE_COT_TIMEOUT_MS,
              `${c.ip} 调度推理生成`,
              () => cc.abort(),
            );
            let steps: CotStepBlock;
            try {
              steps = parseCotTextToSteps(cotText);
            } catch {
              steps = candidateToCotRow(c).steps;
            }
            rows.push({
              ip: c.ip,
              score: c.totalScore,
              steps,
            });
          } catch (e) {
            appendToSession(requestId, {
              id: newId('cotf'),
              role: 'agent',
              type: 'text',
              content: `${c.ip} 调度推理生成失败：${e instanceof Error ? e.message : '错误'}，已用本地模板补充该条。`,
              createdAt: Date.now(),
            });
            rows.push(candidateToCotRow(c));
          }
        }

        if (!rows.length) {
          appendToSession(requestId, {
            id: newId('agM'),
            role: 'agent',
            type: 'text',
            content: '当前无可用候选（请核对环境快照与工单 GPU、部门口径），已插入演示占位行。',
            createdAt: Date.now(),
          });
          const mock = mockCotRows();
          patchShell(requestId, { artifactCandidates: mock, artifactMode: 'recommendation' });
          appendToSession(requestId, {
            id: newId('cot'),
            role: 'agent',
            type: 'cot_card',
            payload: { candidates: mock },
            executed: false,
            createdAt: Date.now(),
          });
        } else {
          patchShell(requestId, { artifactCandidates: rows, artifactMode: 'recommendation' });
          appendToSession(requestId, {
            id: newId('cot'),
            role: 'agent',
            type: 'cot_card',
            payload: { candidates: rows },
            executed: false,
            createdAt: Date.now(),
          });
          appendToSession(requestId, {
            id: newId('ag1'),
            role: 'agent',
            type: 'text',
            content: `分析完成：已为 ${rows.length} 台目标靶机生成调度推理说明，右侧已切换为推荐视图；可继续在对话中追问。`,
            createdAt: Date.now(),
          });
        }
      } catch (e) {
        appendToSession(requestId, {
          id: newId('agErr'),
          role: 'agent',
          type: 'text',
          content: `推荐流程异常：${e instanceof Error ? e.message : '未知错误'}。已降级为演示候选并切换至推荐视图。`,
          createdAt: Date.now(),
        });
        const mock = mockCotRows();
        patchShell(requestId, { artifactCandidates: mock, artifactMode: 'recommendation' });
        appendToSession(requestId, {
          id: newId('cot'),
          role: 'agent',
          type: 'cot_card',
          payload: { candidates: mock },
          executed: false,
          createdAt: Date.now(),
        });
      } finally {
        recommendLocksRef.current.delete(requestId);
        setSessionRecommendBusy(requestId, false);
      }
    },
    [appendToSession, patchShell, setSessionRecommendBusy],
  );

  const applyStatus = useCallback(
    async (status: RequestItem['status']) => {
      if (!activeId) return;
      setStatusBusy(true);
      try {
        await updateRequestStatus(activeId, { status, message: statusNote.trim() || undefined });
        setStatusNote('');
        await refreshQueue();
      } catch (e) {
        appendToSession(activeId, {
          id: newId('st'),
          role: 'agent',
          type: 'text',
          content: `状态更新失败：${e instanceof Error ? e.message : '未知错误'}`,
          createdAt: Date.now(),
        });
      } finally {
        setStatusBusy(false);
      }
    },
    [activeId, statusNote, refreshQueue, appendToSession],
  );

  const patchTicketStatus = useCallback((rid: string, next: TicketStatus) => {
    setTicketFsm((prev) => ({ ...prev, [rid]: next }));
  }, []);

  const acceptAndEvaluate = useCallback(async () => {
    if (!activeId) return;
    await applyStatus('TRIAGED');
    patchTicketStatus(activeId, 'EVALUATING');
  }, [activeId, applyStatus, patchTicketStatus]);

  const lockPlanAndNotify = useCallback(async () => {
    if (!activeId) return;
    await applyStatus('PLAN_READY');
    try {
      await addRequestEvent(activeId, {
        actor: 'admin',
        type: 'NOTIFY_USER_ACTION',
        message: '已锁定方案并通知业务方配合释放资源。',
      });
    } catch {
      /* ignore */
    }
    patchTicketStatus(activeId, 'WAITING_USER_ACTION');
    appendToSession(activeId, {
      id: newId('gate'),
      role: 'agent',
      type: 'text',
      content: '已锁定推荐方案并通知业务方配合释放资源。本工单进入等待态，操作将被锁定直至业务确认。',
      createdAt: Date.now(),
    });
  }, [activeId, applyStatus, patchTicketStatus, appendToSession]);

  const mockUserConfirmed = useCallback(async () => {
    if (!activeId) return;
    await applyStatus('APPROVED');
    try {
      await addRequestEvent(activeId, {
        actor: 'requester',
        type: 'USER_CONFIRMED_RELEASE',
        message: '业务方已确认释放资源（演示 Mock）。',
      });
    } catch {
      /* ignore */
    }
    patchTicketStatus(activeId, 'READY_FOR_EXECUTION');
    appendToSession(activeId, {
      id: newId('gate2'),
      role: 'agent',
      type: 'text',
      content: '已收到业务方释放确认。本工单进入可执行态，可进行执行演练。',
      createdAt: Date.now(),
    });
  }, [activeId, applyStatus, patchTicketStatus, appendToSession]);

  const onTerminalTick = useCallback(
    (id: string, nextVisible: number, done: boolean) => {
      if (!activeId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === id && m.type === 'terminal_card'
            ? { ...m, visibleCount: nextVisible, done }
            : m,
        ),
      );
      if (done) {
        patchTicketStatus(activeId, 'COMPLETED');
        void applyStatus('SUCCEEDED');
      }
    },
    [activeId, patchTicketStatus, applyStatus],
  );

  const executeSandbox = useCallback(async () => {
    if (!activeId) return;
    const primary = scores[0]?.ip ?? '';
    const fallback = scores[1]?.ip ?? primary;
    appendToSession(activeId, {
      id: newId('term'),
      role: 'agent',
      type: 'terminal_card',
      payload: { lines: buildExecScript(primary, fallback) },
      visibleCount: 0,
      done: false,
      createdAt: Date.now(),
    });
    await applyStatus('EXECUTING');
  }, [activeId, scores, appendToSession, applyStatus]);

  const appendAdminComment = useCallback(async () => {
    if (!activeId || !statusNote.trim()) return;
    setStatusBusy(true);
    try {
      await addRequestEvent(activeId, { actor: 'admin', type: 'COMMENT', message: statusNote.trim() });
      setStatusNote('');
      await refreshQueue();
      appendToSession(activeId, {
        id: newId('ev'),
        role: 'agent',
        type: 'text',
        content: '已将您的沟通备注写入工单事件流。',
        createdAt: Date.now(),
      });
    } catch (e) {
      appendToSession(activeId, {
        id: newId('ev'),
        role: 'agent',
        type: 'text',
        content: `记录失败：${e instanceof Error ? e.message : '未知错误'}`,
        createdAt: Date.now(),
      });
    } finally {
      setStatusBusy(false);
    }
  }, [activeId, statusNote, refreshQueue, appendToSession]);

  const handleSend = useCallback(
    async (text: string) => {
      const sid = activeId;
      if (!sid) return;

      const userEntry: Message = {
        id: newId('u'),
        role: 'user',
        type: 'text',
        content: text,
        createdAt: Date.now(),
      };
      appendToSession(sid, userEntry);

      const t = text.trim();
      const isRecommend = /开始推荐|推荐靶机|算出候选|执行推荐/i.test(t);
      if (isRecommend) {
        void runRecommendPipeline({
          requestId: sid,
          flow: flowForScores,
          hosts,
          pods,
          topK,
        });
        return;
      }

      const transcript = messagesToPortalTranscript([...messages, userEntry]);
      if (transcript.length === 0 || transcript[transcript.length - 1]?.role !== 'user') {
        return;
      }

      const flow = flowForScores;
      const admin_context = [
        `工单ID：${activeRequest?.id ?? '—'}`,
        `标题：${activeRequest?.title ?? '—'} · 状态：${activeRequest?.status ?? '—'}`,
        `策略：direction=${flow.direction}, count=${flow.count}, dept=${flow.dept}, gpuType=${flow.gpuType ?? ''}, emergency=${flow.emergency}`,
        `环境快照：宿主机行数=${hosts.length}，容器分布行数=${pods.length}`,
      ].join('\n');

      setSessionChatBusy(sid, true);
      try {
        const { reply } = await portalChat({
          persona: 'admin',
          messages: transcript,
          admin_context,
        });
        const tid = newId('a');
        appendToSession(sid, {
          id: tid,
          role: 'agent',
          type: 'text',
          content: reply,
          createdAt: Date.now(),
        });
        if (sid === activeIdRef.current) {
          setTypingTextId(tid);
        }
      } catch (e) {
        appendToSession(sid, {
          id: newId('a'),
          role: 'agent',
          type: 'text',
          content: `智能推理服务暂时不可用：${e instanceof Error ? e.message : '未知错误'}`,
          createdAt: Date.now(),
        });
      } finally {
        setSessionChatBusy(sid, false);
      }
    },
    [
      appendToSession,
      messages,
      activeRequest,
      activeId,
      flowForScores,
      hosts,
      pods,
      topK,
      runRecommendPipeline,
    ],
  );

  const handleTypewriterDone = useCallback(() => {
    setTypingTextId(null);
  }, []);

  const onCotExecute = useCallback(
    (id: string) => {
      if (!activeId) return;
      setMessages((prev) => prev.map((m) => (m.id === id && m.type === 'cot_card' ? { ...m, executed: true } : m)));
      appendToSession(activeId, {
        id: newId('tl'),
        role: 'agent',
        type: 'timeline_card',
        createdAt: Date.now(),
      });
    },
    [activeId, appendToSession, setMessages],
  );

  if (queueBusy && queue.length === 0) {
    return (
      <div className="flex min-h-[calc(100vh-48px)] items-center justify-center text-sm text-gray-500">
        正在加载工单队列…
      </div>
    );
  }

  if (!queueBusy && queue.length === 0) {
    return (
      <div className="flex min-h-[calc(100vh-48px)] flex-col items-center justify-center gap-4 p-8">
        <p className="max-w-md text-center text-sm text-gray-600">
          暂无工单。业务侧在「智能助理」确认需求卡片后，工单将出现在左侧列表；每个会话与一条工单一一对应，可在此完成环境快照接入、智能推荐与状态流转。
        </p>
        {queueErr ? <p className="text-center text-sm text-red-600">{queueErr}</p> : null}
        <button
          type="button"
          onClick={() => void refreshQueue()}
          className="inline-flex items-center gap-2 rounded-md border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
        >
          <RefreshCw className="h-4 w-4" />
          刷新队列
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-48px)] flex-col gap-0 bg-[hsl(var(--background))]">
      {activeRequest ? (
        <div className="flex flex-wrap items-end gap-2 border-b border-[hsl(var(--border))] bg-white px-4 py-2.5 shadow-sm">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-medium uppercase tracking-wide text-gray-400">当前工单</div>
            <div className="truncate text-sm font-semibold text-gray-900">{activeRequest.title}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-gray-500">
              <span>{activeRequest.id}</span>
              <span>·</span>
              <span
                className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5"
                title={`持久化键：${activeRequest.status}`}
              >
                {REQUEST_STATUS_LABEL[activeRequest.status as RequestStatus]}{' '}
                <span className="text-gray-400">({activeRequest.status})</span>
              </span>
              <span>·</span>
              <span>{activeRequest.dept}</span>
              <span>·</span>
              <span>{activeRequest.direction === 'serving_to_train' ? '在线→离线' : '离线→在线'}</span>
              <span>·</span>
              <span>
                {activeRequest.gpuType || '不限'} × {activeRequest.count}
              </span>
            </div>
            <div className="mt-2 space-y-1.5 border-t border-gray-100 pt-2">
              <div className="text-[10px] font-medium text-gray-500">工单状态主路径（与下方快捷按钮对应英文键）</div>
              {isTerminalRequestStatus(activeRequest.status as RequestStatus) ? (
                <p className="text-[10px] leading-relaxed text-gray-700">
                  终态：<span className="font-medium text-gray-900">
                    {REQUEST_STATUS_LABEL[activeRequest.status as RequestStatus]}
                  </span>{' '}
                  <span className="font-mono text-gray-400">({activeRequest.status})</span>
                  ，不再沿主路径推进。
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-y-1">
                  {REQUEST_MAIN_FLOW.map((s, i) => {
                    const cur = activeRequest.status === s;
                    return (
                      <span key={s} className="inline-flex items-center">
                        {i > 0 ? (
                          <ChevronRight className="mx-0.5 h-3 w-3 shrink-0 text-gray-300" aria-hidden />
                        ) : null}
                        <span
                          className={cn(
                            'whitespace-nowrap rounded px-1.5 py-0.5 text-[10px]',
                            cur
                              ? 'bg-[hsl(var(--primary))] font-medium text-white shadow-sm'
                              : 'bg-gray-100 text-gray-500',
                          )}
                          title={s}
                        >
                          {REQUEST_STATUS_LABEL[s]}
                        </span>
                      </span>
                    );
                  })}
                  {activeRequest.status === 'NEED_INFO' ? (
                    <>
                      <ChevronRight className="mx-0.5 h-3 w-3 shrink-0 text-amber-400" aria-hidden />
                      <span
                        className="whitespace-nowrap rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-950"
                        title="NEED_INFO"
                      >
                        {REQUEST_STATUS_LABEL.NEED_INFO}
                      </span>
                    </>
                  ) : null}
                </div>
              )}
              {activeRequest.status === 'NEED_INFO' ? (
                <p className="text-[10px] leading-relaxed text-amber-900">
                  分支「待补充」：业务补齐材料后，请用下方「受理」或「批准」等将状态拉回主路径。
                </p>
              ) : null}
              {activeRequest.status === 'DRAFT' ? (
                <p className="text-[10px] text-gray-600">草稿态一般由内部创建；创建接口默认写入「已提交」。</p>
              ) : null}
              <p className="text-[10px] leading-relaxed text-gray-500">
                快捷按钮：受理 → TRIAGED · 需补充 → NEED_INFO · 批准 → APPROVED · 取消 → CANCELLED。其他状态（如
                PLAN_READY / EXECUTING / SUCCEEDED）可由接口 PATCH 写入或由后续自动化推进；集群执行态见设计文档 §3
                腾挪任务状态机，二者分层。
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="状态变更/备注（可选）"
              className="min-w-[140px] max-w-[220px] rounded-md border border-gray-200 px-2 py-1.5 text-[11px] text-gray-800"
            />
            <button
              type="button"
              disabled={statusBusy}
              onClick={() => void acceptAndEvaluate()}
              className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              受理
            </button>
            <button
              type="button"
              disabled={statusBusy}
              onClick={() => void applyStatus('NEED_INFO')}
              className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              需补充
            </button>
            <button
              type="button"
              disabled={statusBusy}
              onClick={() => void applyStatus('APPROVED')}
              className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              批准
            </button>
            <button
              type="button"
              disabled={statusBusy}
              onClick={() => void applyStatus('CANCELLED')}
              className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="button"
              disabled={statusBusy || !statusNote.trim()}
              onClick={() => void appendAdminComment()}
              className="rounded-md border border-[hsl(var(--primary))] bg-[hsl(var(--primary))] px-2 py-1.5 text-[11px] font-medium text-white hover:opacity-95 disabled:opacity-50"
            >
              记沟通
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-52 shrink-0 flex-col border-r border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm transition-all duration-300">
          <div className="flex items-center justify-between gap-1 border-b border-[hsl(var(--border))] px-2 py-2.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <LayoutList className="h-4 w-4 shrink-0 text-[hsl(var(--primary))]" />
              <div className="truncate text-[11px] font-semibold text-gray-600">工单会话</div>
            </div>
            <button
              type="button"
              title="刷新"
              onClick={() => void refreshQueue()}
              className="rounded p-1 text-gray-500 hover:bg-gray-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${queueBusy ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto p-2">
            {queueSorted.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => switchSession(r.id)}
                className={`w-full rounded-md border px-2.5 py-2 text-left text-[11px] leading-snug transition-all duration-300 ${
                  r.id === activeId
                    ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-white shadow-sm'
                    : 'border-transparent bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <div className="line-clamp-2 min-w-0 flex-1 font-medium">{r.title}</div>
                  {(sessionActivity[r.id]?.chat || sessionActivity[r.id]?.recommend) ? (
                    <span
                      className="mt-0.5 h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-400"
                      title="本工单对话或智能推荐进行中"
                    />
                  ) : null}
                </div>
                <div className={`mt-1 font-mono text-[9px] ${r.id === activeId ? 'text-white/80' : 'text-gray-400'}`}>
                  {r.status}
                </div>
              </button>
            ))}
          </div>
          <p className="border-t border-[hsl(var(--border))] px-2 py-2 text-[9px] leading-tight text-gray-400">
            多工单并行：各工单独立会话与画布；切换列表不丢失进度
          </p>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1">
          <section className="flex w-2/5 min-w-[280px] flex-col border-r border-[hsl(var(--border))] bg-[hsl(var(--card))]">
            <div className="border-b border-[hsl(var(--border))] bg-white px-4 py-3">
            <div className="text-sm font-medium text-gray-900">Copilot 调度助理</div>
            <p className="mt-0.5 text-[10px] text-gray-500">
              自然语言对话 +「开始推荐」· 请先完成环境快照接入 · 会话已绑定当前工单
              {activeId && sessionActivity[activeId]?.recommend ? ' · 本工单智能分析进行中…' : ''}
              {hasParallelActivityElsewhere ? ' · 其他工单后台仍有任务' : ''}
            </p>
            </div>
            {!hasBothCsv && (
              <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-[11px] leading-snug text-amber-950">
                请先完成「同步最新宿主机状态」与「同步最新容器分布」环境快照接入（可拖拽到输入区或点右侧画布图标），两侧均解析出至少 1 行后再使用「开始推荐」。
              </div>
            )}
            <div className="flex-1 space-y-5 overflow-y-auto bg-gray-50/80 px-4 py-5">
              {messages.map((m) => {
                if (m.role === 'system' && m.type === 'text') {
                  return (
                    <div key={m.id} className="text-center text-[10px] tracking-wide text-gray-400">
                      {m.content}
                    </div>
                  );
                }
                return (
                  <MessageBubble
                    key={m.id}
                    message={m}
                    cotChatLite
                    animateText={m.type === 'text' && m.role === 'agent' && m.id === typingTextId}
                    onTypewriterDone={m.id === typingTextId ? handleTypewriterDone : undefined}
                    onCotExecute={onCotExecute}
                    onTerminalTick={onTerminalTick}
                  />
                );
              })}
            </div>
            <div className="border-t border-[hsl(var(--border))] bg-white p-4">
              {activeId ? (
                <div className="mb-3 rounded-md border border-[hsl(var(--border))] bg-gray-50/60 px-3 py-2 text-[11px] text-gray-700">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">会话状态机</span>
                    <span className="rounded border border-gray-200 bg-white px-2 py-0.5 font-mono text-[10px] text-gray-600">
                      {TICKET_STATUS_LABEL[activeTicketStatus]} ({activeTicketStatus})
                    </span>
                  </div>
                  <div className="mt-2">
                    {activeTicketStatus === 'PENDING_REVIEW' ? (
                      <button
                        type="button"
                        disabled={activeBusy || statusBusy}
                        onClick={() => void acceptAndEvaluate()}
                        className="w-full rounded-md bg-[hsl(var(--primary))] py-2 text-[12px] font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
                      >
                        📥 受理并进行智能选机
                      </button>
                    ) : activeTicketStatus === 'EVALUATING' ? (
                      <button
                        type="button"
                        disabled={activeBusy || !hasBothCsv || scores.length === 0}
                        onClick={() => void lockPlanAndNotify()}
                        className="w-full rounded-md bg-[hsl(var(--primary))] py-2 text-[12px] font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
                        title={!hasBothCsv ? '请先上传宿主机与 Pod 双表 CSV' : undefined}
                      >
                        📩 锁定方案，通知业务方配合释放
                      </button>
                    ) : activeTicketStatus === 'WAITING_USER_ACTION' ? (
                      <div className="space-y-2">
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-md border border-gray-200 bg-gray-200 py-2 text-[12px] font-semibold text-gray-600"
                        >
                          ⏳ 等待业务方释放资源...
                        </button>
                        <button
                          type="button"
                          onClick={() => void mockUserConfirmed()}
                          className="w-full rounded-md border border-[hsl(var(--primary))] bg-white py-2 text-[12px] font-semibold text-[hsl(var(--primary))] shadow-sm transition hover:bg-[hsl(var(--primary))]/5"
                        >
                          演示：业务方已确认释放（Mock）
                        </button>
                      </div>
                    ) : activeTicketStatus === 'READY_FOR_EXECUTION' ? (
                      <button
                        type="button"
                        disabled={activeBusy || !hasBothCsv}
                        onClick={() => void executeSandbox()}
                        className="w-full rounded-md bg-[hsl(var(--primary))] py-2 text-[12px] font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
                      >
                        🚀 确认执行 Cordon 与流转（沙箱）
                      </button>
                    ) : (
                      <div className="text-[11px] text-gray-600">本工单已完成。</div>
                    )}
                  </div>
                </div>
              ) : null}
              <ChatInput
                placeholder="您可以这样对我说：帮我从在线池调用 4 台 H800 给搜推团队应急…"
                disabled={
                  activeBusy ||
                  !activeId ||
                  activeTicketStatus === 'WAITING_USER_ACTION' ||
                  activeTicketStatus === 'PENDING_REVIEW' ||
                  activeTicketStatus === 'COMPLETED'
                }
                onSend={handleSend}
                enableCsvDrop
                fileChips={activeShell.fileChips}
                onRemoveChip={(cid) => {
                  if (!activeId) return;
                  setTicketShell((prev) => {
                    const base = { ...defaultTicketShell(), ...prev[activeId] };
                    return {
                      ...prev,
                      [activeId]: { ...base, fileChips: base.fileChips.filter((c) => c.id !== cid) },
                    };
                  });
                }}
                onFilesDropped={handleDroppedFiles}
                dropHint={
                  hasBothCsv
                    ? '可基于此环境快照重新评估'
                    : '请先完成宿主机与容器分布双表快照接入（均需至少 1 行解析成功）'
                }
                quickActions={[
                  {
                    label: '开始推荐',
                    prompt: '开始推荐',
                    disabled: !hasBothCsv || activeTicketStatus !== 'EVALUATING',
                    title: hasBothCsv
                      ? undefined
                      : '请先完成宿主机与容器分布双表快照接入（可拖拽或点右侧图标）',
                  },
                  { label: '结合 SLA 给出口径', prompt: '结合当前会话 SLA，给出调度影响面评估与建议动作。' },
                ]}
              />
            </div>
          </section>

          <section className="flex w-3/5 min-w-0 flex-col bg-white">
            <header className="flex items-center justify-between gap-3 border-b border-[hsl(var(--border))] px-5 py-3 shadow-sm">
              <div>
                <div className="text-[10px] font-medium uppercase tracking-wide text-gray-400">调度画布</div>
                <div className="text-sm font-semibold text-gray-900">
                  {activeShell.artifactMode === 'summary' ? '环境调度概览' : '智能推荐方案'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={hostInputRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    const sid = activeIdRef.current;
                    if (f && sid) {
                      void attachHostsFile(f);
                      setTicketShell((prev) => {
                        const base = { ...defaultTicketShell(), ...prev[sid] };
                        return {
                          ...prev,
                          [sid]: {
                            ...base,
                            fileChips: [
                              ...base.fileChips,
                              {
                                id: newId('f'),
                                name: `同步最新宿主机状态 · ${f.name}`,
                                hint: '可基于此环境快照重新评估',
                              },
                            ],
                          },
                        };
                      });
                      appendToSession(sid, {
                        id: newId('snap'),
                        role: 'agent',
                        type: 'text',
                        content:
                          pods.length > 0
                            ? `已接入宿主机环境快照 ${f.name}。双表已齐，可发送「开始推荐」刷新画布。`
                            : `已接入宿主机环境快照 ${f.name}。请继续上传容器分布 CSV，双表齐全后再发送「开始推荐」。`,
                        createdAt: Date.now(),
                      });
                    }
                    e.target.value = '';
                  }}
                />
                <input
                  ref={podInputRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    const sid = activeIdRef.current;
                    if (f && sid) {
                      void attachPodsFile(f);
                      setTicketShell((prev) => {
                        const base = { ...defaultTicketShell(), ...prev[sid] };
                        return {
                          ...prev,
                          [sid]: {
                            ...base,
                            fileChips: [
                              ...base.fileChips,
                              {
                                id: newId('f'),
                                name: `同步最新容器分布 · ${f.name}`,
                                hint: '可基于此环境快照重新评估',
                              },
                            ],
                          },
                        };
                      });
                      appendToSession(sid, {
                        id: newId('snap'),
                        role: 'agent',
                        type: 'text',
                        content:
                          hosts.length > 0
                            ? `已接入容器分布快照 ${f.name}。双表已齐，可发送「开始推荐」刷新画布。`
                            : `已接入容器分布快照 ${f.name}。请继续上传宿主机清单 CSV，双表齐全后再发送「开始推荐」。`,
                        createdAt: Date.now(),
                      });
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  title="同步宿主机清单 CSV"
                  onClick={() => hostInputRef.current?.click()}
                  className="flex h-9 w-9 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 shadow-sm transition-all duration-300 hover:border-[hsl(var(--primary))] hover:text-[hsl(var(--primary))]"
                >
                  <HardDrive className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="同步容器分布 CSV"
                  onClick={() => podInputRef.current?.click()}
                  className="flex h-9 w-9 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 shadow-sm transition-all duration-300 hover:border-[hsl(var(--primary))] hover:text-[hsl(var(--primary))]"
                >
                  <Server className="h-4 w-4" />
                </button>
              </div>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <AdminArtifactsPanel
                mode={activeShell.artifactMode}
                sessionTitle={activeRequest?.title ?? '—'}
                hostsCount={hosts.length}
                podsCount={pods.length}
                flow={flowForScores}
                candidates={activeShell.artifactCandidates}
                radarHint={radarHint}
                clusterAgentSummary={activeShell.clusterAgentSummary}
                scoringHint={scoringRelaxedNote}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
