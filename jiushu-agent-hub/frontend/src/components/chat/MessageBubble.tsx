import { useEffect } from 'react';
import { Bot, ChevronDown, Terminal, Trash2, User } from 'lucide-react';
import type {
  ActionCardMessage,
  CotCardMessage,
  Message,
  RequestCardMessage,
  TerminalCardMessage,
  TextMessage,
} from '@/chat/messageTypes';
import { TypewriterLine } from '@/components/chat/TypewriterLine';
import { LiveTimelineCard } from '@/components/chat/LiveTimelineCard';

type Props = {
  message: Message;
  /** 仅对最后一条 agent 文本启用打字机（由父组件传 flag） */
  animateText?: boolean;
  onTypewriterDone?: () => void;
  onRequestSubmit?: (id: string) => void;
  onActionConfirm?: (id: string) => void;
  onCotExecute?: (id: string) => void;
  onTerminalTick?: (id: string, nextVisible: number, done: boolean) => void;
  /** 管理端：详细表格在 Artifacts 画布，聊天内仅保留执行入口 */
  cotChatLite?: boolean;
  /** 悬停显示删除本条（本地会话） */
  onDeleteMessage?: (id: string) => void;
};

function DeleteControl({ id, onDelete }: { id: string; onDelete?: (id: string) => void }) {
  if (!onDelete) return null;
  return (
    <button
      type="button"
      onClick={() => onDelete(id)}
      className="absolute -right-1 -top-1 z-10 rounded border border-gray-200 bg-white p-0.5 opacity-0 shadow-sm transition hover:bg-gray-50 group-hover/msg:opacity-100"
      aria-label="删除此条消息"
      title="删除"
    >
      <Trash2 className="h-3.5 w-3.5 text-gray-500" />
    </button>
  );
}

function UserBubble({
  children,
  messageId,
  onDelete,
}: {
  children: React.ReactNode;
  messageId: string;
  onDelete?: (id: string) => void;
}) {
  return (
    <div className="flex justify-end gap-2">
      <div className="group/msg relative max-w-[min(100%,720px)]">
        <DeleteControl id={messageId} onDelete={onDelete} />
        <div className="rounded-2xl rounded-br-md border border-[hsl(var(--primary))]/25 bg-[hsl(var(--primary))]/10 px-4 py-2.5 text-sm text-gray-900 shadow-sm">
          {children}
        </div>
      </div>
      <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white shadow-sm">
        <User className="h-4 w-4 text-gray-500" />
      </div>
    </div>
  );
}

function AgentBubble({
  children,
  messageId,
  onDelete,
}: {
  children: React.ReactNode;
  messageId: string;
  onDelete?: (id: string) => void;
}) {
  return (
    <div className="flex justify-start gap-2">
      <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white shadow-sm">
        <Bot className="h-4 w-4 text-[hsl(var(--primary))]" />
      </div>
      <div className="group/msg relative max-w-[min(100%,720px)] space-y-2">
        <DeleteControl id={messageId} onDelete={onDelete} />
        {children}
      </div>
    </div>
  );
}

function RequestCard({
  msg,
  onSubmit,
}: {
  msg: RequestCardMessage;
  onSubmit?: (id: string) => void;
}) {
  const p = msg.payload;
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">需求确认卡片</div>
      <div className="mt-2 text-sm font-medium text-gray-900">{p.title}</div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-gray-700 sm:grid-cols-3">
        <div>
          <dt className="text-gray-400">部门</dt>
          <dd className="font-mono">{p.dept}</dd>
        </div>
        <div>
          <dt className="text-gray-400">方向</dt>
          <dd>{p.direction === 'serving_to_train' ? '在线 → 离线' : '离线 → 在线'}</dd>
        </div>
        <div>
          <dt className="text-gray-400">GPU / 台数</dt>
          <dd className="font-mono">
            {p.gpuType} × {p.count}
          </dd>
        </div>
        <div className="col-span-2 sm:col-span-3">
          <dt className="text-gray-400">模式</dt>
          <dd>{p.emergency ? '强保障调度（允许跨部门协调）' : '无损调度（仅限本部门腾挪）'}</dd>
        </div>
      </dl>
      {p.evidence ? (
        <p className="mt-3 border-l-2 border-gray-200 pl-3 text-[11px] leading-relaxed text-gray-500">
          <span className="text-gray-400">原话摘要 · </span>
          {p.evidence}
        </p>
      ) : null}
      <button
        type="button"
        disabled={msg.submitted}
        onClick={() => onSubmit?.(msg.id)}
        className="mt-4 w-full rounded-md bg-[hsl(var(--primary))] py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
      >
        {msg.submitted ? '已提交' : '确认提交'}
      </button>
    </div>
  );
}

