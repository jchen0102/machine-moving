import type { AdminTask } from './types';

export const mockQuota = { onlineRemaining: 12, offlineRemaining: 8 };

export const mockAdminTasks: AdminTask[] = [
  {
    task_id: 'task-1001',
    direction: 'Online_to_Offline',
    status: 'Blocked_Timeout',
    agent_failed: true,
    target_nodes: ['10.1.1.10'],
    blast_radius: { candidates: [{ ip:'10.1.1.10', score:92, explain:'空闲率得分 40 + 本部门占比得分 52 = 92', running_pods:18, involved_depts:3 }] }
  },
  {
    task_id: 'task-1002',
    direction: 'Offline_to_Online',
    status: 'Migrating_Draining',
    target_nodes: ['10.1.1.11'],
    blast_radius: { candidates: [{ ip:'10.1.1.11', score:78, explain:'空闲率得分 36 + 本部门占比得分 42 = 78', running_pods:33, involved_depts:4 }] }
  }
];

export const mockActionRequired = {
  podId: 1,
  service: 'RecSys-v2',
  ip: '10.1.1.10'
};

export async function fetchQuota(){ return new Promise<typeof mockQuota>(r=>setTimeout(()=>r(mockQuota),500)); }
export async function fetchAdminTasks(){ return new Promise<AdminTask[]>(r=>setTimeout(()=>r(mockAdminTasks),650)); }
export async function confirmRelease(){ return new Promise<{ok:boolean}>(r=>setTimeout(()=>r({ok:true}),900)); }
export async function executeTaskAction(){ return new Promise<{ok:boolean}>(r=>setTimeout(()=>r({ok:true}),1000)); }
