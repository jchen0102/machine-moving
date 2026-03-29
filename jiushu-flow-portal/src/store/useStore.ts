/**
 * 九数算力调度底座 - 全局状态管理
 * 使用 Zustand 管理 sessions、messages、artifacts
 */

import { create } from 'zustand';
import type { Session, Message, Artifact, SessionStatus } from '../types';
import { mockSessions, mockMessages, mockArtifacts } from '../mock/data';

/** Store 状态结构 */
interface AppState {
  // 数据
  sessions: Session[];
  messages: Message[];
  artifacts: Artifact[];

  // 激活状态
  activeSessionId: string | null;
  activeArtifactId: string | null;

  // Session 操作
  addSession: (session: Session) => void;
  updateSession: (id: string, updates: Partial<Session>) => void;
  setActiveSession: (id: string | null) => void;

  // Message 操作
  addMessage: (message: Message) => void;
  getMessagesBySession: (sessionId: string) => Message[];

  // Artifact 操作
  addArtifact: (artifact: Artifact) => void;
  setActiveArtifact: (id: string | null) => void;
  getArtifactsBySession: (sessionId: string) => Artifact[];

  // 辅助
  getActiveSession: () => Session | undefined;
  getActiveArtifact: () => Artifact | undefined;
}

export const useStore = create<AppState>((set, get) => ({
  // 初始数据（从 Mock 加载）
  sessions: [],
  messages: [],
  artifacts: [],

  // 激活状态 - 初始无会话
  activeSessionId: null,
  activeArtifactId: null,

  // ==================== Session 操作 ====================

  addSession: (session) =>
    set((state) => ({
      sessions: [...state.sessions, session],
    })),

  updateSession: (id, updates) =>
    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === id ? { ...s, ...updates } : s
      ),
    })),

  setActiveSession: (id) =>
    set({ activeSessionId: id, activeArtifactId: null }),

  // ==================== Message 操作 ====================

  addMessage: (message) =>
    set((state) => ({
      messages: [...state.messages, message],
    })),

  getMessagesBySession: (sessionId) => {
    return get().messages.filter((m) => m.sessionId === sessionId);
  },

  // ==================== Artifact 操作 ====================

  addArtifact: (artifact) =>
    set((state) => ({
      artifacts: [...state.artifacts, artifact],
    })),

  setActiveArtifact: (id) =>
    set({ activeArtifactId: id }),

  getArtifactsBySession: (sessionId) => {
    return get().artifacts.filter((a) => a.sessionId === sessionId);
  },

  // ==================== 辅助 getter ====================

  getActiveSession: () => {
    const { sessions, activeSessionId } = get();
    return sessions.find((s) => s.id === activeSessionId);
  },

  getActiveArtifact: () => {
    const { artifacts, activeArtifactId } = get();
    return artifacts.find((a) => a.id === activeArtifactId);
  },
}));

/**
 * 便捷 hook：获取当前会话的消息列表
 */
export const useCurrentMessages = () => {
  const activeSessionId = useStore((s) => s.activeSessionId);
  const messages = useStore((s) => s.messages);
  if (!activeSessionId) return [];
  return messages.filter((m) => m.sessionId === activeSessionId);
};

/**
 * 便捷 hook：获取当前会话的 Artifact 列表
 */
export const useCurrentArtifacts = () => {
  const activeSessionId = useStore((s) => s.activeSessionId);
  const artifacts = useStore((s) => s.artifacts);
  if (!activeSessionId) return [];
  return artifacts.filter((a) => a.sessionId === activeSessionId);
};

/**
 * 便捷 hook：会话状态统计
 */
export const useSessionStats = () => {
  const sessions = useStore((s) => s.sessions);
  return {
    total: sessions.length,
    byStatus: sessions.reduce<Record<SessionStatus, number>>((acc, s) => {
      acc[s.status] = (acc[s.status] || 0) + 1;
      return acc;
    }, {} as Record<SessionStatus, number>),
  };
};
