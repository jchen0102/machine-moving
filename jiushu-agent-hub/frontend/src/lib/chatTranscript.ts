import type { Message } from '@/chat/messageTypes';

export type PortalChatTurn = { role: 'user' | 'assistant'; content: string };

/** 将门户消息列表转为大模型网关 `/api/llm/chat` 所需的多轮 transcript（仅文本轮次）。 */
export function messagesToPortalTranscript(messages: Message[], maxTurns = 24): PortalChatTurn[] {
  const out: PortalChatTurn[] = [];
  for (const m of messages) {
    if (m.type !== 'text') continue;
    if (m.role === 'user') out.push({ role: 'user', content: m.content });
    else if (m.role === 'agent') out.push({ role: 'assistant', content: m.content });
  }
  return out.slice(-maxTurns);
}
