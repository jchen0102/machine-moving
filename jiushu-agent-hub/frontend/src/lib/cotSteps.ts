import type { CotStepBlock } from '@/chat/messageTypes';

/** 将 generate-cot 返回的说明拆成洞察/决策/行动（与 ScoreBoard 口径一致）。 */
export function parseCotTextToSteps(text: string): CotStepBlock {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) {
    return {
      insight: ['（未返回有效调度推理文本，已使用本地模板兜底）'],
      decision: [],
      action: [],
    };
  }

  const insight: string[] = [];
  const decision: string[] = [];
  const action: string[] = [];
  const other: string[] = [];

  for (const l of lines) {
    if (/洞察|insight/i.test(l) || l.includes('偏差') || l.includes('风险') || l.includes('原因')) insight.push(l);
    else if (/决策|decision/i.test(l) || l.includes('建议') || l.includes('结论') || l.includes('选择'))
      decision.push(l);
    else if (/行动|action/i.test(l) || l.includes('执行') || l.includes('下发') || l.includes('通知'))
      action.push(l);
    else other.push(l);
  }

  if (!insight.length && !decision.length && !action.length) {
    const t = Math.max(1, Math.ceil(lines.length / 3));
    return {
      insight: lines.slice(0, t),
      decision: lines.slice(t, 2 * t),
      action: lines.slice(2 * t),
    };
  }

  return {
    insight: insight.length ? insight : other.slice(0, Math.max(1, Math.ceil(other.length / 3))),
    decision: decision.length ? decision : other.slice(Math.ceil(other.length / 3), Math.ceil((2 * other.length) / 3)),
    action: action.length ? action : other.slice(Math.ceil((2 * other.length) / 3)),
  };
}
