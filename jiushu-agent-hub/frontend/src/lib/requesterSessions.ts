import { newId, type Message, type RequestCardMessage } from '@/chat/messageTypes';
import { readLocalJson, writeLocalJson } from '@/lib/storage';
import { REQUEST_STATUS_LABEL, type RequestItem } from '@/lib/requestsApi';

/** 新建会话（左侧「发起新需求」） */
export const SESSION_COMPOSE_ID = 'session:compose';
/** Mock：历史工单 TS-001 */
export const MOCK_SESSION_TS001 = 'mock:TS-001';
/** Mock：待办工单 TS-002 */
export const MOCK_SESSION_TS002 = 'mock:TS-002';

export type RequesterSession = {
  id: string;
  title: string;
  /** 左侧列表展示用 */
  status: string;
  messages: Message[];
};

const CHAT_REQUESTER_SESSIONS_KEY = 'jiushu-agent-hub.chat.requester.sessions.v2';
const CHAT_REQUESTER_KEY_LEGACY = 'jiushu-agent-hub.chat.requester.v1';

const composeWelcome: Message[] = [
  {
    id: newId('welcome'),
    role: 'agent',
    type: 'text',
    content:
      '您好，我是九数算法中心 · 算力调度助理。直接输入需求，或点击下方预测胶囊开始；每条回复经大模型网关生成。若识别到算力申请意图，会附上「需求确认卡片」，确认后即写入工单队列供调度台受理。',
    createdAt: Date.now(),
  },
];

function mockTs001Messages(): Message[] {
  const uid = newId('u');
  const rcId = newId('rc');
  const card: RequestCardMessage = {
    id: rcId,
    role: 'agent',
    type: 'request_card',
    payload: {
      title: '算力流转 · 需求确认',
      dept: '搜推',
      direction: 'serving_to_train',
      gpuType: 'H800',
      count: 4,
      emergency: false,
      evidence: '搜推需要 4 台 H800 做在线转离线，尽量避开广告负载。',
    },
    submitted: true,
    createdAt: Date.now(),
  };
  return [
    {
      id: uid,
      role: 'user',
      type: 'text',
      content: '搜推需要 4 台 H800 做在线转离线，尽量避开广告负载。',
      createdAt: Date.now(),
    },
    {
      id: newId('a1'),
      role: 'agent',
      type: 'text',
      content:
        '已理解：在线池 → 离线池，4 台 H800，部门搜推。请核对下方需求卡片并提交，系统将生成工单 TS-001（演示数据）。',
      createdAt: Date.now(),
    },
    card,
    {
      id: newId('ack'),
      role: 'agent',
      type: 'text',
      content:
        '✅ 工单已写入队列（演示：历史工单 TS-001）。调度员可在「调度指挥中心」受理并接入环境快照。',
      createdAt: Date.now(),
    },
  ];
}

function mockTs002Messages(): Message[] {
  return [
    {
      id: newId('a0'),
      role: 'agent',
      type: 'text',
      content:
        '【🚨 资源腾挪配合】业务方您好：调度台需对节点 **11.87.16.194** 进行池化调整，请尽快协调缩容或迁移该宿主机上仍在线的工作负载。',
      createdAt: Date.now(),
    },
    {
      id: newId('ac'),
      role: 'agent',
      type: 'action_card',
      payload: {
        host: '11.87.16.194',
        workload: 'reco-serving-xx',
        detail:
          '该节点仍有 Running 训练/推理任务，请在 SLA 窗口内完成释放；完成后点击下方确认，调度台将继续执行后续步骤。',
      },
      done: false,
      createdAt: Date.now(),
    },
  ];
}

export function createDefaultRequesterSessions(): Record<string, RequesterSession> {
  return {
    [SESSION_COMPOSE_ID]: {
      id: SESSION_COMPOSE_ID,
      title: '✨ 发起新需求',
      status: '—',
      messages: composeWelcome,
    },
    [MOCK_SESSION_TS001]: {
      id: MOCK_SESSION_TS001,
      title: '历史工单 TS-001',
      status: '已提交',
      messages: mockTs001Messages(),
    },
    [MOCK_SESSION_TS002]: {
      id: MOCK_SESSION_TS002,
      title: '待办工单 TS-002',
      status: '待协同',
      messages: mockTs002Messages(),
    },
  };
}

function migrateLegacyV1(): Record<string, RequesterSession> | null {
  const old = readLocalJson<Message[]>(CHAT_REQUESTER_KEY_LEGACY);
  if (!old || !Array.isArray(old) || old.length === 0) return null;
  return {
    [SESSION_COMPOSE_ID]: {
      id: SESSION_COMPOSE_ID,
      title: '✨ 发起新需求',
      status: '—',
      messages: old,
    },
  };
}

export function loadRequesterSessionsMap(): Record<string, RequesterSession> {
  const raw = readLocalJson<Record<string, RequesterSession>>(CHAT_REQUESTER_SESSIONS_KEY);
  const legacy = migrateLegacyV1();
  const defaults = createDefaultRequesterSessions();
  if (!raw || typeof raw !== 'object') {
    return legacy ? { ...defaults, ...legacy } : { ...defaults };
  }
  const merged: Record<string, RequesterSession> = { ...defaults, ...raw };
  for (const key of Object.keys(defaults)) {
    if (!merged[key]?.messages?.length) merged[key] = defaults[key]!;
  }
  return merged;
}

export function saveRequesterSessionsMap(map: Record<string, RequesterSession>): void {
  writeLocalJson(CHAT_REQUESTER_SESSIONS_KEY, map);
}

export function resetComposeSession(messages: Message[] = composeWelcome): RequesterSession {
  return {
    id: SESSION_COMPOSE_ID,
    title: '✨ 发起新需求',
    status: '—',
    messages,
  };
}

/** 后端同步工单首次进入会话时的占位消息（与 Mock 会话隔离） */
export function ensureRemoteTicketSession(req: RequestItem): RequesterSession {
  return {
    id: req.id,
    title: req.title,
    status: REQUEST_STATUS_LABEL[req.status],
    messages: [
      {
        id: newId('sys'),
        role: 'system',
        type: 'text',
        content: `工单 ${req.id} · ${REQUEST_STATUS_LABEL[req.status]}`,
        createdAt: Date.now(),
      },
      {
        id: newId('hi'),
        role: 'agent',
        type: 'text',
        content:
          '这是本工单的独立会话。可在此补充说明；新建申请请切换到左侧「发起新需求」。',
        createdAt: Date.now(),
      },
    ],
  };
}
