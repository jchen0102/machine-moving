import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import type { FlowConfig, RecordRow } from '@/types';
import { collectPodIdcZoneOptions } from '@/lib/csv';
import { GPU_TYPE_OPTIONS } from '@/lib/gpuTypes';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Cpu, Link2, Zap } from 'lucide-react';
type Props = {
  flow: FlowConfig;
  pods: RecordRow[];
  onChange: (f: FlowConfig) => void;
  linked: boolean;
};

export function FlowConfigPanel({ flow, pods, onChange, linked }: Props) {
  const { idcs, zones } = useMemo(() => collectPodIdcZoneOptions(pods), [pods]);
  return (
    <Card
      className={cn(
        'transition-shadow duration-300',
        linked && 'border-primary/45 shadow-[0_2px_8px_rgba(22,119,255,0.12)]'
      )}
    >
      <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border bg-muted/30 pb-3">
        <CardTitle className="text-sm font-semibold">算力流转策略配置</CardTitle>
        {linked ? (
          <span className="flex items-center gap-1 text-[11px] font-medium text-primary">
            <Link2 className="h-3.5 w-3.5" /> 已与意图同步
          </span>
        ) : (
          <span className="text-[11px] text-muted-foreground">待 Copilot 解析</span>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        <label className="block space-y-1">
          <span className="text-muted-foreground">方向</span>
          <select
            className="w-full rounded-md border border-border bg-card px-2 py-2 text-foreground"
            value={flow.direction}
            onChange={(e) =>
              onChange({
                ...flow,
                direction: e.target.value as FlowConfig['direction'],
              })
            }
          >
            <option value="serving_to_train">在线 → 离线</option>
            <option value="train_to_serving">离线 → 在线</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-muted-foreground flex items-center gap-1">
            <Cpu className="h-3 w-3" /> 台数
          </span>
          <input
            type="number"
            min={1}
            max={256}
            className="w-full rounded-md border border-border bg-card px-2 py-2 font-mono"
            value={flow.count}
            onChange={(e) => onChange({ ...flow, count: Math.max(1, Number(e.target.value) || 1) })}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-muted-foreground">需求方部门</span>
          <input
            className="w-full rounded-md border border-border bg-card px-2 py-2 font-mono"
            value={flow.dept}
            onChange={(e) => onChange({ ...flow, dept: e.target.value })}
            placeholder="如：搜推"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-muted-foreground">可快速协调腾挪部门（关键字）</span>
          <input
            className="w-full rounded-md border border-border bg-card px-2 py-2 font-mono text-[11px]"
            value={flow.quickMigrateDeptKeywords}
            onChange={(e) => onChange({ ...flow, quickMigrateDeptKeywords: e.target.value })}
            placeholder="逗号分隔，如：迁移,平台迁移"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-muted-foreground">GPU 类型</span>
          <select
            className="w-full rounded-md border border-border bg-card px-2 py-2 font-mono"
            value={flow.gpuType}
            onChange={(e) => onChange({ ...flow, gpuType: e.target.value })}
          >
            {GPU_TYPE_OPTIONS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
            <option value="">全部</option>
          </select>
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-muted-foreground">机房（Pod 表）</span>
            <select
              className="w-full rounded-md border border-border bg-card px-2 py-2 font-mono text-[11px]"
              value={flow.idc}
              onChange={(e) => onChange({ ...flow, idc: e.target.value })}
            >
              <option value="">全部机房</option>
              {idcs.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Zone（Pod 表）</span>
            <select
              className="w-full rounded-md border border-border bg-card px-2 py-2 font-mono text-[11px]"
              value={flow.zone}
              onChange={(e) => onChange({ ...flow, zone: e.target.value })}
            >
              <option value="">全部可用区</option>
              {zones.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-[10px] leading-snug text-muted-foreground">
          机房 / Zone 来自当前 Pod 快照；筛选时要求该宿主机上至少有一条 Running Pod 同时命中所选值（未选的维度不限制）。
        </p>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={flow.emergency}
            onChange={(e) => onChange({ ...flow, emergency: e.target.checked })}
            className="rounded border-border"
          />
          <span className="flex flex-col gap-0.5 text-muted-foreground sm:flex-row sm:items-start sm:gap-2">
            <span className="flex items-center gap-1">
              <Zap className="h-3 w-3 shrink-0 text-amber-500" /> 强保障调度（允许跨部门协调）
            </span>
            <span className="text-[10px] leading-snug text-muted-foreground/90">
              未勾选时按无损调度：仅限本部门腾挪，跨部门协调成本按满额计。
            </span>
          </span>
        </label>
      </CardContent>
    </Card>
  );
}
