import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, PauseCircle } from 'lucide-react';

type RowStatus = 'pending' | 'running' | 'done' | 'blocked' | 'k8s';

type Row = { id: string; prefix: string; text: string; status: RowStatus };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Manus 风：动态执行轨。Double-Commit 卡点需人工确认后继续。
 */
export function LiveTimelineCard() {
  const [rows, setRows] = useState<Row[]>([
    { id: '1', prefix: '', text: '正在聚合宿主机与容器快照...', status: 'running' },
    { id: '2', prefix: '', text: 'Cost Model 评分完成', status: 'pending' },
    {
      id: '3',
      prefix: '',
      text: '触发 Double-Commit 核对卡点：需管理员最终确认',
      status: 'pending',
    },
    { id: '4', prefix: '', text: '调度信令已下发，等待 K8s 回执...', status: 'pending' },
  ]);

  const dcRef = useRef<(() => void) | null>(null);
  const waitDc = useCallback(
    () =>
      new Promise<void>((resolve) => {
        dcRef.current = () => {
          dcRef.current = null;
          resolve();
        };
      }),
    [],
  );

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      await sleep(900);
      if (cancelled) return;
      setRows((prev) =>
        prev.map((r) => {
          if (r.id === '1') return { ...r, prefix: '[✓]', status: 'done' };
          if (r.id === '2') return { ...r, status: 'running' };
          return r;
        }),
      );

      await sleep(1100);
      if (cancelled) return;
      setRows((prev) =>
        prev.map((r) => {
          if (r.id === '2') return { ...r, prefix: '[✓]', status: 'done' };
          if (r.id === '3') return { ...r, prefix: '[⏸️]', status: 'blocked' };
          return r;
        }),
      );

      await waitDc();
      if (cancelled) return;
      setRows((prev) =>
        prev.map((r) => {
          if (r.id === '3') return { ...r, prefix: '[✓]', status: 'done' };
          if (r.id === '4') return { ...r, prefix: '[⏳]', status: 'k8s' };
          return r;
        }),
      );

      await sleep(1600);
      if (cancelled) return;
      setRows((prev) => prev.map((r) => (r.id === '4' ? { ...r, prefix: '[✓]', status: 'done' } : r)));
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [waitDc]);

  const confirmDc = () => {
    dcRef.current?.();
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">
        Live Timeline · 执行轨
      </div>
      <ul className="mt-4 space-y-3">
        {rows.map((r) => (
          <li
            key={r.id}
            className="flex items-start gap-3 rounded-md border border-gray-100 bg-gray-50/80 px-3 py-2.5"
          >
            <span className="mt-0.5 shrink-0 text-gray-400">
              {r.status === 'running' || r.status === 'k8s' ? (
                <Loader2 className="h-4 w-4 animate-spin text-[hsl(var(--primary))]" />
              ) : r.status === 'blocked' ? (
                <PauseCircle className="h-4 w-4 text-amber-500" />
              ) : r.status === 'done' ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <span className="block h-4 w-4 rounded-full border border-gray-300 bg-white" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] leading-snug text-gray-800">
                <span className="font-mono text-[11px] text-gray-400">{r.prefix}</span> {r.text}
              </p>
              {r.status === 'blocked' && (
                <button
                  type="button"
                  onClick={confirmDc}
                  className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-100"
                >
                  Double-Commit 最终确认
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
