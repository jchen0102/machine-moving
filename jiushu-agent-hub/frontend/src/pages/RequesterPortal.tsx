import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ClipboardList, FileText, PlusCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { createRequest, getRequest, listRequests, type RequestItem, type RequestStatus } from '@/lib/requestsApi';
import { GPU_TYPE_OPTIONS } from '@/lib/gpuTypes';

type View = { kind: 'list' } | { kind: 'create' } | { kind: 'detail'; id: string };

const DEFAULT_CONSTRAINTS = {
  allowCrossDept: false,
  allowCrossGpu: false,
  interruptible: false,
};

function statusLabel(s: RequestStatus): string {
  switch (s) {
    case 'DRAFT':
      return '草稿';
    case 'SUBMITTED':
      return '待审核';
    case 'NEED_INFO':
      return '需补充';
    case 'TRIAGED':
      return '已受理';
    case 'PLAN_READY':
      return '方案就绪';
    case 'APPROVED':
      return '已批准';
    case 'EXECUTING':
      return '执行中';
    case 'SUCCEEDED':
      return '已完成';
    case 'FAILED':
      return '失败或已回滚';
    case 'CANCELLED':
      return '已取消';
  }
}

export function RequesterPortal() {
  const [view, setView] = useState<View>({ kind: 'list' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [items, setItems] = useState<RequestItem[]>([]);
  const [actionAck, setActionAck] = useState(false);

  const [title, setTitle] = useState('在线业务保障');
  const [dept, setDept] = useState('搜推');
  const [direction, setDirection] = useState<RequestItem['direction']>('serving_to_train');
  const [gpuType, setGpuType] = useState('H800');
  const [idc, setIdc] = useState('');
  const [zone, setZone] = useState('');
  const [count, setCount] = useState(4);
  const [emergency, setEmergency] = useState(true);
  const [allowCrossDept, setAllowCrossDept] = useState(false);
  const [allowCrossGpu, setAllowCrossGpu] = useState(false);
  const [interruptible, setInterruptible] = useState(false);
  const [evidence, setEvidence] = useState('');

  const constraints = useMemo(
    () => ({ allowCrossDept, allowCrossGpu, interruptible }),
    [allowCrossDept, allowCrossGpu, interruptible],
  );

  const refresh = async () => {
    setBusy(true);
    setErr(null);
    try {
      const data = await listRequests({ limit: 50 });
      setItems(data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '列表加载失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const created = await createRequest({
        title,
        dept,
        direction,
        gpuType: gpuType.trim() || '',
        idc: idc.trim(),
        zone: zone.trim(),
        count,
        emergency,
        constraints,
        evidence: evidence.trim() || undefined,
      });
      setView({ kind: 'detail', id: created.id });
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '提交失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  if (view.kind === 'detail') {
    return <RequesterRequestDetail id={view.id} onBack={() => setView({ kind: 'list' })} />;
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="border-b border-border bg-muted/30 pb-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-card text-primary">
                <ClipboardList className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-sm font-semibold text-foreground">业务申请与进度</CardTitle>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  提交算力调度需求、跟踪审批与执行结果（不展示具体节点与智能推荐指数）
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void refresh()}
                title="刷新"
              >
                <RefreshCw className="mr-2 h-4 w-4" />
                刷新
              </Button>
              <Button type="button" disabled={busy} onClick={() => setView({ kind: 'create' })}>
                <PlusCircle className="mr-2 h-4 w-4" />
                新建申请
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4">
          {!actionAck && (
            <div className="mb-4 rounded-2xl border border-orange-500/60 bg-orange-50 p-4 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-xl border border-orange-200 bg-white text-orange-600">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-foreground">🚨 资源腾挪配合请求</div>
                    <div className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                      需释放宿主机 <span className="font-mono text-foreground">[11.87.16.194]</span> 上的{' '}
                      <span className="font-mono text-foreground">[predictor-gpu]</span> 容器，共计{' '}
                      <span className="font-mono text-foreground">2</span> 卡。
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 justify-end">
                  <Button
                    type="button"
                    className="rounded-xl bg-emerald-600 text-white shadow-sm hover:bg-emerald-600/90"
                    onClick={() => setActionAck(true)}
                  >
                    ✅ 确认我已释放资源
                  </Button>
                </div>
              </div>
            </div>
          )}

          {err && <div className="mb-3 text-[12px] text-destructive">{err}</div>}

          {view.kind === 'create' ? (
            <div className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2">
                <label className="grid gap-1 text-[12px]">
                  <span className="text-muted-foreground">申请标题</span>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="rounded-md border border-border bg-card px-3 py-2 text-foreground"
                  />
                </label>
                <label className="grid gap-1 text-[12px]">
                  <span className="text-muted-foreground">需求部门</span>
                  <input
                    value={dept}
                    onChange={(e) => setDept(e.target.value)}
                    className="rounded-md border border-border bg-card px-3 py-2 text-foreground"
                  />
                </label>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <label className="grid gap-1 text-[12px]">
                  <span className="text-muted-foreground">流转方向</span>
                  <select
                    value={direction}
                    onChange={(e) => setDirection(e.target.value as RequestItem['direction'])}
                    className="rounded-md border border-border bg-card px-3 py-2 text-foreground"
                  >
                    <option value="serving_to_train">在线 → 离线</option>
                    <option value="train_to_serving">离线 → 在线</option>
                  </select>
                </label>
                <label className="grid gap-1 text-[12px]">
                  <span className="text-muted-foreground">GPU 类型</span>
                  <select
                    value={gpuType}
                    onChange={(e) => setGpuType(e.target.value)}
                    className="rounded-md border border-border bg-card px-3 py-2 text-foreground"
                  >
                    {GPU_TYPE_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                    <option value="">不限</option>
                  </select>
                </label>
                <label className="grid gap-1 text-[12px]">
                  <span className="text-muted-foreground">数量（台）</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={count}
                    onChange={(e) => setCount(Math.max(1, Math.min(50, Number(e.target.value || 1))))}
                    className="rounded-md border border-border bg-card px-3 py-2 text-foreground"
                  />
                </label>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <label className="grid gap-1 text-[12px]">
                  <span className="text-muted-foreground">机房（可选，与 Pod 表「机房」列对齐）</span>
                  <input
                    value={idc}
                    onChange={(e) => setIdc(e.target.value)}
                    placeholder="如：廊坊A"
                    className="rounded-md border border-border bg-card px-3 py-2 text-foreground"
                  />
                </label>
                <label className="grid gap-1 text-[12px]">
                  <span className="text-muted-foreground">Zone / 可用区（可选）</span>
                  <input
                    value={zone}
                    onChange={(e) => setZone(e.target.value)}
                    placeholder="如：zone-a"
                    className="rounded-md border border-border bg-card px-3 py-2 text-foreground"
                  />
                </label>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <label className="flex items-center gap-2 text-[12px] text-foreground">
                  <input type="checkbox" checked={emergency} onChange={(e) => setEmergency(e.target.checked)} />
                  强保障调度（应急）
                </label>
                <label className="flex items-center gap-2 text-[12px] text-foreground">
                  <input
                    type="checkbox"
                    checked={allowCrossDept}
                    onChange={(e) => setAllowCrossDept(e.target.checked)}
                  />
                  允许跨部门协调资源
                </label>
                <label className="flex items-center gap-2 text-[12px] text-foreground">
                  <input
                    type="checkbox"
                    checked={interruptible}
                    onChange={(e) => setInterruptible(e.target.checked)}
                  />
                  允许可中断/抢占
                </label>
              </div>

              <label className="flex items-center gap-2 text-[12px] text-foreground">
                <input type="checkbox" checked={allowCrossGpu} onChange={(e) => setAllowCrossGpu(e.target.checked)} />
                允许跨 GPU 机型替代
              </label>

              <label className="grid gap-1 text-[12px]">
                <span className="text-muted-foreground">证明材料/说明（可选）</span>
                <textarea
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                  rows={4}
                  className="rounded-md border border-border bg-card px-3 py-2 text-foreground"
                  placeholder="例如：压测曲线、活动说明、故障单号、预计峰值 QPS 等"
                />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" disabled={busy || !title.trim() || !dept.trim()} onClick={() => void submit()}>
                  提交申请
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => setView({ kind: 'list' })}>
                  返回列表
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {items.length === 0 ? (
                <div className="rounded-md border border-dashed border-border bg-muted/20 p-4 text-[12px] text-muted-foreground">
                  暂无申请记录。点击右上角「新建申请」创建首条工单。
                </div>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border">
                  {items.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-muted/20"
                      onClick={() => setView({ kind: 'detail', id: it.id })}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-medium text-foreground">{it.title}</div>
                        <div className="mt-1 text-[11px] text-muted-foreground">
                          {it.dept} · {it.direction === 'serving_to_train' ? '在线→离线' : '离线→在线'} ·{' '}
                          {it.gpuType || '不限'} · {it.count} 台
                          {it.idc || it.zone ? ` · ${it.idc || '—'}/${it.zone || '—'}` : ''}
                          {it.emergency ? ' · 强保障' : ' · 无损'}
                        </div>
                      </div>
                      <div className="shrink-0 text-[11px] text-muted-foreground">{statusLabel(it.status)}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function RequesterRequestDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [data, setData] = useState<{ request: RequestItem; events: any[] } | null>(null);

  useEffect(() => {
    const run = async () => {
      setBusy(true);
      setErr(null);
      try {
        setData(await getRequest(id));
      } catch (e) {
        setErr(e instanceof Error ? e.message : '详情加载失败，请稍后重试');
      } finally {
        setBusy(false);
      }
    };
    void run();
  }, [id]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="border-b border-border bg-muted/30 pb-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-card text-primary">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <CardTitle className="truncate text-sm font-semibold text-foreground">
                  申请详情 {data?.request ? `· ${data.request.title}` : ''}
                </CardTitle>
                <p className="mt-0.5 text-[11px] text-muted-foreground">状态追踪与沟通记录（业务视角）</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
                返回列表
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4">
          {err && <div className="mb-3 text-[12px] text-destructive">{err}</div>}
          {!data ? (
            <div className="text-[12px] text-muted-foreground">{busy ? '加载中…' : '暂无数据'}</div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-md border border-border bg-card p-3 text-[12px]">
                <div className="text-[11px] text-muted-foreground">当前状态</div>
                <div className="mt-1 font-medium text-foreground">{statusLabel(data.request.status)}</div>
              </div>
              <div className="rounded-md border border-border bg-card p-3 text-[12px]">
                <div className="text-[11px] text-muted-foreground">关键字段</div>
                <div className="mt-2 grid gap-1 text-foreground">
                  <div>部门：{data.request.dept}</div>
                  <div>方向：{data.request.direction === 'serving_to_train' ? '在线→离线' : '离线→在线'}</div>
                  <div>
                    资源：{data.request.gpuType || '不限'} · {data.request.count} 台
                    {data.request.idc || data.request.zone ? (
                      <>
                        {' '}
                        · 机房/Zone：{(data.request.idc || '—') + ' / ' + (data.request.zone || '—')}
                      </>
                    ) : null}
                  </div>
                  <div>
                    调度模式：{data.request.emergency ? '强保障调度（允许跨部门协调）' : '无损调度（仅限本部门腾挪）'}
                  </div>
                </div>
              </div>
              <div className="rounded-md border border-border bg-card p-3 text-[12px]">
                <div className="text-[11px] text-muted-foreground">流转记录</div>
                <div className="mt-2 space-y-2">
                  {data.events.length === 0 ? (
                    <div className="text-muted-foreground">暂无事件</div>
                  ) : (
                    data.events.map((ev: any) => (
                      <div key={ev.id} className="rounded-md border border-border bg-muted/20 px-3 py-2">
                        <div className="text-[11px] text-muted-foreground">
                          {new Date(ev.at).toLocaleString()} · {ev.actor} · {ev.type}
                        </div>
                        {ev.message ? <div className="mt-1 text-foreground">{ev.message}</div> : null}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

