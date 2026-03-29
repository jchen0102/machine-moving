/**
 * 全局应用状态
 */

import { create } from 'zustand';
import type { SessionRole } from '../types';

interface AppState {
  role: SessionRole;
  setRole: (role: SessionRole) => void;
  toggleRole: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  role: 'user',
  setRole: (role) => set({ role }),
  toggleRole: () => set((state) => ({
    role: state.role === 'user' ? 'admin' : 'user'
  })),
}));
