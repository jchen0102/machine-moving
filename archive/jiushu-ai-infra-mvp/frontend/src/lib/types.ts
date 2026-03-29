export type TaskStatus =
  | 'Evaluating'
  | 'Pending_Approval'
  | 'Disabled_Cordoned'
  | 'Migrating_Draining'
  | 'Blocked_Timeout'
  | 'Completed';

export type AdminTask = {
  task_id: string;
  direction: 'Online_to_Offline' | 'Offline_to_Online';
  status: TaskStatus;
  target_nodes: string[];
  blast_radius: {
    candidates: Array<{
      ip: string;
      score: number;
      explain: string;
      running_pods: number;
      involved_depts: number;
    }>;
  };
  agent_failed?: boolean;
};
