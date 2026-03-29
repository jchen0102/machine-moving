import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Modal, Popover, Space, Table, Tag, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { AlertBoard } from '../components/AlertBoard';
import { StatusStepper } from '../components/StatusStepper';
import { executeTaskAction, fetchAdminTasks } from '../lib/mockApi';
import type { AdminTask } from '../lib/types';

const { Title } = Typography;

export default function AdminDashboard(){
  const [rows,setRows]=useState<AdminTask[]>([]);
  const [loading,setLoading]=useState(true);
  const [actionLoading,setActionLoading]=useState<Record<string, boolean>>({});
  const [countdownTask,setCountdownTask]=useState<AdminTask | null>(null);
  const [seconds,setSeconds]=useState(3);

  useEffect(()=>{ fetchAdminTasks().then(t=>{setRows(t);setLoading(false);}); },[]);

  const timeoutCount = useMemo(()=>rows.filter(r=>r.status==='Blocked_Timeout').length,[rows]);
  const failedCount = useMemo(()=>rows.filter(r=>r.agent_failed).length,[rows]);

  useEffect(()=>{
    if(!countdownTask) return;
    if(seconds<=0) return;
    const timer=setTimeout(()=>setSeconds(s=>s-1),1000);
    return ()=>clearTimeout(timer);
  },[countdownTask,seconds]);

  async function runAction(task:AdminTask, action:'urge'|'rollback'|'force_clean'){
    const key = `${task.task_id}-${action}`;
    setActionLoading(v=>({...v,[key]:true}));
    await executeTaskAction();
    setActionLoading(v=>({...v,[key]:false}));
    message.success(`${task.task_id} 已执行 ${action}`);
  }

  const columns: ColumnsType<AdminTask> = [
    { title:'任务ID', dataIndex:'task_id' },
    { title:'状态步骤', render:(_,r)=><StatusStepper status={r.status} /> },
    { title:'目标节点', render:(_,r)=>r.target_nodes.join(', ') },
    {
      title:'选机解释',
      render:(_,r)=>{
        const top=r.blast_radius.candidates[0];
        return <Popover content={<div>{top.explain}<br/>运行Pod数: {top.running_pods}<br/>涉及部门: {top.involved_depts}</div>}><Tag color="blue">评分 {top.score}</Tag></Popover>;
      }
    },
    {
      title:'操作',
      render:(_,r)=><Space>
        <Button loading={actionLoading[`${r.task_id}-urge`]} onClick={()=>runAction(r,'urge')}>一键催办</Button>
        <Button danger onClick={()=>{setCountdownTask(r);setSeconds(3);}}>强制清理</Button>
        <Button loading={actionLoading[`${r.task_id}-rollback`]} onClick={()=>runAction(r,'rollback')}>回滚</Button>
      </Space>
    }
  ];

  return <div className="max-w-7xl mx-auto p-6 space-y-6">
    <Title level={3}>管理员视图 · 观测与兜底</Title>
    <AlertBoard timeoutCount={timeoutCount} failedCount={failedCount} />
    <Card title="流转任务" loading={loading}><Table rowKey="task_id" columns={columns} dataSource={rows} pagination={false} /></Card>

    <Modal
      title="强制清理二次确认"
      open={!!countdownTask}
      onCancel={()=>setCountdownTask(null)}
      okText={seconds>0?`请等待 ${seconds}s`:'确认强制清理'}
      okButtonProps={{danger:true, disabled:seconds>0, loading:countdownTask ? actionLoading[`${countdownTask.task_id}-force_clean`] : false}}
      onOk={async()=>{ if(!countdownTask) return; await runAction(countdownTask,'force_clean'); setCountdownTask(null);} }
    >
      高风险操作：将调用 Force Kill（前台术语：强制清理）。请确认已完成沟通与审批。
    </Modal>
  </div>;
}
