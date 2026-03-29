import { Activity, Cpu, Radar } from 'lucide-react';
import type { CotCandidateRow } from '@/chat/messageTypes';
import type { FlowConfig } from '@/types';

export type ArtifactMode = 'summary' | 'recommendation';

type Props = {
  mode: ArtifactMode;
  sessionTitle: string;
  hostsCount: number;
  podsCount: number;
  flow: FlowConfig;
  candidates: CotCandidateRow[] | null;
  /** 用于雷达条的示意值 0–100（来自真实打分首项或 mock） */
  radarHint?: { idle: number; purity: number; cross: number; total: number };
  /** 集群 Agent 分析（analyze-csv-cluster）摘要，可选 */
  clusterAgentSummary?: string | null;
  /** 打分策略放宽提示（如 GPU 与工单不一致） */
  scoringHint?: string | null;
};

export function AdminArtifactsPanel({
  mode,
  sessionTitle,
  hostsCount,
  podsCount,
  flow,
  candidates,
  radarHint,
  clusterAgentSummary,
  scoringHint,
}: Props) {
  const radar = radarHint ?? { idle: 72, purity: 68, cross: 45, total: 78 };

  if (mode === 'summary') {
    return (
      <div className="flex h-full flex-col gap-6 bg-gray-50/50 p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-gray-200 bg-white shadow-sm">
            <Activity className="h-6 w-6 text-[hsl(var(--primary))]" />
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-gray-900">环境快照 · 调度概览</h2>
            <p className="text-[11px] text-gray-500">{sessionTitle}</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {[
            { label: '同步宿主机快照行数', value: String(hostsCount), icon: Cpu },
            { label: '同步容器分布行数', value: String(podsCount), icon: Radar },
          ].map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition hover:border-gray-300"
            >
              <Icon className="h-4 w-4 text-gray-400" />
              <div className="mt-2 text-2xl font-semibold tabular-nums text-gray-900">{value}</div>
              <div className="text-[11px] text-gray-500">{label}</div>
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-gray-500">算力流转策略口径（当前会话）</div>
          <div className="mt-3 grid gap-2 text-[12px] text-gray-700">
            <div className="flex justify-between border-b border-gray-100 py-1.5">
              <span className="text-gray-500">部门</span>
              <span className="font-mono">{flow.dept}</span>
            </div>
            <div className="flex justify-between border-b border-gray-100 py-1.5">
              <span className="text-gray-500">方向</span>
              <span>{flow.direction === 'serving_to_train' ? '在线 → 离线' : '离线 → 在线'}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-gray-500">资源</span>
              <span className="font-mono">
                {flow.gpuType} × {flow.count}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2 text-xs font-medium text-gray-500">
            <Radar className="h-3.5 w-3.5" />
            调度健康度示意（雷达条）
          </div>
          <div className="space-y-3">
            {[
              { k: '有效空闲配额', v: radar.idle },
              { k: '本部门已用占比', v: radar.purity },
              { k: '需跨部门协调成本（逆序示意）', v: radar.cross },
              { k: '智能推荐指数 (Score)', v: radar.total },
            ].map(({ k, v }) => (
              <div key={k}>
                <div className="mb-1 flex justify-between text-[10px] text-gray-500">
                  <span>{k}</span>
                  <span className="font-mono text-[hsl(var(--primary))]">{v}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className="h-full rounded-full bg-[hsl(var(--primary))] transition-all duration-500"
                    style={{ width: `${v}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const rows = candidates ?? [];

  return (
    <div className="flex h-full flex-col gap-4 bg-gray-50/50 p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-gray-900">智能推荐方案</h2>
          <p className="text-[11px] text-gray-500">画布已切入推荐视图 · 调度推理由智能网关生成</p>
        </div>
      </div>

      {scoringHint ? (
        <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] leading-relaxed text-sky-950">
          {scoringHint}
        </div>
      ) : null}

      {clusterAgentSummary ? (
        <details className="rounded-lg border border-indigo-200/80 bg-indigo-50/50 p-4 text-[11px] leading-relaxed text-gray-800 shadow-sm">
          <summary className="cursor-pointer list-none font-medium text-indigo-900">
            集群环境智能解读摘要
          </summary>
          <div className="mt-3 whitespace-pre-wrap border-t border-indigo-100 pt-3 text-gray-700">
            {clusterAgentSummary}
          </div>
        </details>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          {rows.length === 0 ? (
            <div className="p-8 text-center text-[12px] leading-relaxed text-gray-600">
              暂无推荐行。请先完成环境快照接入并在对话中发送「开始推荐」；若仍为空，请核对工单 GPU、方向与宿主机清单中的型号、池标签（serving/train）是否一致。
            </div>
          ) : (
            <table className="w-full min-w-[520px] text-left text-[11px]">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-gray-500">
                  <th className="px-4 py-3 font-medium">目标靶机 IP</th>
                  <th className="px-4 py-3 font-medium">智能推荐指数 (Score)</th>
                  <th className="px-4 py-3 font-medium">洞察要点</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.ip} className="border-b border-gray-100 transition-colors hover:bg-gray-50/80">
                    <td className="px-4 py-3 font-mono text-[hsl(var(--primary))]">{r.ip}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums text-emerald-600">{r.score.toFixed(1)}</td>
                    <td className="max-w-md px-4 py-3 text-gray-600">{r.steps.insight[0] ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {rows.slice(0, 4).map((r) => (
          <details
            key={r.ip}
            className="group rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition open:border-[hsl(var(--primary))]/30"
          >
            <summary className="cursor-pointer list-none font-mono text-sm text-[hsl(var(--primary))] transition-colors hover:underline">
              {r.ip} · 调度推理详情
            </summary>
            <div className="mt-3 grid gap-2 text-[10px] sm:grid-cols-3">
              {[
                { t: '洞察', lines: r.steps.insight },
                { t: '决策', lines: r.steps.decision },
                { t: '执行建议', lines: r.steps.action },
              ].map((b) => (
                <div key={b.t} className="rounded-md border border-gray-100 bg-gray-50 p-2">
                  <div className="font-semibold text-gray-600">{b.t}</div>
                  <ul className="mt-1.5 space-y-1 text-gray-600">
                    {b.lines.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
