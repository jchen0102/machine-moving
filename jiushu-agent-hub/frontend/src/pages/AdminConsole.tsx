import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, Cog, FileText, RefreshCw, Sparkles } from 'lucide-react';
import { ChatPanel } from '@/components/ChatPanel';
import { DataUploader } from '@/components/DataUploader';
import { AgentFlowSummary } from '@/components/AgentFlowSummary';
import { AgentExecPanel } from '@/components/AgentExecPanel';
import { SafetyConfirmModal } from '@/components/SafetyConfirmModal';
import { FlowConfigPanel } from '@/components/FlowConfigPanel';
import { ScoreBoard } from '@/components/ScoreBoard';
import { useCalculateScores } from '@/hooks/useCalculateScores';
import type { FlowConfig, RecordRow } from '@/types';
import { analyzeClusterCsv, type AnalyzeCsvClusterResult, type ParseIntentResult } from '@/lib/api';
import { getCsvTextsForAgent } from '@/lib/csvForAgent';
import { GPU_TYPE_OPTIONS, normalizeGpuTypeFromIntent } from '@/lib/intentFlow';
import { readLocalJson, writeLocalJson } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { addRequestEvent, getRequest, listRequests, updateRequestStatus, type RequestItem } from '@/lib/requestsApi';
import { ADMIN_TICKET_FSM_KEY, TICKET_STATUS_LABEL, type TicketStatus } from '@/lib/ticketFsm';
import { cn } from '@/lib/utils';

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

const LS_FLOW_KEY = 'jiushu-agent-hub.flow.v1';
const LS_AGENT_CSV_PROMPT_KEY = 'jiushu-agent-hub.agentCsvPromptConstraints.v1';

type AdminView =
  | { kind: 'console'; requestId?: string }
  | { kind: 'queue' }
  | { kind: 'process'; id: string };

