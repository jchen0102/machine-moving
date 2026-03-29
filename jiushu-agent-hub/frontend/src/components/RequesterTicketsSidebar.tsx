import { useMemo } from 'react';
import { ClipboardList, Loader2, RefreshCw } from 'lucide-react';
import {
  type RequestEvent,
  type RequestItem,
  type RequestStatus,
  REQUEST_STATUS_LABEL,
} from '@/lib/requestsApi';

export type RequesterSessionListItem = {
  id: string;
  title: string;
  status: string;
  subtitle?: string;
};

function statusStyle(s: RequestStatus): string {
  switch (s) {
    case 'SUCCEEDED':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'FAILED':
    case 'CANCELLED':
      return 'border-red-200 bg-red-50 text-red-800';
    case 'EXECUTING':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'SUBMITTED':
    case 'TRIAGED':
    case 'PLAN_READY':
    case 'APPROVED':
      return 'border-blue-200 bg-blue-50 text-blue-800';
    default:
      return 'border-gray-200 bg-gray-50 text-gray-700';
  }
}

function formatTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

type Props = {
  sessions: RequesterSessionListItem[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  requests: RequestItem[];
  loading: boolean;
  onRefresh: () => void;
  detail: { request: RequestItem; events: RequestEvent[] } | null;
  detailLoading: boolean;
  /** 与后端详情面板对应的工单 id（Mock / 发起新需求 为 null） */
  detailTargetId: string | null;
};

export function RequesterTicketsSidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  requests,
  loading,
  onRefresh,
  detail,
  detailLoading,
  detailTargetId,
}: Props) {
  const requestMeta = useMemo(() => {
    const m = new Map<string, RequestItem>();
    for (const r of requests) m.set(r.id, r);
    return m;
  }, [requests]);

  return (
    <aside className="flex max-h-[min(880px,calc(100vh-120px))] min-h-[min(400px,calc(100vh-120px))] w-full shrink-0 flex-col overflow-hidden rounded-lg border border-[hsl(var(--border))] bg-white shadow-sm lg:w-80">
      <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <ClipboardList className="h-4 w-4 shrink-0 text-[hsl(var(--primary))]" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-gray-900">我的会话</div>
            <p className="truncate text-[10px] text-gray-500">每条会话独立聊天流 · 含 Mock 演示</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-[10px] font-medium text-gray-600 shadow-sm transition hover:bg-gray-50 disabled:opacity-50"
          title="刷新工单列表"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          刷新
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto p-2">
          {loading && sessions.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-gray-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              加载中…
            </div>
          ) : (
            <ul className="space-y-1.5">
              {sessions.map((row) => {
                const remote = requestMeta.get(row.id);
                const badgeCls = remote ? statusStyle(remote.status) : 'border-gray-200 bg-gray-50 text-gray-600';
                const badgeText = remote ? REQUEST_STATUS_LABEL[remote.status] : row.status;
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => onSelectSession(row.id)}
                      className={`w-full rounded-md border px-2.5 py-2 text-left transition ${
                        activeSessionId === row.id
                          ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))]/8 shadow-sm'
                          : 'border-gray-100 bg-white hover:border-gray-200 hover:bg-gray-50/80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="line-clamp-2 text-[11px] font-medium leading-snug text-gray-900">{row.title}</span>
                        <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-medium ${badgeCls}`}>
                          {badgeText}
                        </span>
                      </div>
                      {row.subtitle ? (
                        <div className="mt-1 text-[10px] text-gray-400">{row.subtitle}</div>
                      ) : null}
                      {remote ? (
                        <div className="mt-0.5 font-mono text-[10px] text-gray-400">{remote.id}</div>
                      ) : null}
                      {remote ? (
                        <div className="mt-0.5 text-[10px] text-gray-500">
                          {remote.dept} · {remote.direction === 'serving_to_train' ? '在线→离线' : '离线→在线'} ·{' '}
                          {remote.gpuType} ×{remote.count}
                        </div>
                      ) : null}
                      {remote ? (
                        <div className="mt-0.5 text-[10px] text-gray-400">更新 {formatTime(remote.updatedAt)}</div>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {detailTargetId && (
          <div className="max-h-[40%] shrink-0 overflow-y-auto border-t border-gray-100 bg-gray-50/60 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">工单详情</div>
            {detailLoading || !detail ? (
              <div className="mt-3 flex items-center gap-2 text-[11px] text-gray-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                载入事件…
              </div>
            ) : (
              <>
                <div className="mt-2 space-y-1 text-[11px] text-gray-700">
                  <div>
                    <span className="text-gray-400">状态 </span>
                    <span
                      className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium ${statusStyle(detail.request.status)}`}
                    >
                      {REQUEST_STATUS_LABEL[detail.request.status]}
                    </span>
                  </div>
                  <p className="text-gray-600">{detail.request.title}</p>
                  {detail.request.evidence ? (
                    <p className="border-l-2 border-gray-200 pl-2 text-[10px] text-gray-500">{detail.request.evidence}</p>
                  ) : null}
                </div>
                {detail.events.length > 0 ? (
                  <ul className="mt-3 space-y-2 border-t border-gray-200/80 pt-3">
                    {detail.events.slice(-8).map((ev) => (
                      <li key={ev.id} className="text-[10px] leading-relaxed text-gray-600">
                        <span className="font-mono text-gray-400">{formatTime(ev.at)}</span>
                        <span className="mx-1 text-gray-300">·</span>
                        <span className="font-medium text-gray-700">{ev.type}</span>
                        {ev.message ? <span className="mt-0.5 block text-gray-500">{ev.message}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-[10px] text-gray-400">暂无事件记录</p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
