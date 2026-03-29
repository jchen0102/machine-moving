/**
 * 九数算力调度底座 - 核心类型定义
 * 对标 Agentic UI 范式：Session / Message / Artifact
 */

/** 会话状态枚举 */
export enum SessionStatus {
  /** 等待管理员审核 */
  PENDING_REVIEW = 'PENDING_REVIEW',
  /** AI 正在评估中 */
  EVALUATING = 'EVALUATING',
  /** 等待用户操作 */
  WAITING_USER_ACTION = 'WAITING_USER_ACTION',
  /** 准备执行 */
  READY_FOR_EXECUTION = 'READY_FOR_EXECUTION',
  /** 已完成 */
  COMPLETED = 'COMPLETED',
}

/** 会话角色 */
export type SessionRole = 'user' | 'admin';

/** 会话类型 - 按需求分类 */
export type SessionType =
  | 'quota'           // 配额查询
  | 'machine_apply'   // 机器申请
  | 'machine_coord'   // 机器协调
  | 'emergency'       // 紧急扩容
  | 'offline_to_online'  // 离线转在线
  | 'online_to_offline'  // 在线转离线
  | 'cluster_analysis'    // 集群分析
  | 'general';            // 通用对话

/** 会话类型标签 */
export const SESSION_TYPE_LABELS: Record<SessionType, { icon: string; label: string; color: string }> = {
  quota: { icon: '📊', label: '配额查询', color: '#3b82f6' },
  machine_apply: { icon: '🖥️', label: '机器申请', color: '#22c55e' },
  machine_coord: { icon: '🎯', label: '机器协调', color: '#f59e0b' },
  emergency: { icon: '🚨', label: '紧急扩容', color: '#ef4444' },
  offline_to_online: { icon: '🔄', label: '离线转在线', color: '#8b5cf6' },
  online_to_offline: { icon: '🔁', label: '在线转离线', color: '#06b6d4' },
  cluster_analysis: { icon: '📈', label: '集群分析', color: '#ec4899' },
  general: { icon: '💬', label: '通用对话', color: '#6b7280' },
};

/**
 * 会话（Session）
 * 代表一次用户与 AI Agent 的完整交互会话
 */
export interface Session {
  id: string;
  title: string;
  type: SessionType;
  role: SessionRole;
  status: SessionStatus;
  createdAt?: number;
  updatedAt?: number;
}

/** 消息角色 */
export type MessageRole = 'user' | 'agent';

/** 消息类型 */
export type MessageType =
  | 'text'           // 纯文本消息
  | 'request_card'   // 请求确认卡片（用户需确认操作）
  | 'action_card'   // 操作执行卡片（展示正在执行的操作）
  | 'cot_card'      // 思维链卡片（展示 AI 推理过程）
  | 'timeline'      // 时间线卡片（展示任务进度）
  | 'image_analysis'; // 图片分析卡片

/**
 * 消息（Message）
 * 会话中的每条消息，支持多种类型
 */
export interface Message {
  id: string;
  sessionId: string;
  role: MessageRole;
  type: MessageType;
  content: string;
  imageUrls?: string[];        // 图片 URL 或 base64 数组
  thinkingChain?: string[];   // 思考链数组
  createdAt?: number;
}

/** 画布数据类型 */
export type ArtifactType =
  | 'topology_graph'      // 拓扑图
  | 'cost_model_table'   // 成本模型表格
  | 'json_diff';          // JSON 差异对比

/**
 * 动态画布数据（Artifact）
 * 用于存储和展示 AI Agent 生成的可视化内容
 */
export interface Artifact {
  id: string;
  sessionId: string;
  type: ArtifactType;
  data: unknown;
  title?: string;
  createdAt?: number;
}
