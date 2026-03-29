/** 与系统设计文档 §3 Phase / §5 Tools 对齐的 Mock */

export type PhaseId = 'P1' | 'P2' | 'P3' | 'P4';

export interface ToolCall {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface PhaseStep {
  id: PhaseId;
  title: string;
  subtitle: string;
  status: 'pending' | 'running' | 'done' | 'error';
  tools: ToolCall[];
  startedAt?: string;
  endedAt?: string;
}

export interface AgentTask {
  taskId: string;
  requestId: string;
  title: string;
  direction: 'offline-online' | 'online-offline';
  dept: string;
  currentPhase: PhaseId;
  status: 'running' | 'blocked' | 'succeeded' | 'failed';
  blockReason?: string;
  nodes: string[];
  phases: PhaseStep[];
}

export interface RankRow {
  ip: string;
  score: number;
  idleRatio: number;
  selfDeptRatio: number;
  crossOwners: number;
}

export interface FlowRequest {
  id: string;
  summary: string;
  dept: string;
  createdAt: string;
  state: 'draft' | 'ranking' | 'executing' | 'done';
}

export interface OutreachRow {
  id: string;
  taskId: string;
  channel: string;
  owner: string;
  sentAt: string;
  messageId: string;
  status: 'delivered' | 'read';
}

export const MOCK_TASKS: AgentTask[] = [
  {
    taskId: 'FLOW-7a2c',
    requestId: 'REQ-20250320-001',
    title: '离线池转在线 H800 × 8',
    direction: 'offline-online',
    dept: '推荐算法',
    currentPhase: 'P4',
    status: 'running',
    nodes: ['10.2.3.88', '10.2.5.101'],
    phases: [
      {
        id: 'P1',
        title: '意图与数据汇聚',
        subtitle: 'GetHostInventory + GetContainerInventory',
        status: 'done',
        startedAt: '10:02:01',
        endedAt: '10:02:18',
        tools: [
          { name: 'GetHostInventory', ok: true, detail: 'hosts=1240' },
          { name: 'GetContainerInventory', ok: true, detail: 'rows=8832' },
          { name: 'JoinAndAggregate', ok: true, detail: 'JOIN 覆盖率 99.2%' },
        ],
      },
      {
        id: 'P2',
        title: '智能选机',
        subtitle: 'RankCandidates',
        status: 'done',
        startedAt: '10:02:18',
        endedAt: '10:03:05',
        tools: [
          { name: 'RankCandidates', ok: true, detail: 'Top-8 已确认' },
        ],
      },
      {
        id: 'P3',
        title: '阻断与触达',
        subtitle: 'CordonNode + SendIMAlert',
        status: 'done',
        startedAt: '10:03:06',
        endedAt: '10:03:42',
        tools: [
          { name: 'CordonNode', ok: true, detail: '2 nodes' },
          { name: 'SendIMAlert', ok: true, detail: '3 聚合卡片' },
        ],
      },
      {
        id: 'P4',
        title: '异步监听与收尾',
        subtitle: 'Watch + ChangeLabel',
        status: 'running',
        startedAt: '10:03:43',
        tools: [
          { name: 'GetHostInventory', ok: true, detail: 'poll' },
          { name: 'WatchNodeWorkloads', ok: true, detail: 'node=10.2.3.88' },
          { name: 'ChangeNodeLabel', ok: false, detail: '等待空载' },
        ],
      },
    ],
  },
  {
    taskId: 'FLOW-91bd',
    requestId: 'REQ-20250319-014',
    title: '在线池腾挪至离线 · 低业务牵扯',
    direction: 'online-offline',
    dept: '大模型推理',
    currentPhase: 'P3',
    status: 'blocked',
    blockReason: 'PDB：Infer-LLM 副本无法在其他节点就绪',
    nodes: ['10.2.3.45'],
    phases: [
      {
        id: 'P1',
        title: '意图与数据汇聚',
        subtitle: 'Phase 1',
        status: 'done',
        tools: [{ name: 'GetHostInventory', ok: true }, { name: 'GetContainerInventory', ok: true }],
      },
      {
        id: 'P2',
        title: '智能选机',
        subtitle: 'Phase 2',
        status: 'done',
        tools: [{ name: 'RankCandidates', ok: true }],
      },
      {
        id: 'P3',
        title: '阻断与触达',
        subtitle: 'Phase 3',
        status: 'running',
        tools: [
          { name: 'CordonNode', ok: true },
          { name: 'SendIMAlert', ok: true, detail: '@zhangsan' },
          { name: 'WatchNodeWorkloads', ok: false, detail: 'Draining 挂起' },
        ],
      },
      {
        id: 'P4',
        title: '异步监听与收尾',
        subtitle: 'Phase 4',
        status: 'pending',
        tools: [],
      },
    ],
  },
];

export const MOCK_RANK: RankRow[] = [
  { ip: '10.2.8.12', score: 0.91, idleRatio: 0.72, selfDeptRatio: 0.65, crossOwners: 2 },
  { ip: '10.2.8.44', score: 0.86, idleRatio: 0.68, selfDeptRatio: 0.58, crossOwners: 3 },
  { ip: '10.2.9.01', score: 0.82, idleRatio: 0.55, selfDeptRatio: 0.72, crossOwners: 1 },
];

export const MOCK_REQUESTS: FlowRequest[] = [
  { id: 'REQ-20250320-001', summary: '离线转在线 H800 × 8', dept: '推荐算法', createdAt: '2025-03-20 10:00', state: 'executing' },
  { id: 'REQ-20250319-014', summary: '在线转离线 · 低牵扯', dept: '大模型推理', createdAt: '2025-03-19 16:20', state: 'executing' },
  { id: 'REQ-20250318-003', summary: '离线转在线 A100 × 4', dept: '搜索', createdAt: '2025-03-18 09:10', state: 'done' },
];

export const MOCK_OUTREACH: OutreachRow[] = [
  { id: 'IM-001', taskId: 'FLOW-91bd', channel: '飞书', owner: 'zhangsan', sentAt: '2025-03-19 16:25', messageId: 'om_8x9k2', status: 'read' },
  { id: 'IM-002', taskId: 'FLOW-7a2c', channel: '飞书', owner: 'lisi', sentAt: '2025-03-20 10:03', messageId: 'om_7a2c1', status: 'delivered' },
];
