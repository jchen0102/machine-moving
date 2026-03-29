/** Mock 数据：在离线资源流转 — User / Admin 双视角 */

import type { Session, Message, Artifact } from '../types';
import { SessionStatus } from '../types';

export type UserTask = {
  id: string;
  serviceName: string;
  ip: string;
  message: string;
  urgency: 'high' | 'medium';
};

export type UserQuota = {
  teamId: string;
  teamName: string;
  onlineRemaining: number;
  offlineRemaining: number;
  inFlightApplications: number;
};

export type AdminTaskStep =
  | 'pending_pick'
  | 'cordoning'
  | 'eviction_block'
  | 'completed';

export type AdminTask = {
  id: string;
  cluster: string;
  node: string;
  currentStep: AdminTaskStep;
  /** 卡点任务：展示人工干预按钮 */
  isBlocked: boolean;
  /** Agent 失败等 */
  agentFailed?: boolean;
};

export type AgentCandidate = {
  key: string;
  node: string;
  rack: string;
  totalScore: number;
  idleScore: number;
  deptShareScore: number;
  runningPods: number;
  businessParties: number;
};

export const mockUserQuota: UserQuota = {
  teamId: 'team-recsys',
  teamName: '推荐工程组',
  onlineRemaining: 12,
  offlineRemaining: 8,
  inFlightApplications: 3,
};

export const mockUserTasks: UserTask[] = [
  {
    id: 'ut-1',
    serviceName: 'RecSys-v2',
    ip: '10.12.88.42',
    message: '您的服务正在被平台回收，请尽快完成实例释放以便进入下一阶段。',
    urgency: 'high',
  },
];

export const mockAdminAlerts = {
  blockedCount: 4,
  agentFailedCount: 2,
};

export const mockAdminTasks: AdminTask[] = [
  {
    id: 'at-1',
    cluster: 'k8s-prod-a',
    node: 'gpu-node-07',
    currentStep: 'eviction_block',
    isBlocked: true,
  },
  {
    id: 'at-2',
    cluster: 'k8s-prod-b',
    node: 'cpu-node-21',
    currentStep: 'cordoning',
    isBlocked: true,
  },
  {
    id: 'at-3',
    cluster: 'k8s-staging',
    node: 'mem-node-03',
    currentStep: 'pending_pick',
    isBlocked: true,
  },
  {
    id: 'at-4',
    cluster: 'k8s-prod-a',
    node: 'gpu-node-12',
    currentStep: 'completed',
    isBlocked: true,
    agentFailed: true,
  },
  {
    id: 'at-5',
    cluster: 'k8s-prod-c',
    node: 'cpu-node-44',
    currentStep: 'cordoning',
    isBlocked: false,
    agentFailed: true,
  },
];

/** 与规格命名对齐的别名 */
export const userTasks = mockUserTasks;
export const adminTasks = mockAdminTasks;

export const mockAgentCandidates: AgentCandidate[] = [
  {
    key: 'c1',
    node: 'gpu-node-07',
    rack: 'R-A-12',
    totalScore: 92,
    idleScore: 40,
    deptShareScore: 52,
    runningPods: 18,
    businessParties: 3,
  },
  {
    key: 'c2',
    node: 'gpu-node-09',
    rack: 'R-A-14',
    totalScore: 78,
    idleScore: 35,
    deptShareScore: 43,
    runningPods: 42,
    businessParties: 7,
  },
  {
    key: 'c3',
    node: 'gpu-node-11',
    rack: 'R-B-02',
    totalScore: 65,
    idleScore: 28,
    deptShareScore: 37,
    runningPods: 56,
    businessParties: 9,
  },
];

/** 模拟网络延迟 */
export function delay<T>(ms: number, data: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(data), ms));
}

// =============================================================================
// Agentic UI - Session / Message / Artifact Mock 数据
// =============================================================================

/**
 * Mock Session 数据
 * - session-user-1: WAITING_USER_ACTION 状态的用户会话
 * - session-admin-1: PENDING_REVIEW 状态的管理员会话
 */
