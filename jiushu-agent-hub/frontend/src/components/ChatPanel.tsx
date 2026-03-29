import { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Send, Square, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { parseIntent, type ParseIntentResult } from '@/lib/api';
import { normalizeGpuTypeFromIntent } from '@/lib/intentFlow';
import { readLocalJson, removeLocal, writeLocalJson } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type Msg = { role: 'user' | 'agent'; text: string; ts: number };

type Props = {
  onIntentParsed: (r: ParseIntentResult) => void;
  /** 需先上传节点表与 Pod 表 */
  canSendIntent: boolean;
  /** 工单状态机等强制卡点：为 true 时禁止发送（如等待业务方） */
  interactionLocked?: boolean;
  lockedReason?: string;
  /** 供上层展示进度条 */
  onStageChange?: (stage: 'idle' | 'parsing' | 'parsed' | 'typing' | 'aborted' | 'error', detail?: string) => void;
};

const DEMO_TEXT =
  '帮我从在线池调用 4 台 H800 给搜推团队应急，尽量避开广告类业务负载。';
const LS_KEY = 'jiushu-agent-hub.chat.lines.v1';

function isAbortError(e: unknown): boolean {
  return (
    (e instanceof DOMException && e.name === 'AbortError') ||
    (e instanceof Error && e.name === 'AbortError')
  );
}

export function ChatPanel({
  onIntentParsed,
  canSendIntent,
  interactionLocked,
  lockedReason,
  onStageChange,
}: Props) {
  const allowSend = canSendIntent && !interactionLocked;
  const [input, setInput] = useState('');
  const [lines, setLines] = useState<Msg[]>(() => {
    const parsed = readLocalJson<Msg[]>(LS_KEY);
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.text === 'string') : [];
  });
  const [typing, setTyping] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const typewriterGenRef = useRef(0);

  const canClear = useMemo(() => lines.length > 0, [lines.length]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines, typing]);

  useEffect(() => {
    writeLocalJson(LS_KEY, lines.slice(-200));
  }, [lines]);

  const cancelSend = () => {
    const abortingFetch = abortRef.current != null;
    abortRef.current?.abort();
    abortRef.current = null;
    typewriterGenRef.current += 1;
    setTyping('');
    setBusy(false);
    onStageChange?.('aborted');
    // 请求取消由 catch(AbortError) 提示；若已进入打字机动画则在此提示，避免重复
    if (!abortingFetch) {
      setLines((l) => [...l, { role: 'agent', text: '（已取消发送。）', ts: Date.now() }]);
    }
  };

  const runTypewriter = (full: string, onDone: () => void) => {
    const gen = typewriterGenRef.current;
    let i = 0;
    const tick = () => {
      if (gen !== typewriterGenRef.current) return;
      if (i <= full.length) {
        setTyping(full.slice(0, i));
        i += 2;
        requestAnimationFrame(() => setTimeout(tick, 16));
      } else if (gen === typewriterGenRef.current) {
        onDone();
      }
    };
    tick();
  };

  const runPipeline = async (userText: string) => {
    if (!allowSend) return;
    abortRef.current?.abort();
    typewriterGenRef.current += 1;
    setTyping('');

    setErr(null);
    setInput('');
    setLines((l) => [...l, { role: 'user', text: userText, ts: Date.now() }]);
    setBusy(true);
    onStageChange?.('parsing', '正在解析调度意图…');

    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const parsed = await parseIntent(userText, { signal: ac.signal });
      abortRef.current = null;

      onIntentParsed(parsed);
      onStageChange?.('parsed', '待确认策略草案');

      const gpuLine = normalizeGpuTypeFromIntent(parsed.gpu_type ?? undefined);
      const extra =
        [gpuLine ? `GPU：${gpuLine}` : null, parsed.emergency === true ? '强保障调度' : null]
          .filter(Boolean)
          .join(' · ') || null;
      const summary = `✅ 意图已解析。目标：${parsed.direction === 'serving_to_train' ? '在线→离线' : '离线→在线'} | 台数：${parsed.count} | 需求方：${parsed.dept}${extra ? ` | ${extra}` : ''}。请在确认窗口中核对字段，确认后将生成算力流转策略与推荐候选。`;

      onStageChange?.('typing');
      runTypewriter(summary, () => {
        setLines((l) => [...l, { role: 'agent', text: summary, ts: Date.now() }]);
        setTyping('');
        setBusy(false);
        onStageChange?.('idle');
      });
    } catch (e) {
      abortRef.current = null;
      if (isAbortError(e)) {
        setBusy(false);
        setLines((l) => [...l, { role: 'agent', text: '（已取消发送。）', ts: Date.now() }]);
        onStageChange?.('aborted');
        return;
      }
      setBusy(false);
      const msg = e instanceof Error ? e.message : '意图解析失败';
      setErr(msg);
      onStageChange?.('error', msg);
      setLines((l) => [
        ...l,
        {
          role: 'agent',
          text: `❌ 意图解析未成功：${msg}\n（若返回 502，多为上游智能推理服务或输出模式不兼容，请联系平台管理员处理。）`,
          ts: Date.now(),
        },
      ]);
    }
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-border bg-muted/30 pb-3">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-card text-primary">
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <CardTitle className="text-sm font-semibold text-foreground">Copilot 调度助理</CardTitle>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={busy || !canClear}
            onClick={() => {
              abortRef.current?.abort();
              abortRef.current = null;
              typewriterGenRef.current += 1;
              setTyping('');
              setBusy(false);
              setErr(null);
              setLines([]);
              removeLocal(LS_KEY);
            }}
            title="清空会话记录"
            aria-label="清空会话记录"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="max-h-[320px] overflow-y-auto p-4 space-y-2 text-xs">
          {interactionLocked && lockedReason ? (
            <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-950">
              {lockedReason}
            </p>
          ) : null}
          {lines.length === 0 && (
            <p className="rounded-md border border-dashed border-border bg-muted/20 p-3 leading-relaxed text-muted-foreground">
              {allowSend
                ? '用一句话描述算力调度需求，点击发送。系统将解析意图并同步算力流转策略。'
                : !canSendIntent
                  ? '请先完成上方环境快照接入（宿主机与工作负载两张表）。'
                  : lockedReason || '当前步骤已锁定，请按运营台指引操作。'}
            </p>
          )}
          {lines.map((m, i) => (
            <div
              key={i}
              className={cn(
                'max-w-[95%] rounded-lg px-3 py-2 leading-relaxed',
                m.role === 'user'
                  ? 'ml-auto border border-border bg-primary/8 text-foreground'
                  : 'mr-auto border border-border bg-muted/40 font-mono text-sm text-foreground'
              )}
            >
              {m.text}
            </div>
          ))}
          {typing && (
            <div className="mr-auto max-w-[95%] rounded-md border border-primary/25 bg-primary/[0.06] px-3 py-2 font-mono text-xs text-foreground">
              {typing}
              <span className="ml-0.5 inline-block h-4 w-1 animate-pulse bg-primary align-middle" />
            </div>
          )}
          {err && <div className="text-[11px] text-destructive">{err}</div>}
          <div ref={bottomRef} />
        </div>
        <div className="space-y-1.5 border-t border-border p-3">
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                allowSend
                  ? '您可以这样对我说：帮我从在线池调用 4 台 H800 给搜推团队应急…'
                  : !canSendIntent
                    ? '请先完成环境快照接入'
                    : '当前步骤已锁定'
              }
              disabled={busy || !allowSend}
              className="flex-1 rounded-md border border-border bg-card px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
            />
            {busy && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0 border-destructive/40 text-destructive hover:bg-destructive/10"
                onClick={cancelSend}
                title="取消发送"
                aria-label="取消发送"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </Button>
            )}
            <Button
              size="icon"
              disabled={busy || !input.trim() || !allowSend}
              onClick={() => void runPipeline(input.trim())}
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
          {allowSend && (
            <button
              type="button"
              className="text-[10px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-40"
              disabled={busy}
              onClick={() => setInput(DEMO_TEXT)}
            >
              填入示例语句
            </button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
