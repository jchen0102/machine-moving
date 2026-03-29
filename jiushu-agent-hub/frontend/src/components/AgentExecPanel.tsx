import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardHeader } from '@/components/ui/card';

type Props = {
  /** 变化时重新播放（如推荐结果变化） */
  runKey: string;
  /** 用于脚本中的主选 IP */
  primaryIp?: string;
  /** 备选 IP（反思后） */
  fallbackIp?: string;
  /** 沙箱终端回放结束（含最后一行动画后） */
  onSimulationComplete?: () => void;
};

function buildScript(primary: string, fallback: string): string[] {
  const p = primary || '—';
  const f = fallback || '—';
  return [
    '> [调度] 编排演练启动：进入配额腾挪与流转编排（沙箱）。',
    '> [调度] Double-Commit 校验：对照 Pod 聚合用量与环境快照一致性…',
    `> [洞察] 目标节点 ${p} 与快照偏差超出阈值，建议排除该靶机并顺延备选。`,
    '> [决策] 已排除当前节点，切换至备选池继续评估。',
    `> [执行] 备选节点 ${f} 校验通过；模拟下发 Cordon，暂停该宿主机新增调度。`,
    '> [协同] 已向需求方发送迁移协同通知（资源腾挪提醒）。',
    '> [调度] 演练结束（沙箱环境，未对生产集群执行写操作）。',
  ];
}

/** 内联执行模拟，无需点击弹窗 */
export function AgentExecPanel({ runKey, primaryIp, fallbackIp, onSimulationComplete }: Props) {
  const [lines, setLines] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);

  const script = useMemo(() => buildScript(primaryIp ?? '', fallbackIp ?? ''), [primaryIp, fallbackIp]);

  useEffect(() => {
    if (!runKey) return;
    let i = 0;
    setLines([]);
    setProgress(0);
    setDone(false);
    const id = window.setInterval(() => {
      if (i < script.length) {
        setLines((prev) => [...prev, script[i]]);
        i += 1;
        setProgress(Math.min(100, Math.round((i / script.length) * 100)));
      } else {
        window.clearInterval(id);
        setProgress(100);
        setTimeout(() => {
          setDone(true);
          onSimulationComplete?.();
        }, 450);
      }
    }, 650);
    return () => window.clearInterval(id);
  }, [runKey, script]);

  if (!runKey) return null;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-border bg-muted/30 py-3">
        <div className="text-sm font-semibold text-foreground">调度执行演练（沙箱回放）</div>
        <p className="text-[11px] text-muted-foreground">以下为模拟编排日志，不会对生产集群产生写操作。</p>
      </CardHeader>
      <div className="border-b border-border">
        <div className="max-h-[220px] overflow-y-auto bg-[#1e1e1e] p-3 font-mono text-[11px] leading-relaxed text-[#d4d4d4]">
          {lines.map((l, idx) => (
            <div key={idx} className="whitespace-pre-wrap">
              {l}
            </div>
          ))}
          {!done && <span className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-primary align-middle" />}
        </div>
        <div className="space-y-2 bg-card px-3 py-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-primary transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
          <div className="flex justify-between text-[11px] text-muted-foreground">
            <span>回放进度</span>
            <span>{progress}%</span>
          </div>
        </div>
      </div>
      {done && (
        <div
          className={cn(
            'flex flex-col items-center gap-2 border-t border-border bg-muted/20 px-4 py-4 text-center'
          )}
        >
          <CheckCircle2 className="h-10 w-10 text-accent" />
          <div className="text-sm font-semibold text-foreground">演练已完成</div>
          <p className="max-w-md text-[11px] text-muted-foreground">
            以上为沙箱演示；生产环境需接入集群控制面后启用真实 Cordon / Evict。
          </p>
        </div>
      )}
    </Card>
  );
}
