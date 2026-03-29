import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Form, InputNumber, message, Typography } from 'antd';
import { ActionRequiredBanner } from '../components/ActionRequiredBanner';
import { confirmRelease, fetchQuota, mockActionRequired } from '../lib/mockApi';
const { Title } = Typography;

export default function UserDashboard(){
  const [quota,setQuota]=useState({onlineRemaining:0,offlineRemaining:0});
  const [loading,setLoading]=useState(true);
  const [confirmLoading,setConfirmLoading]=useState(false);
  const [form]=Form.useForm<{count:number}>();
  const count = Form.useWatch('count', form) ?? 1;

  useEffect(()=>{ fetchQuota().then(q=>{setQuota(q);setLoading(false);form.setFieldValue('count',1);}); },[form]);
  const over = useMemo(()=>count>quota.onlineRemaining,[count,quota.onlineRemaining]);

  return <div className="max-w-6xl mx-auto p-6 space-y-6">
    <Title level={3}>业务方视图 · 配额与待办</Title>
    <div className="grid grid-cols-2 gap-4">
      <Card loading={loading}>在线可用配额余量: <b>{quota.onlineRemaining}</b></Card>
      <Card loading={loading}>离线可用配额余量: <b>{quota.offlineRemaining}</b></Card>
    </div>
    <ActionRequiredBanner
      service={mockActionRequired.service}
      ip={mockActionRequired.ip}
      loading={confirmLoading}
      onConfirm={async()=>{setConfirmLoading(true); await confirmRelease(); setConfirmLoading(false); message.success('已通知后端更新 notify_status=confirmed');}}
    />
    <Card title="配额申请">
      <Form form={form} layout="vertical" onFinish={()=>message.success('申请已提交')}>
        <Form.Item name="count" label="申请台数" rules={[{required:true}]}> 
          <InputNumber min={1} />
        </Form.Item>
        {over ? <div className="text-red-600 mb-3">申请值不得大于在线可用配额余量（{quota.onlineRemaining}）</div> : null}
        <Button type="primary" htmlType="submit" disabled={over}>提交申请</Button>
      </Form>
    </Card>
  </div>;
}
