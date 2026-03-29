import type { AdminTaskStep } from '../mock/data';

const STEPS: { key: AdminTaskStep; label: string; emoji: string }[] = [
  { key: 'pending_pick', label: '待选机', emoji: '⚪' },
  { key: 'cordoning', label: '封锁中', emoji: '🔵' },
  { key: 'eviction_block', label: '驱逐卡点', emoji: '🟡' },
  { key: 'completed', label: '完成', emoji: '⚪' },
];

function stepIndex(step: AdminTaskStep): number {
  return STEPS.findIndex((s) => s.key === step);
}

type StatusStepperProps = {
  current: AdminTaskStep;
  compact?: boolean;
};

/** 微型步骤条：展示状态机流转 */
export function StatusStepper({ current, compact }: StatusStepperProps) {
  const idx = stepIndex(current);
  return (
    <div
      className={`flex flex-wrap items-center gap-1 ${compact ? 'text-[11px]' : 'text-xs'}`}
      role="group"
      aria-label="任务状态流转"
    >
      {STEPS.map((s, i) => {
        const done = i < idx;
        const active = i === idx;
        const tone = done
          ? 'text-emerald-600'
          : active
            ? 'text-blue-600 font-semibold'
            : 'text-slate-400';
        return (
          <span key={s.key} className="inline-flex items-center gap-0.5">
            {i > 0 ? (
              <span className="mx-0.5 text-slate-300 select-none" aria-hidden>
                →
              </span>
            ) : null}
            <span className={tone}>
              <span aria-hidden>{s.emoji}</span>
              <span className="ml-0.5">{s.label}</span>
            </span>
          </span>
        );
      })}
    </div>
  );
}
