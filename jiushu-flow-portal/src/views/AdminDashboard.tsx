import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Modal, Space, Spin, Table, Tag, Typography } from 'antd';
import {
  BellOutlined,
  BugOutlined,
  RollbackOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { AgentConfirmModal } from '../components/AgentConfirmModal';
import { StatusStepper } from '../components/StatusStepper';
import {
  delay,
  mockAdminAlerts,
  mockAdminTasks,
  mockAgentCandidates,
  type AdminTask,
} from '../mock/data';

function alertCounts(tasks: AdminTask[]) {
  const blocked = tasks.filter((t) => t.isBlocked).length;
  const agentFailed = tasks.filter((t) => t.agentFailed).length;
  return { blocked, agentFailed };
}

const { Title, Text, Paragraph } = Typography;

type ActionKey = 'im' | 'force' | 'rollback';

export function AdminDashboard() {
  const [tasks, setTasks] = useState<AdminTask[]>([]);
  const [pageLoading, setPageLoading] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<Record<string, Partial<Record<ActionKey, boolean>>>>({});

  const setRowAction = (taskId: string, key: ActionKey, v: boolean) => {
    setActionLoading((prev) => ({
      ...prev,
      [taskId]: { ...prev[taskId], [key]: v },
    }));
  };

  const load = useCallback(async () => {
    setPageLoading(true);
    const t = await delay(550, mockAdminTasks);
    setTasks(t);
    setPageLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (taskId: string, key: ActionKey, ms: number) => {
    setRowAction(taskId, key, true);
    await delay(ms, true);
    setRowAction(taskId, key, false);
    Modal.success({
      title: '操作已受理',
      content:
        key === 'im'
          ? '已通过 IM 通道向业务方发送催办（Mock）。'
          : key === 'force'
            ? '强制驱逐指令已下发，请关注 Agent 回执（Mock）。'
            : '回滚任务已创建，请在工作台跟踪（Mock）。',
    });
  };

  const { blocked: blockedCount, agentFailed: agentFailedCount } =
    tasks.length > 0
      ? alertCounts(tasks)
      : {
          blocked: mockAdminAlerts.blockedCount,
          agentFailed: mockAdminAlerts.agentFailedCount,
        };

  const handleConfirmAgent = async () => {
    setConfirmLoading(true);
    await delay(1200, true);
    setConfirmLoading(false);
    setConfirmOpen(false);
    Modal.success({ title: '已确认执行', content: '编排将继续推进至封锁 / 驱逐阶段（Mock）。' });
  };

  const columns: ColumnsType<AdminTask> = [
    {
      title: '集群',
      dataIndex: 'cluster',
      key: 'cluster',
      width: 140,
    },
    {
      title: '节点',
      dataIndex: 'node',
      key: 'node',
      width: 140,
      render: (t, row) => (
        <span>
          <Text strong>{t}</Text>
          {row.agentFailed ? (
            <Tag color="red" className="ml-2 !text-[10px]">
              Agent 异常
            </Tag>
          ) : null}
        </span>
      ),
    },
    {
      title: '状态流转',
      key: 'step',
      render: (_, row) => <StatusStepper current={row.currentStep} />,
    },
    {
      title: '人工干预',
      key: 'actions',
      width: 360,
      render: (_, row) => {
        const blocked = row.isBlocked;
        const loadIm = actionLoading[row.id]?.im;
        const loadFk = actionLoading[row.id]?.force;
        const loadRb = actionLoading[row.id]?.rollback;
        return (
          <Space wrap size="small">
            <Button
              size="small"
              icon={<BellOutlined />}
              disabled={!blocked}
              loading={loadIm}
              onClick={() => (blocked ? void runAction(row.id, 'im', 700) : undefined)}
            >
              一键催办 (IM)
            </Button>
            <Button
              size="small"
              danger
              icon={<ThunderboltOutlined />}
              disabled={!blocked}
              loading={loadFk}
              onClick={() => (blocked ? void runAction(row.id, 'force', 950) : undefined)}
            >
              强制驱逐 (Force Kill)
            </Button>
            <Button
              size="small"
              icon={<RollbackOutlined />}
              loading={loadRb}
              onClick={() => void runAction(row.id, 'rollback', 800)}
            >
              回滚 (Rollback)
            </Button>
          </Space>
        );
      },
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--jiushu-bg)] pb-16">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur sticky top-0 z-10">
        <div className="mx-auto max-w-7xl px-6 py-5">
          <Text type="secondary" className="text-xs uppercase tracking-wider">
            平台管理员 · Admin
          </Text>
          <Title level={3} className="!mb-1 !mt-1">
            九数算法中台 · 在离线资源流转
          </Title>
          <Paragraph className="!mb-0 text-slate-500 text-sm max-w-2xl">
            全局水位与异常卡点一览；任务状态以状态机步骤展示，选机结果支持可解释性与爆炸半径评估。
          </Paragraph>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 pt-6 space-y-6">
        <section className="grid gap-4 md:grid-cols-2">
          <Card
            className="rounded-2xl border-rose-300/80 bg-gradient-to-br from-rose-600 to-red-700 text-white shadow-lg"
            styles={{ body: { padding: '20px 22px' } }}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-rose-100/90">
                  异常监控
                </div>
                <div className="mt-2 text-3xl font-bold tracking-tight">
                  卡点挂起: {blockedCount} 个
                </div>
                <p className="mt-2 text-sm text-rose-100/90 leading-snug">
                  需业务配合或人工决策的阻塞任务（演示静态值，可与列表联动）。
                </p>
              </div>
              <BugOutlined className="text-5xl text-white/25" />
            </div>
          </Card>
          <Card
            className="rounded-2xl border-orange-300/80 bg-gradient-to-br from-orange-500 to-amber-600 text-white shadow-lg"
            styles={{ body: { padding: '20px 22px' } }}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-orange-50/95">
                  Agent 健康
                </div>
                <div className="mt-2 text-3xl font-bold tracking-tight">
                  Agent 执行失败: {agentFailedCount} 个
                </div>
                <p className="mt-2 text-sm text-orange-50/95 leading-snug">
                  含选机失败、驱逐超时等需重试或回滚的场景（演示静态值）。
                </p>
              </div>
              <ThunderboltOutlined className="text-5xl text-white/25" />
            </div>
          </Card>
        </section>

        <Card
          className="rounded-2xl border-slate-200/80 shadow-sm"
          title="任务列表（状态机）"
          extra={
            <Space>
              <Button type="primary" onClick={() => setConfirmOpen(true)}>
                打开 Agent 选机结果确认
              </Button>
              <Button onClick={() => void load()}>刷新</Button>
            </Space>
          }
        >
          <Spin spinning={pageLoading}>
            <Table<AdminTask>
              rowKey="id"
              columns={columns}
              dataSource={tasks}
              pagination={false}
              scroll={{ x: 960 }}
            />
          </Spin>
        </Card>
      </main>

      <AgentConfirmModal
        open={confirmOpen}
        loading={confirmLoading}
        candidates={mockAgentCandidates}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleConfirmAgent()}
      />
    </div>
  );
}
