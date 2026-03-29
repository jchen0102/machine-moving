import type { FlowConfig } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Cpu, Route } from 'lucide-react';

function dirLabel(d: FlowConfig['direction']) {
  return d === 'serving_to_train' ? '在线 → 离线' : '离线 → 在线';
}

type Props = {
  flow: FlowConfig;
  linked: boolean;
  /** 解析完成但尚未确认落盘 */
  pending?: boolean;
};

/** Agent 自动写入后的只读摘要（用户无需再填表） */
export function AgentFlowSummary({ flow, linked, pending = false }: Props) {
  return (
    <Card className="overflow-hidden border-primary/20 bg-primary/[0.03]">
      <CardHeader className="border-b border-border bg-muted/30 py-3">
        <div className="flex items-center gap-2">
          <Route className="h-4 w-4 text-primary" />
          <CardTitle className="text-sm font-semibold">算力流转策略（Copilot 同步）</CardTitle>
        </div>
        {pending && <p className="text-[11px] text-amber-700">待确认策略草案，确认通过后生效</p>}
      </CardHeader>
      {(linked || pending) && (
        <CardContent className="grid gap-2 p-3 text-[12px] sm:grid-cols-2">
          <div className="flex items-start gap-2">
            <Cpu className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <div>
              <div className="text-muted-foreground">方向</div>
              <div className="font-medium">{dirLabel(flow.direction)}</div>
            </div>
          </div>
          <div>
            <div className="text-muted-foreground">台数</div>
            <div className="font-mono font-medium">{flow.count} 台</div>
          </div>
          <div>
            <div className="text-muted-foreground">需求方部门</div>
            <div className="font-medium">{flow.dept || '—'}</div>
          </div>
          <div>
            <div className="text-muted-foreground">GPU 筛选</div>
            <div className="font-mono">{flow.gpuType || '全部'}</div>
          </div>
          {flow.idc.trim() || flow.zone.trim() ? (
            <div className="sm:col-span-2">
              <div className="text-muted-foreground">机房 / Zone（Pod）</div>
              <div className="font-mono text-[11px]">
                {flow.idc.trim() || '—'} · {flow.zone.trim() || '—'}
              </div>
            </div>
          ) : null}
          <div>
            <div className="text-muted-foreground">调度模式</div>
            <div>{flow.emergency ? '强保障调度（允许跨部门协调）' : '无损调度（仅限本部门腾挪）'}</div>
          </div>
          {flow.quickMigrateDeptKeywords.trim() ? (
            <div className="sm:col-span-2">
              <div className="text-muted-foreground">可快速协调腾挪部门</div>
              <div className="font-mono text-[11px]">{flow.quickMigrateDeptKeywords.trim()}</div>
            </div>
          ) : null}
        </CardContent>
      )}
    </Card>
  );
}
