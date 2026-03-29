import { useEffect, useMemo, useRef, useState } from 'react';
import { Brain, ChevronDown, Loader2 } from 'lucide-react';
import { generateCot } from '@/lib/api';
import type { FlowConfig, ScoredCandidate } from '@/types';
import { toScoreDetails } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type Props = {
  candidates: ScoredCandidate[];
  topK: number;
  flow: FlowConfig;
  /** Agent 模式：自动为 TopN 拉取 CoT，无需点击展开 */
  agentic?: boolean;
  /** 已完成意图解析后再自动拉取 */
  linked: boolean;
  autoCotCount?: number;
  /** 上报 CoT 进度（done/total/当前 loading ip）用于进度条 */
  onCotProgress?: (p: { done: number; total: number; loadingIp: string | null }) => void;
};

export function ScoreBoard({
  candidates,
  topK,
  flow,
  agentic = true,
  linked,
  autoCotCount = 3,
  onCotProgress,
}: Props) {
  const rows = candidates.slice(0, topK);
  const [cotCache, setCotCache] = useState<Record<string, string>>({});
  const [loadingIp, setLoadingIp] = useState<string | null>(null);
  const [cotErr, setCotErr] = useState<Record<string, string>>({});
  const abortRef = useRef<AbortController | null>(null);

  const cotTotal = useMemo(() => {
    if (!agentic || !linked) return 0;
    return Math.min(autoCotCount, Math.min(topK, candidates.length));
  }, [agentic, linked, autoCotCount, topK, candidates.length]);

  useEffect(() => {
    onCotProgress?.({ done: Object.keys(cotCache).length, total: cotTotal, loadingIp });
  }, [cotCache, cotTotal, loadingIp, onCotProgress]);

  const flowKey = useMemo(
    () =>
      `${flow.dept}|${flow.count}|${flow.direction}|${flow.gpuType}|${flow.idc}|${flow.zone}|${flow.emergency}|${flow.quickMigrateDeptKeywords}`,
    [
      flow.dept,
      flow.count,
      flow.direction,
      flow.gpuType,
      flow.idc,
      flow.zone,
      flow.emergency,
      flow.quickMigrateDeptKeywords,
    ]
  );

  const candidateSig = useMemo(
    () =>
      candidates
        .slice(0, topK)
        .map((c) => `${c.ip}:${c.totalScore.toFixed(2)}`)
        .join('|'),
    [candidates, topK]
  );

  useEffect(() => {
    if (!agentic || !linked) return;
    const slice = candidates.slice(0, topK).slice(0, autoCotCount);
    if (!slice.length) return;

    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    setCotCache({});
    setCotErr({});
    setLoadingIp(null);

    let cancelled = false;

    (async () => {
      for (const c of slice) {
        if (ac.signal.aborted || cancelled) return;
        setLoadingIp(c.ip);
        setCotErr((e) => ({ ...e, [c.ip]: '' }));
        try {
          const details = {
            ...toScoreDetails(c),
            flow_direction: flow.direction,
            demand_dept: flow.dept,
            emergency: flow.emergency,
            gpu_filter: flow.gpuType,
            idc_filter: flow.idc,
            zone_filter: flow.zone,
          };
          const text = await generateCot(c.ip, details, { signal: ac.signal });
          if (!ac.signal.aborted && !cancelled) {
            setCotCache((prev) => ({ ...prev, [c.ip]: text }));
          }
        } catch (err) {
          if (ac.signal.aborted || cancelled) return;
          setCotErr((e) => ({
            ...e,
            [c.ip]: err instanceof Error ? err.message : '调度推理说明生成失败',
          }));
        }
      }
      if (!cancelled) setLoadingIp(null);
    })();

    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [agentic, linked, flowKey, candidateSig, candidates, topK, autoCotCount, flow]);

  const renderCot = (ip: string, text: string) => {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const summary =
      lines.find((l) => l.length >= 10)?.slice(0, 80) ??
            (lines[0]?.slice(0, 80) || '已生成调度推理说明（展开查看）');

    const insight: string[] = [];
    const decision: string[] = [];
    const action: string[] = [];
    const other: string[] = [];

    for (const l of lines) {
      if (/[洞察]|insight/i.test(l) || l.includes('偏差') || l.includes('风险') || l.includes('原因')) insight.push(l);
      else if (/[决策]|decision/i.test(l) || l.includes('建议') || l.includes('结论') || l.includes('选择')) decision.push(l);
      else if (/[行动]|action/i.test(l) || l.includes('执行') || l.includes('下发') || l.includes('通知')) action.push(l);
      else other.push(l);
    }

    const Section = ({ title, items }: { title: string; items: string[] }) =>
      items.length ? (
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-[11px] font-semibold text-foreground">{title}</div>
          <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-muted-foreground">
            {items.slice(0, 8).map((x, idx) => (
              <li key={`${title}-${idx}`} className="flex gap-2">
                <span className="mt-[2px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" />
                <span className="min-w-0">{x}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null;

    return (
      <details className="rounded-xl border border-border bg-card/50 p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[11px] text-muted-foreground hover:text-foreground">
          <span className="min-w-0 truncate">
            <span className="font-mono text-foreground">{ip}</span> · {summary}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-70" />
        </summary>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <Section title="🔍 洞察" items={insight} />
          <Section title="🧠 决策" items={decision} />
          <Section title="⚡ 执行建议" items={action} />
          {other.length ? <Section title="补充" items={other} /> : null}
        </div>
      </details>
    );
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-border bg-muted/30">
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-primary" />
          <CardTitle className="text-sm font-semibold">目标靶机 · 智能推荐指数与推理说明</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 && (
          <div className="p-8 text-center text-xs text-muted-foreground">
            完成环境快照接入并在 Copilot 中描述需求后，将展示排序结果
          </div>
        )}
        <div className="divide-y divide-border/80">
          {rows.map((c) => (
            <div key={c.ip} className="transition">
              <div className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
                <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-primary">{c.ip}</span>
                    <span
                      className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
                      title={c.labelText}
                    >
                      {flow.direction === 'serving_to_train'
                        ? c.roleLabel === 'serving'
                          ? '在线池'
                          : c.roleLabel === 'unknown'
                            ? '池未知'
                            : '非在线池'
                        : c.roleLabel === 'train'
                          ? '离线池'
                          : c.roleLabel === 'unknown'
                            ? '池未知'
                            : '非离线池'}
                    </span>
                    {c.adTag && <span className="max-w-[min(100%,220px)] truncate text-[10px] text-destructive">{c.adTag}</span>}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[10px] text-muted-foreground">智能推荐指数 (Score)</div>
                  <div className="font-mono text-[18px] font-semibold leading-none text-accent">
                    {c.totalScore.toFixed(1)}
                  </div>
                </div>
              </div>
              <div className="border-t border-border bg-muted/25 px-4 py-3">
                {loadingIp === c.ip && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    正在生成推理说明…
                  </div>
                )}
                {cotErr[c.ip] && <div className="text-xs text-destructive">{cotErr[c.ip]}</div>}
                {cotCache[c.ip] && loadingIp !== c.ip && renderCot(c.ip, cotCache[c.ip])}
                <details className="mt-0.5">
                  <summary className="cursor-pointer select-none text-[10px] text-muted-foreground hover:text-foreground">
                    调度影响面评估明细
                  </summary>
                  <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1 font-mono text-[10px] text-muted-foreground sm:grid-cols-3">
                    <span title="有效空闲配额（得分维度）">有效空闲配额 {c.idleScore.toFixed(1)}/40</span>
                    <span title="本部门已用占比（得分维度）">本部门已用占比 {c.purityScore.toFixed(1)}/60</span>
                    <span title="需跨部门协调成本">需跨部门协调成本 {c.crossPenalty.toFixed(1)}</span>
                    <span title="业务敏感扣减">业务敏感扣减 {c.adPenalty}</span>
                    <span className="truncate" title="节点 GPU 型号">
                      GPU {c.gpuType || '—'}
                    </span>
                    <span className="sm:col-span-2 truncate" title={c.labelText}>
                      标签 {c.labelText || '—'}
                    </span>
                    <span className="sm:col-span-2">
                      需跨部门协调配额 {c.crossGpu.toFixed(1)} 卡
                      {c.crossGpuQuickMigrate > 0 && (
                        <span className="text-primary">（其中可快速协调腾挪 {c.crossGpuQuickMigrate.toFixed(1)}）</span>
                      )}
                    </span>
                    <span className="sm:col-span-2 text-[10px] text-muted-foreground sm:col-span-3">
                      {flow.direction === 'serving_to_train'
                        ? c.roleLabel === 'serving'
                          ? '在线池'
                          : c.roleLabel === 'unknown'
                            ? '池未知'
                            : '非在线池'
                        : c.roleLabel === 'train'
                          ? '离线池'
                          : c.roleLabel === 'unknown'
                            ? '池未知'
                            : '非离线池'}
                    </span>
                  </div>
                </details>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
