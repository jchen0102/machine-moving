import clsx from 'clsx';
import { Cpu, Zap } from 'lucide-react';

type Props = {
  active: boolean;
  direction: 'serving_to_train' | 'train_to_serving';
  mode: 'emergency' | 'normal';
};

export function FlowConfigPanel({ active, direction, mode }: Props) {
  return (
    <div
      className={clsx(
        'rounded-xl border p-4 transition-all duration-500',
        active
          ? 'border-cyan-500/60 bg-zinc-900/80 shadow-glow'
          : 'border-zinc-800 bg-zinc-950/50'
      )}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-sm font-semibold text-zinc-200 tracking-wide">流转配置区</h3>
        {active && (
          <span className="text-[10px] uppercase tracking-widest text-emerald-400 animate-pulse">
            Linked · Agent
          </span>
        )}
      </div>
      <div className="grid sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-lg border border-zinc-800 bg-black/40 p-3">
          <div className="flex items-center gap-2 text-zinc-500 mb-1">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            方向
          </div>
          <div className="text-zinc-100 font-mono">
            {direction === 'serving_to_train' ? 'serving → train' : 'train → serving'}
          </div>
          <div className="text-[10px] text-zinc-500 mt-1">在线推理池 → 离线训练池</div>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-black/40 p-3">
          <div className="flex items-center gap-2 text-zinc-500 mb-1">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            模式
          </div>
          <div
            className={clsx(
              'font-mono font-semibold',
              mode === 'emergency' ? 'text-amber-400' : 'text-zinc-300'
            )}
          >
            {mode === 'emergency' ? '紧急模式' : '常规模式'}
          </div>
          <div className="text-[10px] text-zinc-500 mt-1">
            跨部门惩罚：紧急 ×10 · 常规 ×100（相对 8 卡归一）
          </div>
        </div>
      </div>
    </div>
  );
}