function ActionCard({
  msg,
  onConfirm,
}: {
  msg: ActionCardMessage;
  onConfirm?: (id: string) => void;
}) {
  const { host, workload, detail } = msg.payload;
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-4 shadow-sm">
      <div className="text-xs font-semibold text-amber-800">协同待办</div>
      <div className="mt-2 text-sm font-medium text-gray-900">调度需要您配合释放 {host} 上的任务</div>
      <p className="mt-2 text-[12px] leading-relaxed text-gray-600">
        {detail} <span className="font-mono text-amber-900">[{workload}]</span>
      </p>
      <button
        type="button"
        disabled={msg.done}
        onClick={() => onConfirm?.(msg.id)}
        className="mt-4 w-full rounded-md border border-amber-300 bg-amber-500 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:border-gray-200 disabled:bg-gray-200 disabled:text-gray-500"
      >
        {msg.done ? '已完成' : '确认已释放'}
      </button>
    </div>
  );
}

function CotRowBlock({ row }: { row: CotCardMessage['payload']['candidates'][0] }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-3 py-2">
        <span className="font-mono text-sm text-[hsl(var(--primary))]">{row.ip}</span>
        <span className="text-lg font-semibold tabular-nums text-emerald-600">{row.score.toFixed(1)}</span>
      </div>
      <details className="group border-t border-transparent">
        <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-[11px] text-gray-500 hover:text-gray-800">
          <span>查看调度推理说明</span>
          <ChevronDown className="h-4 w-4 opacity-70 transition group-open:rotate-180" />
        </summary>
        <div className="grid gap-2 border-t border-gray-100 p-3 md:grid-cols-3">
          {[
            { title: '洞察', lines: row.steps.insight },
            { title: '决策', lines: row.steps.decision },
            { title: '执行建议', lines: row.steps.action },
          ].map((sec) => (
            <div key={sec.title} className="rounded-md border border-gray-100 bg-gray-50/80 p-2">
              <div className="text-[10px] font-semibold text-gray-600">{sec.title}</div>
              <ul className="mt-1.5 space-y-1 text-[10px] leading-relaxed text-gray-600">
                {sec.lines.map((l, i) => (
                  <li key={i} className="flex gap-1.5">
                    <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-[hsl(var(--primary))]" />
                    <span>{l}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

function CotCard({
  msg,
  onExecute,
  chatLite,
}: {
  msg: CotCardMessage;
  onExecute?: (id: string) => void;
  chatLite?: boolean;
}) {
  if (chatLite) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <div className="text-xs font-semibold text-gray-800">智能推荐方案</div>
        <p className="mt-2 text-[12px] leading-relaxed text-gray-600">
          已在右侧 <span className="font-medium text-[hsl(var(--primary))]">调度画布</span>{' '}
          展开完整表格、健康度示意与调度推理链。审阅后可在此确认并生成工单。
        </p>
        <button
          type="button"
          disabled={msg.executed}
          onClick={() => onExecute?.(msg.id)}
          className="mt-4 w-full rounded-md bg-[hsl(var(--primary))] py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
        >
          {msg.executed ? '已生成调度工单' : '🚀 确认目标靶机，生成调度工单'}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-semibold text-gray-800">目标靶机 · 调度推理链</div>
      <p className="mt-1 text-[11px] text-gray-500">优先候选（可展开查看每行推理说明）</p>
      <div className="mt-3 space-y-2">
        {msg.payload.candidates.map((c) => (
          <CotRowBlock key={c.ip} row={c} />
        ))}
      </div>
      <button
        type="button"
        disabled={msg.executed}
        onClick={() => onExecute?.(msg.id)}
        className="mt-4 w-full rounded-md bg-[hsl(var(--primary))] py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
      >
        {msg.executed ? '已生成调度工单' : '🚀 确认目标靶机，生成调度工单'}
      </button>
    </div>
  );
}

function TerminalCard({
  msg,
  onTick,
}: {
  msg: TerminalCardMessage;
  onTick?: (id: string, nextVisible: number, done: boolean) => void;
}) {
  const lines = msg.payload.lines;
  const { visibleCount, done } = msg;
  useEffect(() => {
    if (done || visibleCount >= lines.length) return;
    const t = window.setTimeout(() => {
      const next = visibleCount + 1;
      onTick?.(msg.id, next, next >= lines.length);
    }, 520);
    return () => window.clearTimeout(t);
  }, [done, visibleCount, lines.length, msg.id, onTick]);

  return (
    <div className="overflow-hidden rounded-lg border border-gray-200 bg-gray-900 shadow-sm">
      <div className="flex items-center gap-2 border-b border-gray-700 px-3 py-2">
        <Terminal className="h-3.5 w-3.5 text-emerald-500" />
        <span className="text-[10px] font-mono text-gray-400">agent-exec · simulation</span>
      </div>
      <pre className="max-h-64 overflow-y-auto p-4 font-mono text-[11px] leading-relaxed text-emerald-400/95">
        {lines.slice(0, visibleCount).map((l: string, i: number) => (
          <div key={`${i}-${l.slice(0, 16)}`}>{l}</div>
        ))}
        {!done && visibleCount < lines.length && (
          <span className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-emerald-500 align-middle" />
        )}
      </pre>
    </div>
  );
}

export function MessageBubble({
  message,
  animateText,
  onTypewriterDone,
  onRequestSubmit,
  onActionConfirm,
  onCotExecute,
  onTerminalTick,
  cotChatLite,
  onDeleteMessage,
}: Props) {
  if (message.role === 'user' && message.type === 'text') {
    const m = message as TextMessage;
    return (
      <UserBubble messageId={message.id} onDelete={onDeleteMessage}>
        {m.content}
      </UserBubble>
    );
  }

  if (message.type === 'text') {
    const m = message as TextMessage;
    if (m.role === 'system') {
      return (
        <div className="group/msg relative text-center">
          <DeleteControl id={message.id} onDelete={onDeleteMessage} />
          <div className="text-[10px] tracking-wide text-gray-400">{m.content}</div>
        </div>
      );
    }
    return (
      <AgentBubble messageId={message.id} onDelete={onDeleteMessage}>
        <div className="rounded-2xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-800 shadow-sm">
          {animateText ? (
            <TypewriterLine text={m.content} onComplete={onTypewriterDone} />
          ) : (
            <p>{m.content}</p>
          )}
        </div>
      </AgentBubble>
    );
  }

  if (message.type === 'request_card') {
    return (
      <AgentBubble messageId={message.id} onDelete={onDeleteMessage}>
        <RequestCard msg={message} onSubmit={onRequestSubmit} />
      </AgentBubble>
    );
  }

  if (message.type === 'action_card') {
    return (
      <AgentBubble messageId={message.id} onDelete={onDeleteMessage}>
        <ActionCard msg={message} onConfirm={onActionConfirm} />
      </AgentBubble>
    );
  }

  if (message.type === 'cot_card') {
    return (
      <AgentBubble messageId={message.id} onDelete={onDeleteMessage}>
        <CotCard msg={message} onExecute={onCotExecute} chatLite={cotChatLite} />
      </AgentBubble>
    );
  }

  if (message.type === 'timeline_card') {
    return (
      <AgentBubble messageId={message.id} onDelete={onDeleteMessage}>
        <LiveTimelineCard />
      </AgentBubble>
    );
  }

  if (message.type === 'terminal_card') {
    return (
      <AgentBubble messageId={message.id} onDelete={onDeleteMessage}>
        <TerminalCard msg={message} onTick={onTerminalTick} />
      </AgentBubble>
    );
  }

  return null;
}
