import { useEffect, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';

type Props = {
  open: boolean;
  onClose: () => void;
};

const SCRIPT: string[] = [
  '> [System] 开始执行配额腾挪流转...',
  '> [Agent] 正在对目标节点 11.87.16.38 发起执行前 Double-Commit 实时校验...',
  '> [Agent] 🚨 警告：发现该节点近期被调度了新任务，真实占用与快照严重不符！',
  '> [Agent] 🧠 触发自主纠错逻辑：自动丢弃 11.87.16.38，正在从备选池顺延选用 11.87.16.143...',
  '> [Agent] ✅ 备选节点校验通过，成功调用 K8s API 执行 Cordon (禁用) 操作。',
  '> [Agent] 📩 已向 [搜推技术部] 发送飞书腾挪催办卡片。',
];

export function TerminalModal({ open, onClose }: Props) {
  const [lines, setLines] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!open) {
      setLines([]);
      setProgress(0);
      setDone(false);
      return;
    }
    let i = 0;
    setLines([]);
    setProgress(0);
    setDone(false);
    const id = window.setInterval(() => {
      if (i < SCRIPT.length) {
        setLines((prev) => [...prev, SCRIPT[i]]);
        i += 1;
        setProgress(Math.min(100, Math.round(((i) / SCRIPT.length) * 100)));
      } else {
        window.clearInterval(id);
        setProgress(100);
        setTimeout(() => setDone(true), 400);
      }
    }, 700);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm">
      <div className="relative w-full max-w-4xl h-[min(90vh,720px)] mx-4 rounded-xl border border-emerald-500/30 bg-black shadow-glow-green overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-800 bg-zinc-950">
          <div className="text-xs font-mono text-emerald-400">agent-exec — zsh — 80×24</div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-zinc-800 text-zinc-400">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 font-mono text-xs text-emerald-400/95 leading-relaxed scanlines">
          {lines.map((l, idx) => (
            <div key={idx} className="whitespace-pre-wrap">
              {l}
            </div>
          ))}
          {!done && <span className="inline-block w-2 h-4 ml-0.5 bg-emerald-400 animate-pulse align-middle" />}
        </div>
        <div className="px-4 py-3 border-t border-zinc-800 bg-zinc-950 space-y-2">
          <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] font-mono text-zinc-500">
            <span>Progress</span>
            <span>{progress}%</span>
          </div>
        </div>
        {done && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 text-center p-8">
            <CheckCircle2 className="w-16 h-16 text-emerald-400 mb-4 drop-shadow-[0_0_20px_rgba(74,222,128,0.6)]" />
            <div className="text-2xl font-bold bg-gradient-to-r from-cyan-300 to-emerald-400 bg-clip-text text-transparent">
              流转指令已成功下发
            </div>
            <div className="text-xs text-zinc-400 mt-2 font-mono">Double-Commit OK · Cordon Applied · IM Dispatched</div>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 px-6 py-2 rounded-lg bg-emerald-500 text-black text-sm font-semibold hover:bg-emerald-400"
            >
              关闭终端
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
