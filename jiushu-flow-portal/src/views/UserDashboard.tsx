import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Space,
  Spin,
  Typography,
} from 'antd';
import { FileAddOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { StatCard } from '../components/StatCard';
import {
  delay,
  mockUserQuota,
  mockUserTasks,
  type UserQuota,
  type UserTask,
} from '../mock/data';

const { Title, Paragraph, Text } = Typography;

export function UserDashboard() {
  const [quota, setQuota] = useState<UserQuota | null>(null);
  const [tasks, setTasks] = useState<UserTask[]>([]);
  const [pageLoading, setPageLoading] = useState(true);
  const [releaseLoading, setReleaseLoading] = useState(false);
  const [applyOpen, setApplyOpen] = useState(false);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [form] = Form.useForm<{ pool: 'online' | 'offline'; count: number }>();

  const pool = Form.useWatch('pool', form) ?? 'online';
  const count = Form.useWatch('count', form) ?? 1;

  const available = useMemo(() => {
    if (!quota) return 0;
    return pool === 'online' ? quota.onlineRemaining : quota.offlineRemaining;
  }, [quota, pool]);

  const overQuota = count > available;

  const load = useCallback(async () => {
    setPageLoading(true);
    const [q, t] = await Promise.all([
      delay(480, mockUserQuota),
      delay(620, mockUserTasks),
    ]);
    setQuota(q);
    setTasks(t);
    setPageLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const primaryTask = tasks[0];

  const handleReleaseDone = async () => {
    if (!primaryTask) return;
    setReleaseLoading(true);
    await delay(900, true);
    setReleaseLoading(false);
    setTasks((prev) => prev.filter((x) => x.id !== primaryTask.id));
    Modal.success({ title: '已记录', content: '平台将尽快校验释放结果并推进流转。' });
  };

  const handleSubmitApply = async () => {
    if (overQuota) return;
    setSubmitLoading(true);
    await delay(1100, true);
    setSubmitLoading(false);
    setApplyOpen(false);
    form.resetFields();
    Modal.success({ title: '申请已提交', content: '可在「进行中的流转申请」中关注审批与执行进度。' });
    if (quota) {
      setQuota({ ...quota, inFlightApplications: quota.inFlightApplications + 1 });
    }
  };

  return (
    <div className="min-h-screen bg-[var(--jiushu-bg)] pb-16">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur sticky top-0 z-10">
        <div className="mx-auto max-w-6xl px-6 py-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Text type="secondary" className="text-xs uppercase tracking-wider">
              业务方视图 · User
            </Text>
            <Title level={3} className="!mb-0 !mt-1">
              九数算法中台 · 配额与协作
            </Title>
            <Paragraph className="!mb-0 text-slate-500 text-sm max-w-xl">
              关注团队配额余量与待办协作；底层机器腾挪由平台自动编排，您只需配合关键节点确认。
            </Paragraph>
          </div>
          <Button
            type="primary"
            size="large"
            icon={<FileAddOutlined />}
            className="rounded-xl h-11 px-6"
            onClick={() => {
              form.setFieldsValue({ pool: 'online', count: 1 });
              setApplyOpen(true);
            }}
          >
            配额调整申请
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 pt-8 space-y-8">
        <Spin spinning={pageLoading} tip="加载团队配额与待办…">
          <section className="grid gap-4 sm:grid-cols-3">
            <StatCard
              title="在线配额余量"
              value={quota?.onlineRemaining ?? '—'}
              suffix="台"
              icon={<ThunderboltOutlined className="text-amber-500" />}
              accentClass="from-amber-50/80 to-white"
              description="可用于在线推理 / Serving 的剩余额度"
            />
            <StatCard
              title="离线配额余量"
              value={quota?.offlineRemaining ?? '—'}
              suffix="台"
              icon={<span role="img" aria-label="">🧮</span>}
              accentClass="from-violet-50/80 to-white"
              description="可用于训练 / 批任务的剩余额度"
            />
            <StatCard
              title="进行中的流转申请"
              value={quota?.inFlightApplications ?? '—'}
              suffix="笔"
              icon={<span role="img" aria-label="">📋</span>}
              accentClass="from-sky-50/80 to-white"
              description="含审批中与执行中的配额调整"
            />
          </section>
        </Spin>

        <section>
          <div className="flex items-center justify-between mb-3">
            <Title level={5} className="!mb-0">
              待办协作
            </Title>
            <Text type="secondary" className="text-xs">
              Action Required
            </Text>
          </div>

          {!pageLoading && primaryTask ? (
            <Card
              className="rounded-2xl border-rose-200 bg-gradient-to-br from-rose-50 via-white to-orange-50/50 shadow-md overflow-hidden"
              styles={{ body: { padding: 0 } }}
            >
              <div className="flex flex-col md:flex-row md:items-stretch">
                <div className="flex-1 p-6 md:p-8">
                  <div className="inline-flex items-center gap-2 rounded-full bg-rose-100/80 px-3 py-1 text-xs font-semibold text-rose-800 mb-3">
                    <span aria-hidden>🚨</span> 需要您立即处理
                  </div>
                  <Title level={4} className="!mt-0 !mb-2">
                    平台正在回收关联资源
                  </Title>
                  <Paragraph className="text-slate-700 text-base !mb-4">
                    您的服务 <Text strong>{primaryTask.serviceName}</Text>（IP:{' '}
                    <Text code className="!text-sm">
                      {primaryTask.ip}
                    </Text>
                    ）{primaryTask.message}
                  </Paragraph>
                  <Space wrap>
                    <Button
                      type="primary"
                      size="large"
                      className="rounded-xl min-w-[160px]"
                      loading={releaseLoading}
                      onClick={() => void handleReleaseDone()}
                    >
                      我已完成释放
                    </Button>
                    <Button type="link" className="!px-2" onClick={() => Modal.info({ title: '说明', content: '请联系值班或查看内部 Runbook 获取释放步骤。' })}>
                      查看释放指引
                    </Button>
                  </Space>
                </div>
                <div className="md:w-56 bg-rose-500/10 flex items-center justify-center p-6 border-t md:border-t-0 md:border-l border-rose-100">
                  <div className="text-center text-sm text-rose-900/80">
                    <div className="text-3xl mb-2" aria-hidden>
                      ⏱️
                    </div>
                    超时可能影响团队 SLA
                  </div>
                </div>
              </div>
            </Card>
          ) : !pageLoading ? (
            <Card className="rounded-2xl border-dashed border-slate-200 bg-white/60">
              <div className="py-10 text-center text-slate-500">
                暂无待办，配额申请进度请在列表中查看（演示数据）。
              </div>
            </Card>
          ) : null}
        </section>

        <section>
          <Title level={5}>近期申请（Mock）</Title>
          <Card className="rounded-2xl border-slate-200/80" size="small">
            <ul className="text-sm text-slate-600 space-y-2 m-0 pl-4 list-disc">
              <li>REQ-20250318-01 · 在线 +2 台 · 审批中</li>
              <li>REQ-20250317-03 · 离线 -1 台 · 已完成</li>
            </ul>
          </Card>
        </section>
      </main>

      <Modal
        title="配额调整申请"
        open={applyOpen}
        onCancel={() => setApplyOpen(false)}
        footer={null}
        destroyOnClose
        width={520}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ pool: 'online', count: 1 }}
          onFinish={() => void handleSubmitApply()}
        >
          <Form.Item label="资源池" name="pool" rules={[{ required: true }]}>
            <Radio.Group optionType="button" buttonStyle="solid">
              <Radio.Button value="online">在线</Radio.Button>
              <Radio.Button value="offline">离线</Radio.Button>
            </Radio.Group>
          </Form.Item>
          <Form.Item
            label="申请台数"
            name="count"
            rules={[{ required: true, message: '请选择或输入台数' }]}
          >
            <Select
              options={[1, 2, 3, 4, 5, 6, 8, 10, 12, 16].map((n) => ({
                label: `${n} 台`,
                value: n,
              }))}
            />
          </Form.Item>
          {overQuota ? (
            <div className="-mt-2 mb-4 text-sm text-rose-600 font-medium">
              申请数量（{count}）大于当前可用配额余量（{available}），请调低台数或联系平台管理员。
            </div>
          ) : (
            <div className="-mt-2 mb-4 text-xs text-slate-500">
              当前「{pool === 'online' ? '在线' : '离线'}」可用余量：{available} 台
            </div>
          )}
          <Form.Item label="业务说明" name="reason">
            <Input.TextArea rows={3} placeholder="例如：大促扩容、实验任务等（选填）" />
          </Form.Item>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setApplyOpen(false)}>取消</Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={submitLoading}
              disabled={overQuota}
            >
              提交申请
            </Button>
          </div>
        </Form>
      </Modal>
    </div>
  );
}
