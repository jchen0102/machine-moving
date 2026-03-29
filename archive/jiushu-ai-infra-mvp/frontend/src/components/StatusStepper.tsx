import { TaskStatus } from '../lib/types';

const seq: Array<{key:TaskStatus; text:string; icon:string}> = [
  { key: 'Evaluating', text:'待选机', icon:'⚪' },
  { key: 'Disabled_Cordoned', text:'已禁用', icon:'🔵' },
  { key: 'Migrating_Draining', text:'迁移中', icon:'🟡' },
  { key: 'Completed', text:'完成', icon:'⚪' },
];

function normalize(status: TaskStatus): TaskStatus {
  if (status === 'Pending_Approval') return 'Evaluating';
  if (status === 'Blocked_Timeout') return 'Migrating_Draining';
  return status;
}

export function StatusStepper({ status }: { status: TaskStatus }) {
  const current = seq.findIndex(s => s.key === normalize(status));
  return <div className="text-xs">{seq.map((s,i)=><span key={s.key} className={i<=current?'text-blue-600':'text-gray-400'}>{i>0?' -> ':''}{s.icon}{s.text}</span>)}</div>;
}