export function AdminConsole() {
  // 信息架构：工作台必须绑定工单，只允许从工单进入（避免全局入口导致串单/层级混乱）
  const [view, setView] = useState<AdminView>({ kind: 'queue' });
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueErr, setQueueErr] = useState<string | null>(null);
  const [queue, setQueue] = useState<RequestItem[]>([]);

  const [flow, setFlow] = useState<FlowConfig>(() => {
    const parsed = readLocalJson<FlowConfig>(LS_FLOW_KEY);
    return parsed && typeof parsed === 'object' ? { ...DEFAULT_FLOW, ...parsed } : DEFAULT_FLOW;
  });
  // linked 会触发后续执行链路（弹窗/演练），不应跨工单/跨流程持久化。
  // 这里改为“仅会话内状态”，每次进入/绑定工单时由流程显式驱动。
  const [linked, setLinked] = useState<boolean>(false);
  const [hosts, setHosts] = useState<RecordRow[]>([]);
  const [pods, setPods] = useState<RecordRow[]>([]);
  const [pendingFlow, setPendingFlow] = useState<FlowConfig | null>(null);
  const [intentDraft, setIntentDraft] = useState<FlowConfig | null>(null);
  const [intentConfirmOpen, setIntentConfirmOpen] = useState(false);
  const [execConfirmOpen, setExecConfirmOpen] = useState(false);
  const [execApproved, setExecApproved] = useState(false);

  /** 按工单 id 持久化的调度台会话状态机（与后端 requests.status 独立） */
  const [ticketFsmByRequest, setTicketFsmByRequest] = useState<Record<string, TicketStatus>>(() => {
    const raw = readLocalJson<Record<string, TicketStatus>>(ADMIN_TICKET_FSM_KEY);
    return raw && typeof raw === 'object' ? raw : {};
  });

  useEffect(() => {
    writeLocalJson(ADMIN_TICKET_FSM_KEY, ticketFsmByRequest);
  }, [ticketFsmByRequest]);
  const [pipe, setPipe] = useState<{
    stage:
      | 'WAIT_CSV'
      | 'CSV_READY'
      | 'PARSING'
      | 'WAIT_CONFIRM'
      | 'RANKED'
      | 'NO_CANDIDATES'
      | 'COT'
      | 'READY'
      | 'ERROR';
    detail?: string;
    at: number;
    cotDone: number;
    cotTotal: number;
    cotLoadingIp: string | null;
  }>({ stage: 'WAIT_CSV', at: Date.now(), cotDone: 0, cotTotal: 0, cotLoadingIp: null });

  const agentCsvAbortRef = useRef<AbortController | null>(null);
  const [agentCsv, setAgentCsv] = useState<{
    loading: boolean;
    error: string | null;
    result: AnalyzeCsvClusterResult | null;
  }>({ loading: false, error: null, result: null });

  const [agentCsvPromptConstraints, setAgentCsvPromptConstraints] = useState(() => {
    const v = readLocalJson<string>(LS_AGENT_CSV_PROMPT_KEY);
    return typeof v === 'string' ? v : '';
  });

  useEffect(() => {
    writeLocalJson(LS_AGENT_CSV_PROMPT_KEY, agentCsvPromptConstraints);
  }, [agentCsvPromptConstraints]);

  useEffect(() => {
    // 工单绑定场景下，flow 代表“当前工单上下文”，不应写回全局默认值（避免跨工单串档）
    if (view.kind === 'console' && view.requestId) return;
    writeLocalJson(LS_FLOW_KEY, flow);
  }, [flow]);

  const activeRequestId = view.kind === 'console' ? view.requestId : undefined;

  const activeTicketStatus: TicketStatus = useMemo(() => {
    if (view.kind !== 'console' || !view.requestId) return 'PENDING_REVIEW';
    return ticketFsmByRequest[view.requestId] ?? 'PENDING_REVIEW';
  }, [view, ticketFsmByRequest]);

  const setTicketFsm = useCallback((rid: string, next: TicketStatus) => {
    setTicketFsmByRequest((prev) => ({ ...prev, [rid]: next }));
  }, []);

  useEffect(() => {
    // 当从工单详情进入工作台时：绑定该工单参数并重置工作台状态，避免跨工单残留。
    if (view.kind !== 'console') return;
    if (!view.requestId) return;
    let cancelled = false;
    (async () => {
      try {
        const payload = await getRequest(view.requestId!);
        if (cancelled) return;
        const req = payload.request;
        setFlow((prev) => ({
          ...prev,
          direction: req.direction,
          count: req.count,
          dept: req.dept,
          gpuType: req.gpuType || prev.gpuType,
          idc: req.idc || '',
          zone: req.zone || '',
          emergency: req.emergency,
        }));
        // 进入工单绑定工作台：要求重新接入环境快照、重新确认策略与执行
        setHosts([]);
        setPods([]);
        setPendingFlow(null);
        setIntentDraft(null);
        setIntentConfirmOpen(false);
        setExecConfirmOpen(false);
        setExecApproved(false);
        setLinked(false);
      } catch {
        // 拉取失败时不阻塞页面；工作台仍可手动操作
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [view]);

  const refreshQueue = async () => {
    setQueueBusy(true);
    setQueueErr(null);
    try {
      setQueue(await listRequests({ limit: 100 }));
    } catch (e) {
      setQueueErr(e instanceof Error ? e.message : '列表加载失败，请稍后重试');
    } finally {
      setQueueBusy(false);
    }
  };

  const getMockSlaHoursLeft = (id: string): number => {
    let h = 0;
    for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    const buckets = [2, 4, 6, 8, 12, 18, 24, 36];
    return buckets[h % buckets.length];
  };

  const getSlaBadge = (id: string) => {
    const hours = getMockSlaHoursLeft(id);
    if (hours <= 2) return { text: `🔴 紧急 · 剩 ${hours} 小时`, cls: 'border-red-200 bg-red-50 text-red-700' };
    if (hours <= 12) return { text: `🟡 警告 · 剩 ${hours} 小时`, cls: 'border-amber-200 bg-amber-50 text-amber-800' };
    return { text: `🟢 正常 · 剩 ${hours} 小时`, cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
  };

  useEffect(() => {
    if (view.kind === 'queue') void refreshQueue();
  }, [view.kind]);

  useEffect(() => {
    // 任何“未绑定工单的工作台”都强制回到队列，保证入口一致
    if (view.kind === 'console' && !view.requestId) {
      setView({ kind: 'queue' });
    }
  }, [view]);

  const hasBothCsv = hosts.length > 0 && pods.length > 0;
  const effectiveFlow = pendingFlow ?? flow;

  const runAgentCsvAnalyze = useCallback(async () => {
    agentCsvAbortRef.current?.abort();
    const ac = new AbortController();
    agentCsvAbortRef.current = ac;
    setAgentCsv({ loading: true, error: null, result: null });
    try {
      const { hostsCsv, podsCsv } = await getCsvTextsForAgent(hosts, pods);
      if (!hostsCsv.trim() || !podsCsv.trim()) {
        setAgentCsv({
          loading: false,
          error: '宿主机或 Pod CSV 为空，请先上传或加载样例。',
          result: null,
        });
        return;
      }
      const intent_context = JSON.stringify(effectiveFlow);
      const result = await analyzeClusterCsv(
        {
          hosts_csv: hostsCsv,
          pods_csv: podsCsv,
          intent_context,
          prompt_constraints: agentCsvPromptConstraints.trim() || undefined,
        },
        { signal: ac.signal },
      );
      setAgentCsv({ loading: false, error: null, result });
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') {
        setAgentCsv((prev) => ({ ...prev, loading: false }));
        return;
      }
      setAgentCsv({
        loading: false,
        error: e instanceof Error ? e.message : '分析失败',
        result: null,
      });
    } finally {
      if (agentCsvAbortRef.current === ac) agentCsvAbortRef.current = null;
    }
  }, [hosts, pods, effectiveFlow, agentCsvPromptConstraints]);

  const onIntentParsed = useCallback(
    (r: ParseIntentResult) => {
      const next: FlowConfig = {
        ...flow,
        direction: r.direction,
        count: r.count,
        dept: r.dept || flow.dept,
      };
      const g = normalizeGpuTypeFromIntent(r.gpu_type ?? undefined);
      if (g !== undefined) next.gpuType = g;
      if (r.emergency !== undefined && r.emergency !== null) next.emergency = r.emergency;
      setPendingFlow(next);
      setIntentDraft(next);
      setIntentConfirmOpen(true);
    },
    [flow],
  );

  const scores = useCalculateScores(hosts, pods, effectiveFlow);
  const recommendTopK = Math.min(50, Math.max(1, effectiveFlow.count));

  const execRunKey = useMemo(() => {
    if (activeTicketStatus === 'COMPLETED') return '';
    if (!linked || !execApproved || !scores.length) return '';
    const a = scores[0]?.ip ?? '';
    const b = scores[1]?.ip ?? a;
    return `${a}|${b}|${recommendTopK}`;
  }, [linked, execApproved, scores, recommendTopK, activeTicketStatus]);

  useEffect(() => {
    // 进度条状态机：必须覆盖「双表已就绪但候选为 0」分支，否则 stage 会卡在初始 WAIT_CSV
    setPipe((prev) => {
      if (!hasBothCsv) {
        return { ...prev, stage: 'WAIT_CSV', at: Date.now(), detail: undefined };
      }
      // 意图解析请求进行中 / 显式错误态：不要被「双表已就绪」覆盖
      if (prev.stage === 'PARSING' || prev.stage === 'ERROR') {
        return prev;
      }
      if (intentConfirmOpen || pendingFlow != null) {
        return {
          ...prev,
          stage: 'WAIT_CONFIRM',
          at: Date.now(),
          detail: '待确认',
        };
      }
      if (scores.length > 0) {
        if (
          linked &&
          prev.cotTotal > 0 &&
          (prev.cotLoadingIp != null || prev.cotDone < prev.cotTotal)
        ) {
          return {
            ...prev,
            stage: 'COT',
            at: Date.now(),
            detail: `推理说明生成 ${prev.cotDone}/${prev.cotTotal}`,
          };
        }
        return {
          ...prev,
          stage: execApproved ? 'READY' : 'RANKED',
          at: Date.now(),
          detail: undefined,
        };
      }
      if (linked) {
        return {
          ...prev,
          stage: 'NO_CANDIDATES',
          at: Date.now(),
          detail: '当前策略下无可用节点，请核对 GPU 型号、部门字段与数据完整性',
        };
      }
      return {
        ...prev,
        stage: 'CSV_READY',
        at: Date.now(),
        detail: '环境快照已就绪，请在 Copilot 中描述算力调度需求',
      };
    });
  }, [
    hasBothCsv,
    intentConfirmOpen,
    pendingFlow,
    scores.length,
    linked,
    execApproved,
    pipe.cotDone,
    pipe.cotTotal,
    pipe.cotLoadingIp,
  ]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="border-b border-border bg-muted/30 pb-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-card text-primary">
                <Cog className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-sm font-semibold text-foreground">调度运营台</CardTitle>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled
              >
                <FileText className="mr-2 h-4 w-4" />
                调度工作台（从工单进入）
              </Button>
              <Button
                type="button"
                variant={view.kind === 'queue' ? 'default' : 'outline'}
                onClick={() => setView({ kind: 'queue' })}
              >
                <ClipboardList className="mr-2 h-4 w-4" />
                工单队列
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4">
          {view.kind === 'queue' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[12px] font-medium text-foreground">SLA 作战视图</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">按剩余 SLA 与业务线优先级快速分拣</div>
                </div>
                <Button type="button" variant="outline" disabled={queueBusy} onClick={() => void refreshQueue()}>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  刷新
                </Button>
              </div>
              {queueErr && <div className="text-[12px] text-destructive">{queueErr}</div>}
              {queue.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-6 text-[12px] text-muted-foreground">
                  暂无工单。请先在「业务申请门户」提交申请，再回到此处受理。
                </div>
              ) : (
                <div className="grid gap-3">
                  {queue.map((it) => {
                    const vip = (it.dept || '').includes('搜推');
                    const sla = getSlaBadge(it.id);
                    return (
                      <button
                        key={it.id}
                        type="button"
                        className="group flex w-full items-start justify-between gap-4 rounded-2xl border border-border bg-card px-5 py-4 text-left shadow-sm transition hover:-translate-y-[1px] hover:bg-muted/10 hover:shadow-md"
                        onClick={() => setView({ kind: 'process', id: it.id })}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="truncate text-[14px] font-semibold text-foreground">{it.title}</div>
                            {vip && (
                              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                👑 P0 业务线
                              </span>
                            )}
                            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${sla.cls}`}>
                              {sla.text}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                            <span className="rounded-full border border-border bg-muted/20 px-2 py-0.5">{it.dept}</span>
                            <span>· {it.direction === 'serving_to_train' ? '在线→离线' : '离线→在线'}</span>
                            <span>· {it.gpuType || '不限'}</span>
                            <span>· {it.count} 台</span>
                            {it.idc || it.zone ? <span>· {it.idc || '—'}/{it.zone || '—'}</span> : null}
                            <span className={it.emergency ? 'text-red-700' : ''}>{it.emergency ? '· 强保障' : '· 无损'}</span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-[11px] font-medium text-muted-foreground">{it.status}</div>
                          <div className="mt-1 font-mono text-[10px] text-muted-foreground/70">{it.id}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : view.kind === 'process' ? (
            <AdminProcessPage
              id={view.id}
              onBack={() => setView({ kind: 'queue' })}
              onJumpConsole={() => setView({ kind: 'console', requestId: view.id })}
              onAfterChange={() => void refreshQueue()}
            />
          ) : (
            <div className="space-y-6">
              {activeTicketStatus === 'COMPLETED' ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-6 py-8 text-center">
                  <div className="text-sm font-semibold text-emerald-900">本工单调度会话已闭环（COMPLETED）</div>
                  <p className="mt-2 text-[12px] leading-relaxed text-emerald-800">
                    沙箱演练已完成。生产环境需接入集群控制面、变更审批与审计。
                  </p>
                </div>
              ) : activeTicketStatus === 'PENDING_REVIEW' && view.requestId ? (
                <div className="rounded-lg border border-dashed border-primary/35 bg-primary/[0.06] p-5 space-y-3">
                  <div className="text-[12px] font-semibold text-foreground">待受理 · 工单生命周期卡点</div>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    受理前仅允许本操作；受理后进入「方案评估中」，方可接入环境快照、Copilot 与推荐候选画布。
                  </p>
                  <Button
                    type="button"
                    className="w-full sm:w-auto"
                    onClick={() => setTicketFsm(view.requestId!, 'EVALUATING')}
                  >
                    📥 受理并进行智能选机
                  </Button>
                </div>
              ) : (
                <>
              <div className="rounded-md border border-border bg-muted/20 px-4 py-2.5 text-[12px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-muted-foreground">
                    <span className="mr-2 rounded border border-border bg-card px-2 py-0.5 text-[10px] text-foreground">
                      {TICKET_STATUS_LABEL[activeTicketStatus]}
                    </span>
                    <span className="font-medium text-foreground">
                      {pipe.stage === 'WAIT_CSV'
                        ? '① 环境快照接入'
                        : pipe.stage === 'CSV_READY'
                          ? '② Copilot 描述需求'
                          : pipe.stage === 'PARSING'
                            ? '意图解析中…'
                            : pipe.stage === 'WAIT_CONFIRM'
                              ? '③ 待确认策略草案'
                              : pipe.stage === 'RANKED'
                                ? '④ 候选已排序'
                                : pipe.stage === 'NO_CANDIDATES'
                                  ? '无可用候选'
                                  : pipe.stage === 'COT'
                                    ? '推理说明生成中…'
                                    : pipe.stage === 'READY'
                                      ? '⑤ 可执行演练'
                                      : pipe.stage === 'ERROR'
                                        ? '意图解析失败'
                                        : '—'}
                    </span>
                    {(pipe.stage === 'NO_CANDIDATES' || pipe.stage === 'ERROR') && pipe.detail ? (
                      <span className="ml-2 max-w-[min(100%,420px)] truncate text-[11px] text-muted-foreground" title={pipe.detail}>
                        {pipe.detail}
                      </span>
                    ) : null}
                  </div>
                  {pipe.stage === 'COT' && (
                    <div className="text-[11px] text-muted-foreground font-mono">
                      {pipe.cotDone}/{pipe.cotTotal}
                    </div>
                  )}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{
                      width:
                        pipe.stage === 'WAIT_CSV'
                          ? '15%'
                          : pipe.stage === 'CSV_READY'
                            ? '40%'
                            : pipe.stage === 'PARSING'
                              ? '35%'
                              : pipe.stage === 'WAIT_CONFIRM'
                                ? '50%'
                                : pipe.stage === 'RANKED'
                                  ? '70%'
                                  : pipe.stage === 'NO_CANDIDATES'
                                    ? '58%'
                                    : pipe.stage === 'COT'
                                      ? `${70 + Math.min(29, Math.round((pipe.cotTotal ? (pipe.cotDone / pipe.cotTotal) : 0) * 29))}%`
                                      : pipe.stage === 'READY'
                                        ? '100%'
                                        : pipe.stage === 'ERROR'
                                          ? '25%'
                                          : '20%',
                    }}
                  />
                </div>
              </div>
              <div
                id="data-uploader-anchor"
                className={cn('scroll-mt-24', activeTicketStatus === 'WAITING_USER_ACTION' && 'pointer-events-none opacity-70')}
              >
                <DataUploader
                  recommendTopK={recommendTopK}
                  hosts={hosts}
                  pods={pods}
                  highlightMissing={!hasBothCsv}
                  onHosts={setHosts}
                  onPods={setPods}
                />
              </div>
              {hasBothCsv && (
                <details className="rounded-lg border border-border bg-card">
                  <summary className="cursor-pointer select-none px-4 py-2.5 text-[13px] font-medium text-muted-foreground hover:bg-muted/30">
                    <span className="inline-flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-primary" />
                      环境快照智能解读（可选）
                    </span>
                  </summary>
                  <div className="space-y-3 border-t border-border px-4 pb-4 pt-3">
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      经网关对双表原文做语义摘要与字段歧义提示，与下方「推荐候选」的确定性打分无关，可对照使用。
                    </p>
                    <label className="block space-y-1.5">
                      <textarea
                        className="min-h-[64px] w-full resize-y rounded-md border border-border bg-card px-2.5 py-2 text-[12px] text-foreground placeholder:text-muted-foreground"
                        placeholder="可选：补充组织内约束或希望模型重点关注的字段"
                        value={agentCsvPromptConstraints}
                        onChange={(e) => setAgentCsvPromptConstraints(e.target.value)}
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={agentCsv.loading}
                        onClick={() => void runAgentCsvAnalyze()}
                      >
                        {agentCsv.loading ? '分析中…' : '发起解读'}
                      </Button>
                      {agentCsv.loading && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => agentCsvAbortRef.current?.abort()}
                        >
                          停止
                        </Button>
                      )}
                    </div>
                    {agentCsv.error && (
                      <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[12px] text-destructive">
                        {agentCsv.error}
                      </div>
                    )}
                    {agentCsv.result && (
                      <div className="space-y-2">
                        <div className="text-[11px] text-muted-foreground">
                          {agentCsv.result.max_chars_budget}
                          {agentCsv.result.hosts_truncated || agentCsv.result.pods_truncated ? (
                            <span className="ml-2 text-amber-800">· 内容已截断</span>
                          ) : null}
                        </div>
                        <pre className="max-h-60 overflow-auto rounded-md border border-border bg-muted/30 p-3 text-[11px] leading-relaxed">
                          {JSON.stringify(agentCsv.result.analysis, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                </details>
              )}

              <div className="grid gap-6 xl:grid-cols-2">
                <ChatPanel
                  canSendIntent={hasBothCsv && activeTicketStatus === 'EVALUATING'}
                  interactionLocked={activeTicketStatus === 'WAITING_USER_ACTION'}
                  lockedReason="已锁定：等待业务方按协同通知释放资源。演示环境可在下方点击「业务方已确认」以继续。"
                  onIntentParsed={onIntentParsed}
                  onStageChange={(s, detail) => {
                    if (s === 'parsing') setPipe((p) => ({ ...p, stage: 'PARSING', at: Date.now(), detail }));
                    if (s === 'parsed') setPipe((p) => ({ ...p, stage: 'WAIT_CONFIRM', at: Date.now(), detail }));
                    if (s === 'error') setPipe((p) => ({ ...p, stage: 'ERROR', at: Date.now(), detail }));
                  }}
                />

                <div className="min-w-0 space-y-4">
                  <AgentFlowSummary flow={pendingFlow ?? flow} linked={linked} pending={!linked && pendingFlow != null} />
                  <ScoreBoard
                    candidates={scores}
                    topK={recommendTopK}
                    flow={effectiveFlow}
                    linked={linked && activeTicketStatus === 'EVALUATING'}
                    agentic
                    autoCotCount={3}
                    onCotProgress={(p) =>
                      setPipe((prev) => ({
                        ...prev,
                        cotDone: p.done,
                        cotTotal: p.total,
                        cotLoadingIp: p.loadingIp,
                      }))
                    }
                  />
                  {execRunKey ? (
                    <AgentExecPanel
                      runKey={execRunKey}
                      primaryIp={scores[0]?.ip}
                      fallbackIp={scores[1]?.ip ?? scores[0]?.ip}
                      onSimulationComplete={() => {
                        if (activeRequestId) {
                          setTicketFsm(activeRequestId, 'COMPLETED');
                          setExecApproved(false);
                        }
                      }}
                    />
                  ) : null}
                </div>
              </div>

              <details className="rounded-lg border border-border bg-card text-sm">
                <summary className="cursor-pointer select-none px-4 py-2.5 font-medium text-muted-foreground hover:bg-muted/30">
                  高级选项：手动调整算力流转策略
                </summary>
                <div className="border-t border-border p-4">
                  <FlowConfigPanel flow={flow} pods={pods} onChange={setFlow} linked={linked} />
                </div>
              </details>

              <div className="rounded-lg border border-primary/20 bg-primary/[0.04] p-4 space-y-3">
                <div className="text-[11px] font-medium text-foreground">工单交互卡点（状态驱动）</div>
                {activeTicketStatus === 'EVALUATING' && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-[11px] text-muted-foreground">
                      确认推荐方案后，锁定并通知业务方释放资源。
                    </p>
                    <Button
                      type="button"
                      disabled={!linked || scores.length === 0}
                      onClick={() => view.requestId && setTicketFsm(view.requestId, 'WAITING_USER_ACTION')}
                    >
                      📩 锁定方案，通知业务方配合释放
                    </Button>
                  </div>
                )}
                {activeTicketStatus === 'WAITING_USER_ACTION' && (
                  <div className="space-y-2">
                    <Button type="button" className="w-full" disabled variant="outline">
                      ⏳ 等待业务方释放资源…
                    </Button>
                    <button
                      type="button"
                      className="text-[11px] text-primary underline-offset-2 hover:underline"
                      onClick={() => view.requestId && setTicketFsm(view.requestId, 'READY_FOR_EXECUTION')}
                    >
                      演示：业务方已确认释放（Mock）
                    </button>
                  </div>
                )}
                {activeTicketStatus === 'READY_FOR_EXECUTION' && (
                  <div className="space-y-2">
                    <p className="text-[11px] text-muted-foreground">确认后将弹出执行前校验，并打开沙箱终端回放。</p>
                    <Button type="button" className="w-full bg-primary" onClick={() => setExecConfirmOpen(true)}>
                      🚀 确认执行 Cordon 与流转
                    </Button>
                  </div>
                )}
              </div>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>
      <SafetyConfirmModal
        open={intentConfirmOpen}
        title="确认意图与策略草案"
        description="系统已根据 Copilot 对话完成意图解析。请核对并修正关键字段，确认后生成算力流转策略与推荐候选。"
        confirmText="确认并生成推荐候选"
        cancelText="暂不确认"
        onClose={() => {
          // 关键修复：关闭确认弹窗代表本轮意图不落盘，清除 pending，避免界面“卡在高亮预览”
          setIntentConfirmOpen(false);
          setPendingFlow(null);
          setIntentDraft(null);
        }}
        onConfirm={() => {
          if (intentDraft) {
            setFlow(intentDraft);
            setPendingFlow(null);
            setIntentDraft(null);
            setLinked(true);
            setExecApproved(false);
          }
          setIntentConfirmOpen(false);
        }}
      >
        {intentDraft && (
          <div className="space-y-3 rounded-md border border-border bg-muted/20 p-3 text-[12px]">
            <div className="grid gap-1">
              <label className="text-muted-foreground">算力流转方向</label>
              <select
                value={intentDraft.direction}
                onChange={(e) =>
                  setIntentDraft((prev) => (prev ? { ...prev, direction: e.target.value as FlowConfig['direction'] } : prev))
                }
                className="rounded-md border border-border bg-card px-2 py-1.5 text-foreground"
              >
                <option value="serving_to_train">在线 → 离线</option>
                <option value="train_to_serving">离线 → 在线</option>
              </select>
            </div>
            <div className="grid gap-1 sm:grid-cols-2 sm:gap-3">
              <label className="grid gap-1">
                <span className="text-muted-foreground">台数</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={intentDraft.count}
                  onChange={(e) =>
                    setIntentDraft((prev) =>
                      prev ? { ...prev, count: Math.max(1, Math.min(50, Number(e.target.value || 1))) } : prev,
                    )
                  }
                  className="rounded-md border border-border bg-card px-2 py-1.5 text-foreground"
                />
              </label>
              <label className="grid gap-1">
                <span className="text-muted-foreground">GPU 类型</span>
                <select
                  value={intentDraft.gpuType || ''}
                  onChange={(e) =>
                    setIntentDraft((prev) => (prev ? { ...prev, gpuType: e.target.value } : prev))
                  }
                  className="rounded-md border border-border bg-card px-2 py-1.5 text-foreground"
                >
                  <option value="">全部</option>
                  {GPU_TYPE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="grid gap-1">
              <span className="text-muted-foreground">需求方部门</span>
              <input
                value={intentDraft.dept}
                onChange={(e) => setIntentDraft((prev) => (prev ? { ...prev, dept: e.target.value } : prev))}
                className="rounded-md border border-border bg-card px-2 py-1.5 text-foreground"
              />
            </label>
            <label className="flex items-center gap-2 text-foreground">
              <input
                type="checkbox"
                checked={intentDraft.emergency}
                onChange={(e) => setIntentDraft((prev) => (prev ? { ...prev, emergency: e.target.checked } : prev))}
              />
              强保障调度（允许跨部门协调）
            </label>
          </div>
        )}
      </SafetyConfirmModal>

      <SafetyConfirmModal
        open={execConfirmOpen}
        title="执行前确认"
        description="算力流转策略与推荐候选已就绪。确认后将生成调度工单并启动执行演练（沙箱模拟，非真实变更集群）。"
        confirmText="🚀 确认目标靶机，生成调度工单（模拟）"
        cancelText="暂不执行"
        onClose={() => {
          setExecConfirmOpen(false);
        }}
        onConfirm={() => {
          setExecApproved(true);
          setExecConfirmOpen(false);
        }}
      />
    </div>
  );
}

function AdminProcessPage({
  id,
  onBack,
  onJumpConsole,
  onAfterChange,
}: {
  id: string;
  onBack: () => void;
  onJumpConsole: () => void;
  onAfterChange: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [data, setData] = useState<{ request: RequestItem; events: any[] } | null>(null);
  const [note, setNote] = useState('');

  const refresh = async () => {
    setBusy(true);
    setErr(null);
    try {
      setData(await getRequest(id));
    } catch (e) {
      setErr(e instanceof Error ? e.message : '加载失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, [id]);

  const setStatus = async (status: RequestItem['status']) => {
    setBusy(true);
    setErr(null);
    try {
      await updateRequestStatus(id, { status, message: note.trim() || undefined });
      setNote('');
      await refresh();
      onAfterChange();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '状态更新失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const addEvent = async () => {
    if (!note.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await addRequestEvent(id, { actor: 'admin', type: 'COMMENT', message: note.trim() });
      setNote('');
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '记录失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[12px] text-muted-foreground">工单处理：先沟通或退回补充材料，再锁定状态与执行</div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
            返回队列
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onJumpConsole}>
            打开调度工作台
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void refresh()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            刷新
          </Button>
        </div>
      </div>

      {err && <div className="text-[12px] text-destructive">{err}</div>}

      {!data ? (
        <div className="text-[12px] text-muted-foreground">{busy ? '加载中…' : '暂无数据'}</div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-md border border-border bg-card p-3 text-[12px]">
            <div className="text-[11px] text-muted-foreground">工单</div>
            <div className="mt-1 font-medium text-foreground">{data.request.title}</div>
            <div className="mt-2 grid gap-1 text-[11px] text-muted-foreground sm:grid-cols-2">
              <div>部门：{data.request.dept}</div>
              <div>状态：{data.request.status}</div>
              <div>方向：{data.request.direction === 'serving_to_train' ? '在线→离线' : '离线→在线'}</div>
              <div>
                资源：{data.request.gpuType || '不限'} · {data.request.count} 台
                {data.request.idc || data.request.zone
                  ? ` · 机房/Zone：${data.request.idc || '—'} / ${data.request.zone || '—'}`
                  : ''}
                {data.request.emergency ? ' · 强保障' : ' · 无损'}
              </div>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Button type="button" variant="outline" disabled={busy} onClick={() => void setStatus('TRIAGED')}>
              受理（TRIAGED）
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void setStatus('NEED_INFO')}>
              打回补充（NEED_INFO）
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void setStatus('APPROVED')}>
              批准（APPROVED）
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void setStatus('CANCELLED')}>
              取消（CANCELLED）
            </Button>
          </div>

          <div className="rounded-md border border-border bg-card p-3 text-[12px]">
            <div className="text-[11px] text-muted-foreground">管理员备注 / 沟通记录</div>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="填写备注"
                className="flex-1 rounded-md border border-border bg-card px-3 py-2 text-[12px] text-foreground"
              />
              <Button type="button" disabled={busy || !note.trim()} onClick={() => void addEvent()}>
                追加事件
              </Button>
            </div>
          </div>

          <div className="rounded-md border border-border bg-muted/20 p-3 text-[12px] text-muted-foreground">
            方案生成与候选推荐需至「调度工作台」完成环境快照接入；后续版本将支持在本页一站式完成。
          </div>
        </div>
      )}
    </div>
  );
}

