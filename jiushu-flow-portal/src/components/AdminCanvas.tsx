/**
 * AdminCanvas — 管理员视角的 Artifact 画布
 * 支持靶机推荐表格、意图分析摘要、得分对比图
 */

import { useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import type { Artifact } from '../types';

/* ─────────── 旧版 Mock 行结构（保持向后兼容） ─────────── */
interface RankRow {
  ip: string;
  score: number;
  idleRatio: number;
  selfDeptRatio: number;
  crossOwners: number;
}

/* ─────────── 真实意图分析结构 ─────────── */
interface IntentSummary {
  type: 'intent_summary';
  direction: string;
  count: number;
  dept: string;
  gpu_type?: string | null;
  emergency?: boolean | null;
}

interface AdminCanvasProps {
  artifact: Artifact;
  onExecute: () => void;
  onClose?: () => void;
}

function isIntentSummary(data: unknown): data is IntentSummary {
  return typeof data === 'object' && data !== null && (data as any).type === 'intent_summary';
}

const DIRECTION_LABEL: Record<string, string> = {
  serving_to_train: '在线 → 离线（Serving → Train）',
  train_to_serving: '离线 → 在线（Train → Serving）',
};

export function AdminCanvas({ artifact, onExecute, onClose }: AdminCanvasProps) {
  const data = artifact.data;

  /* ─────────── 意图分析摘要 ─────────── */
  if (isIntentSummary(data)) {
    return (
      <div className="flex flex-col gap-4 h-full">
        <div className="px-5 py-4 border-b" style={{ borderColor: '#e4e4e7', background: '#ffffff' }}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold" style={{ color: '#18181b' }}>意图分析结果</h2>
            {onClose && (
              <button onClick={onClose} className="text-xs text-zinc-400 hover:text-zinc-600">✕ 关闭</button>
            )}
          </div>
          <p className="text-xs mt-1" style={{ color: '#71717a' }}>AI 已从您的描述中解析出以下需求</p>
        </div>

        <div className="px-5 space-y-3">
          <div className="card p-4" style={{ background: '#fff', border: '1px solid #e4e4e7' }}>
            <div className="space-y-3">
              <InfoRow label="流转方向" value={DIRECTION_LABEL[data.direction] || data.direction} />
              <InfoRow label="需求台数" value={`${data.count} 台`} />
              <InfoRow label="需求部门" value={data.dept || '—'} />
              <InfoRow label="GPU 型号" value={data.gpu_type || '未指定'} />
              <InfoRow label="紧急程度" value={data.emergency ? '🔴 紧急' : '🟢 常规'} />
            </div>
          </div>

          <div className="px-1 py-2 rounded-xl" style={{ background: '#eff6ff' }}>
            <p className="text-xs text-center" style={{ color: '#2563eb' }}>
              💡 管理员可上传 CSV 环境快照，启动选机推荐流程
            </p>
          </div>
        </div>

        <div className="px-5 pb-5 mt-auto">
          <button
            onClick={onExecute}
            className="w-full py-3 rounded-xl font-medium text-white transition-all bg-blue-600 hover:bg-blue-500 shadow-lg shadow-blue-600/20"
          >
            📋 确认需求 & 开始调度
          </button>
        </div>
      </div>
    );
  }

  /* ─────────── 靶机推荐表格（Mock / 真实评分） ─────────── */
  const rows = (Array.isArray(data) ? data : []) as RankRow[];
  const title = artifact.title || '选机推荐方案';

  const chartOption = useMemo(() => {
    if (!rows.length) return null;
    const labels = rows.map((r) => r.ip.split('.').slice(2).join('.'));
    const scores = rows.map((r) => parseFloat(r.score.toFixed(3)));
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: { name: string; value: number }[]) => {
          const p = params[0];
          const idx = labels.indexOf(p.name);
          const row = rows[idx];
          return `<div style="font-size:12px;"><div style="font-weight:600">${p.name}</div><div>得分: <b style="color:#6366f1">${p.value.toFixed(3)}</b></div>${row ? `<div>空闲率: ${(row.idleRatio * 100).toFixed(0)}%</div>` : ''}</div>`;
        },
      },
      grid: { left: '3%', right: '4%', bottom: '3%', top: '15%', containLabel: true },
      xAxis: { type: 'category', data: labels, axisLabel: { color: '#71717a', fontSize: 10 }, axisLine: { lineStyle: { color: '#e4e4e7' } } },
      yAxis: { type: 'value', name: '得分', nameTextStyle: { color: '#a1a1aa' }, axisLabel: { color: '#71717a' }, splitLine: { lineStyle: { color: '#f4f4f5' } } },
      series: [{
        name: '综合得分',
        type: 'bar',
        data: scores,
        itemStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: '#6366f1' }, { offset: 1, color: '#8b5cf6' }] }, borderRadius: [4, 4, 0, 0] },
        barWidth: '50%',
      }],
    };
  }, [rows]);

  return (
    <div className="flex flex-col gap-4 h-full">
      <div className="px-5 py-4 border-b" style={{ borderColor: '#e4e4e7', background: '#ffffff' }}>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold" style={{ color: '#18181b' }}>{title}</h2>
          {onClose && (
            <button onClick={onClose} className="text-xs text-zinc-400 hover:text-zinc-600">✕ 关闭</button>
          )}
        </div>
        <p className="text-xs mt-1" style={{ color: '#71717a' }}>基于 Cost Model 综合评分，推荐以下靶机节点</p>
      </div>

      {rows.length > 0 ? (
        <>
          <div className="px-5">
            <div className="card p-4">
              <h3 className="text-sm font-medium mb-3" style={{ color: '#18181b' }}>靶机推荐详情</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b" style={{ borderColor: '#e4e4e7' }}>
                      <th className="text-left py-2 px-2 text-zinc-500 font-medium">靶机 IP</th>
                      <th className="text-right py-2 px-2 text-zinc-500 font-medium">Score</th>
                      <th className="text-right py-2 px-2 text-zinc-500 font-medium">空闲率</th>
                      <th className="text-right py-2 px-2 text-zinc-500 font-medium">本部门</th>
                      <th className="text-center py-2 px-2 text-zinc-500 font-medium">跨部门</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.ip} className="border-b transition-colors hover:bg-zinc-50" style={{ borderColor: '#f4f4f5' }}>
                        <td className="py-2 px-2 font-mono text-zinc-800">{row.ip}</td>
                        <td className="py-2 px-2 text-right font-mono text-indigo-600">{row.score.toFixed(3)}</td>
                        <td className="py-2 px-2 text-right text-zinc-600">{(row.idleRatio * 100).toFixed(0)}%</td>
                        <td className="py-2 px-2 text-right text-zinc-600">{(row.selfDeptRatio * 100).toFixed(0)}%</td>
                        <td className="py-2 px-2 text-center">
                          {row.crossOwners === 0 ? (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700">无影响</span>
                          ) : (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">{row.crossOwners} 个</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {chartOption && (
            <div className="px-5">
              <div className="card p-4">
                <h3 className="text-sm font-medium mb-3" style={{ color: '#18181b' }}>得分对比图</h3>
                <ReactECharts option={chartOption} style={{ height: 200 }} opts={{ renderer: 'canvas' }} />
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="flex-1 flex items-center justify-center">
          <p className="text-sm text-zinc-400">暂无推荐数据</p>
        </div>
      )}

      <div className="px-5 pb-5 mt-auto">
        <button
          onClick={onExecute}
          className="w-full py-3 rounded-xl font-medium text-white transition-all bg-blue-600 hover:bg-blue-500 shadow-lg shadow-blue-600/20"
        >
          🚀 确认执行调度
        </button>
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-2 border-b" style={{ borderColor: '#f4f4f5' }}>
      <span className="text-xs font-medium" style={{ color: '#71717a' }}>{label}</span>
      <span className="text-sm font-medium" style={{ color: '#18181b' }}>{value}</span>
    </div>
  );
}
