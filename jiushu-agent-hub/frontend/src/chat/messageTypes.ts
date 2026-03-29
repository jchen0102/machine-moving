/** Message-driven UI：统一对话消息结构，便于后续接入 LLM / WebSocket */

export type MessageRole = 'user' | 'agent' | 'system';

export type BaseMessage = {
  id: string;
  role: MessageRole;
  createdAt: number;
};

export type TextMessage = BaseMessage & {
  type: 'text';
  content: string;
};

export type RequestCardPayload = {
  title: string;
  dept: string;
  direction: 'serving_to_train' | 'train_to_serving';
  gpuType: string;
  count: number;
  emergency: boolean;
  /** 用户原始自然语言，写入工单 evidence */
  evidence?: string;
};

export type RequestCardMessage = BaseMessage & {
  type: 'request_card';
  payload: RequestCardPayload;
  submitted?: boolean;
};

export type ActionCardPayload = {
  host: string;
  workload: string;
  detail: string;
};

export type ActionCardMessage = BaseMessage & {
  type: 'action_card';
  payload: ActionCardPayload;
  done?: boolean;
};

export type CotStepBlock = {
  insight: string[];
  decision: string[];
  action: string[];
};

export type CotCandidateRow = {
  ip: string;
  score: number;
  steps: CotStepBlock;
};

export type CotCardMessage = BaseMessage & {
  type: 'cot_card';
  payload: { candidates: CotCandidateRow[] };
  executed?: boolean;
};

export type TerminalCardMessage = BaseMessage & {
  type: 'terminal_card';
  payload: { lines: string[] };
  visibleCount: number;
  done?: boolean;
};

/** Manus 风格：动态执行轨（Live Timeline） */
export type TimelineCardMessage = BaseMessage & {
  type: 'timeline_card';
};

export type Message =
  | TextMessage
  | RequestCardMessage
  | ActionCardMessage
  | CotCardMessage
  | TerminalCardMessage
  | TimelineCardMessage;

export function newId(prefix = 'm'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