export const mockSessions: Session[] = [
  {
    id: 'session-user-1',
    title: 'RecSys-v2 实例回收确认',
    role: 'user',
    status: SessionStatus.WAITING_USER_ACTION,
    createdAt: Date.now() - 1000 * 60 * 5,
    updatedAt: Date.now() - 1000 * 60 * 2,
  },
  {
    id: 'session-admin-1',
    title: 'GPU 节点下线审核',
    role: 'admin',
    status: SessionStatus.PENDING_REVIEW,
    createdAt: Date.now() - 1000 * 60 * 10,
    updatedAt: Date.now() - 1000 * 60 * 1,
  },
];

/**
 * Mock Message 数据
 */
export const mockMessages: Message[] = [
  // === session-user-1 的消息 ===
  {
    id: 'msg-u1-1',
    sessionId: 'session-user-1',
    role: 'user',
    type: 'text',
    content: '我的 RecSys-v2 服务收到下线通知，需要释放 10.12.88.42 这个实例。',
    createdAt: Date.now() - 1000 * 60 * 5,
  },
  {
    id: 'msg-u1-2',
    sessionId: 'session-user-1',
    role: 'agent',
    type: 'cot_card',
    content: '我正在分析您的服务依赖关系... 发现该实例承载了 3 个在线 Pod，需要先进行流量迁移。',
    createdAt: Date.now() - 1000 * 60 * 4,
  },
  {
    id: 'msg-u1-3',
    sessionId: 'session-user-1',
    role: 'agent',
    type: 'request_card',
    content: '已为您生成了成本模型表格，请在确认后执行释放操作。',
    createdAt: Date.now() - 1000 * 60 * 3,
  },
  // === session-admin-1 的消息 ===
  {
    id: 'msg-a1-1',
    sessionId: 'session-admin-1',
    role: 'agent',
    type: 'cot_card',
    content: '收到 GPU 节点 gpu-node-07 下线请求，正在进行影响评估...',
    createdAt: Date.now() - 1000 * 60 * 10,
  },
  {
    id: 'msg-a1-2',
    sessionId: 'session-admin-1',
    role: 'agent',
    type: 'timeline',
    content: '影响评估完成：该节点承载 5 个生产 Pod，涉及 3 个业务方，建议择期执行。',
    createdAt: Date.now() - 1000 * 60 * 8,
  },
  {
    id: 'msg-a1-3',
    sessionId: 'session-admin-1',
    role: 'agent',
    type: 'action_card',
    content: '已生成拓扑图，请管理员审核节点下线的影响范围。',
    createdAt: Date.now() - 1000 * 60 * 6,
  },
];

/**
 * Mock Artifact 数据
 */
export const mockArtifacts: Artifact[] = [
  // === session-user-1 的 Artifact ===
  {
    id: 'artifact-u1-1',
    sessionId: 'session-user-1',
    type: 'cost_model_table',
    data: {
      headers: ['实例 IP', '当前负载', '预计节省成本', '影响业务'],
      rows: [
        ['10.12.88.42', '78%', '¥1,200/月', 'RecSys-v2'],
        ['10.12.88.43', '45%', '¥800/月', 'Search-v1'],
        ['10.12.88.44', '12%', '¥400/月', 'AdSelect'],
      ],
    },
    createdAt: Date.now() - 1000 * 60 * 2,
  },
  // === session-admin-1 的 Artifact ===
  {
    id: 'artifact-a1-1',
    sessionId: 'session-admin-1',
    type: 'topology_graph',
    data: {
      nodes: [
        { id: 'gpu-node-07', label: 'GPU Node 07', status: 'warning' },
        { id: 'pod-1', label: '推荐模型服务', status: 'running' },
        { id: 'pod-2', label: '特征工程', status: 'running' },
        { id: 'pod-3', label: '在线推理', status: 'running' },
      ],
      edges: [
        { from: 'gpu-node-07', to: 'pod-1' },
        { from: 'gpu-node-07', to: 'pod-2' },
        { from: 'gpu-node-07', to: 'pod-3' },
      ],
    },
    createdAt: Date.now() - 1000 * 60 * 6,
  },
  {
    id: 'artifact-a1-2',
    sessionId: 'session-admin-1',
    type: 'json_diff',
    data: {
      before: { replicas: 3, resources: { gpu: '2' } },
      after: { replicas: 2, resources: { gpu: '1' } },
      changedFields: ['replicas', 'resources.gpu'],
    },
    createdAt: Date.now() - 1000 * 60 * 5,
  },
];
