/**
 * 全局应用状态管理
 * 定义角色和活跃画布数据
 */

import { create } from 'zustand';

/** 角色类型 */
export type Role = 'user' | 'admin';

/** 画布数据类型 */
export interface ActiveArtifact {
  type: 'quota_dashboard' | 'active_orders' | 'resource看板' | 'session_list' | 'cost_model' | null;
  data?: unknown;
  title?: string;
}

interface AppState {
  /** 当前角色 */
  role: Role;
  /** 设置角色 */
  setRole: (role: Role) => void;
  /** 切换角色 */
  toggleRole: () => void;

  /** 当前激活的右侧画布数据 */
  activeArtifact: ActiveArtifact;
  /** 设置活跃画布 */
  setActiveArtifact: (artifact: ActiveArtifact) => void;
  /** 清除活跃画布 */
  clearActiveArtifact: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  // 默认角色为业务用户
  role: 'user',

  setRole: (role) => set({ role }),

  toggleRole: () =>
    set((state) => ({
      role: state.role === 'user' ? 'admin' : 'user',
    })),

  // 初始状态：无活跃画布
  activeArtifact: {
    type: null,
    data: undefined,
    title: undefined,
  },

  setActiveArtifact: (artifact) => set({ activeArtifact: artifact }),

  clearActiveArtifact: () =>
    set({
      activeArtifact: {
        type: null,
        data: undefined,
        title: undefined,
      },
    }),
}));
