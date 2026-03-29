import { useState, KeyboardEvent, DragEvent } from 'react';
import { Eraser, Send, X } from 'lucide-react';

export type FileChip = { id: string; name: string; hint?: string };

type Props = {
  placeholder?: string;
  disabled?: boolean;
  onSend: (text: string) => void;
  /** 底部快捷（管理端）；disabled 可单独灰显（如未上传 CSV 时禁用「开始推荐」） */
  quickActions?: { label: string; prompt: string; disabled?: boolean; title?: string }[];
  /** Gemini 风：输入框上方悬浮胶囊（业务门户） */
  proactiveChips?: { label: string; prompt: string }[];
  /** 拖拽 CSV、chip 提示 */
  enableCsvDrop?: boolean;
  fileChips?: FileChip[];
  onRemoveChip?: (id: string) => void;
  onFilesDropped?: (files: File[]) => void;
  dropHint?: string;
  /** 大模型请求进行中时展示「取消请求」 */
  busy?: boolean;
  onCancelBusy?: () => void;
};

export function ChatInput({
  placeholder = '输入消息…（Enter 发送，Shift+Enter 换行，Esc 清空草稿）',
  disabled,
  onSend,
  quickActions,
  proactiveChips,
  enableCsvDrop,
  fileChips,
  onRemoveChip,
  onFilesDropped,
  dropHint = '可基于此环境快照重新评估',
  busy,
  onCancelBusy,
}: Props) {
  const [value, setValue] = useState('');
  const [dragOver, setDragOver] = useState(false);

  const submit = () => {
    const t = value.trim();
    if (!t || disabled) return;
    onSend(t);
    setValue('');
  };

  const clearDraft = () => setValue('');

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && value.length > 0 && !disabled) {
      e.preventDefault();
      clearDraft();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (!enableCsvDrop || disabled) return;
    const files = Array.from(e.dataTransfer.files).filter((f) => /\.csv$/i.test(f.name));
    if (files.length) onFilesDropped?.(files);
  };

  return (
    <div
      onDragOver={(e) => {
        if (!enableCsvDrop || disabled) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      className={`rounded-lg border bg-white p-3 shadow-sm transition-all duration-200 ${
        dragOver && enableCsvDrop
          ? 'border-[hsl(var(--primary))] ring-2 ring-[hsl(var(--primary))]/20'
          : 'border-gray-200'
      }`}
    >
      {proactiveChips && proactiveChips.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
          {proactiveChips.map((a) => (
            <button
              key={a.label}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (disabled) return;
                onSend(a.prompt);
              }}
              className="rounded-full border border-gray-200 bg-gray-50 px-4 py-2 text-[11px] font-medium text-gray-800 shadow-sm transition hover:border-[hsl(var(--primary))]/40 hover:bg-[hsl(var(--primary))]/5 disabled:opacity-40"
            >
              {a.label}
            </button>
          ))}
        </div>
      )}

      {fileChips && fileChips.length > 0 && (
        <div className="mb-2 space-y-2">
          {fileChips.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between gap-2 rounded-md border border-emerald-100 bg-emerald-50/80 px-3 py-2"
            >
              <div className="min-w-0">
                <div className="truncate font-mono text-[11px] text-emerald-900">{c.name}</div>
                <div className="text-[10px] text-emerald-800/80">{c.hint ?? dropHint}</div>
              </div>
              {onRemoveChip && (
                <button
                  type="button"
                  onClick={() => onRemoveChip(c.id)}
                  className="shrink-0 rounded-md p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
                  aria-label="移除"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {quickActions && quickActions.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {quickActions.map((a) => (
            <button
              key={a.label}
              type="button"
              disabled={disabled || a.disabled}
              title={a.title}
              onClick={() => {
                if (disabled || a.disabled) return;
                onSend(a.prompt);
              }}
              className="rounded-full border border-[hsl(var(--primary))]/25 bg-[hsl(var(--primary))]/8 px-3 py-1.5 text-[11px] font-medium text-[hsl(var(--primary))] transition hover:bg-[hsl(var(--primary))]/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {a.label}
            </button>
          ))}
        </div>
      )}

      {enableCsvDrop && (
        <p className="mb-2 text-center text-[10px] text-gray-500 sm:text-left">
          可将 CSV 拖入此区域 · 环境快照将按既有解析与缓存链路入库
        </p>
      )}

      {busy && onCancelBusy && (
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={onCancelBusy}
            className="rounded-md border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-medium text-gray-700 shadow-sm transition hover:bg-gray-50"
          >
            取消请求
          </button>
        </div>
      )}

      <div className="flex items-end gap-2">
        <div className="relative min-h-[44px] flex-1">
          <textarea
            value={value}
            disabled={disabled}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={onKeyDown}
            rows={2}
            placeholder={placeholder}
            className="min-h-[44px] w-full resize-none rounded-md border border-gray-200 bg-white px-3 py-2 pr-16 text-sm text-gray-900 placeholder:text-gray-400 transition focus:border-[hsl(var(--primary))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]/20 disabled:opacity-50"
          />
          {value.length > 0 && !disabled && (
            <button
              type="button"
              onClick={clearDraft}
              className="absolute bottom-2 right-2 inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-gray-500 transition hover:bg-gray-100 hover:text-gray-800"
              title="清空草稿（Esc）"
            >
              <Eraser className="h-3 w-3" />
              清空
            </button>
          )}
        </div>
        <button
          type="button"
          disabled={disabled || !value.trim()}
          onClick={submit}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[hsl(var(--primary))] text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-35"
          title="发送"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
