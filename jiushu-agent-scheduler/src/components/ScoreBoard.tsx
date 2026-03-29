import { useState } from 'react';
import clsx from 'clsx';
import { Brain, ChevronDown, ChevronRight, Eye, Zap } from 'lucide-react';
import type { ScoredCandidate } from '../types';

type Props = {
  candidates: ScoredCandidate[];
  topK: number;
  vetoed: Set<string>;
  onVeto: (ip: string) => void;
};

export function ScoreBoard({ candidates, topK, vetoed, onVeto }: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const rows = candidates.slice(0, topK);

  const toggle = (ip: string) => setOpen((o) => ({ ...o, [ip]: !o[ip] }));

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-black/40">
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-violet-400" />
          <h3 className="text-sm font-semibold text-zinc-200">CoT 推荐大盘</h3>
        </div>
        <span className="text-[10px] font-mono text-zinc-500">Top {topK} · Chain-of-Thought</span>
      </div>
      <div className="divide-y divide-zinc-800/80">
        {rows.length === 0 && (
          <div className="p-8 text-center text-xs text-zinc-500">上传数据并解析意图后，将在此生成带思维链的候选。</div>
        )}
        {rows.map((c) => (
          <div
            key={c.ip}
            className={clsx(
              'transition',
              vetoed.has(c.ip) && 'opacity-45 bg-zinc-900/40'
            )}
          >
            <button
              type="button"
              onClick={() => !vetoed.has(c.ip) && toggle(c.ip)}
              disabled={vetoed.has(c.ip)}
              className={clsx(
                'w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-zinc-900/80',
                vetoed.has(c.ip) && 'line-through decoration-rose-500/70 cursor-not-allowed'
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                {open[c.ip] ? (
                  <ChevronDown className="w-4 h-4 text-zinc-500 shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                )}
                <span className="font-mono text-sm text-cyan-200 truncate">{c.ip}</span>
                {c.adTag && (
                  <span className="text-[10px] text-rose-400 truncate max-w-[200px]">{c.adTag}</span>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs font-mono text-emerald-400">{c.totalScore.toFixed(1)} 分</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onVeto(c.ip);
                  }}
                  disabled={vetoed.has(c.ip)}
                  className="text-[10px] px-2 py-1 rounded border border-rose-500/50 text-rose-400 hover:bg-rose-500/10 disabled:opacity-30"
                >
                  ❌ 人工否决
                </button>
              </div>
            </button>
            {open[c.ip] && (
              <div className="px-4 pb-4 space-y-3">
                <div className="grid gap-2 text-[11px] rounded-lg border border-zinc-800 bg-black/50 p-3 font-mono leading-relaxed">
                  <div className="flex gap-2 text-zinc-300">
                    <Eye className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-zinc-500">🔍 观察 (Observation): </span>
                      {c.cot.observation}
                    </div>
                  </div>
                  <div className="flex gap-2 text-zinc-300">
                    <Brain className="w-3.5 h-3.5 text-violet-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-zinc-500">🧠 思考 (Thought): </span>
                      {c.cot.thought}
                    </div>
                  </div>
                  <div className="flex gap-2 text-zinc-300">
                    <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-zinc-500">⚡ 行动 (Action): </span>
                      {c.cot.action}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono text-zinc-400">
                  <div>RACK: {c.rack}</div>
                  <div>真实已用: {c.realUsedGpu.toFixed(2)}</div>
                  <div>真实空闲: {c.realFreeGpu.toFixed(2)}</div>
                  <div>跨部门卡: {c.crossGpu.toFixed(2)}</div>
                  <div>空闲分: {c.idleScore.toFixed(2)} /40</div>
                  <div>纯度分: {c.purityScore.toFixed(2)} /60</div>
                  <div className="text-rose-300">惩罚: {c.crossPenalty.toFixed(2)}</div>
                  <div className="text-rose-400">广告扣: {c.adPenalty}</div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
