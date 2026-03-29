/**
 * 调度运营台（AdminConsole）工单级状态机，与后端 `requests.status`、§3 腾挪任务状态分层。
 */

export type TicketStatus =
  | 'PENDING_REVIEW'
  | 'EVALUATING'
  | 'WAITING_USER_ACTION'
  | 'READY_FOR_EXECUTION'
  | 'COMPLETED';

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  PENDING_REVIEW: '待受理',
  EVALUATING: '方案评估中',
  WAITING_USER_ACTION: '等待业务方释放',
  READY_FOR_EXECUTION: '可执行流转',
  COMPLETED: '已完成',
};

export const ADMIN_TICKET_FSM_KEY = 'jiushu-agent-hub.admin.ticketFsm.v1';
