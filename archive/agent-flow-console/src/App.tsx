import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  Drawer,
  Layout,
  Menu,
  Space,
  Table,
  Tag,
  Timeline,
  Typography,
  message,
} from 'antd';
import type { MenuProps } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ApartmentOutlined,
  BellOutlined,
  DashboardOutlined,
  FileSearchOutlined,
  PlusOutlined,
  SendOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import {
  MOCK_OUTREACH,
  MOCK_RANK,
  MOCK_REQUESTS,
  MOCK_TASKS,
  type AgentTask,
  type OutreachRow,
  type PhaseStep,
  type RankRow,
} from './mock/data';
import { NewRequestModal, type NewRequestValues } from './components/NewRequestModal';
import { PhasePipeline } from './components/PhasePipeline';

const { Header, Sider, Content } = Layout;
const { Title, Text, Paragraph } = Typography;

type NavKey = 'workbench' | 'requests' | 'selection' | 'tasks' | 'outreach';

const DIR: Record<string, string> = {
  'offline-online': '离线 → 在线',
  'online-offline': '在线 → 离线',
};

const STATUS_TAG: Record<AgentTask['status'], string> = {
  running: '进行中',
  blocked: '卡点',
  succeeded: '成功',
  failed: '失败',
};

const BADGE_STATUS: Record<
  AgentTask['status'],
  'success' | 'processing' | 'default' | 'error' | 'warning'
> = {
  running: 'processing',
  blocked: 'warning',
  succeeded: 'success',
  failed: 'error',
};

function TaskPhaseDetail({ task }: { task: AgentTask }) {
  return (
    <div className="space-y-6">
      <div>
        <Text type="secondary">关联需求</Text>
        <div className="font-mono text-sky-300">{task.requestId}</div>
      </div>
      <div>
        <Text type="secondary">涉及节点</Text>
        <div className="mt-1 flex flex-wrap gap-2">
          {task.nodes.map((n) => (
            <Tag key={n} className="font-mono">
              {n}
            </Tag>
          ))}
        </div>
      </div>
      {task.blockReason ? (
        <Card size="small" className="border-amber-500/40 bg-amber-500/10">
          <Text className="text-amber-100">卡点：{task.blockReason}</Text>
        </Card>
      ) : null}
      <div>
        <Title level={5} className="!mb-3 !text-gray-100">
          Agent 阶段与工具调用
        </Title>
        <Timeline
          items={task.phases.map((ph: PhaseStep) => ({
            color:
              ph.status === 'done'
                ? 'green'
                : ph.status === 'running'
                  ? 'blue'
                  : ph.status === 'error'
                    ? 'red'
                    : 'gray',
            children: (
              <div>
                <div className="font-medium text-gray-100">
                  {ph.id} {ph.title}
                </div>
                <div className="text-xs text-gray-500">{ph.subtitle}</div>
                <div className="mt-2 space-y-1">
                  {ph.tools.map((t) => (
                    <div
                      key={t.name + (t.detail ?? '')}
                      className="flex items-center justify-between rounded border border-white/10 bg-slate-900/80 px-2 py-1 font-mono text-xs"
                    >
                      <span className="text-cyan-300">{t.name}</span>
                      <span className={t.ok ? 'text-emerald-400' : 'text-amber-400'}>
                        {t.ok ? 'OK' : 'WAIT/FAIL'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ),
          }))}
        />
      </div>
      <Space>
        <Button type="primary" onClick={() => message.info('[Demo] 催办触达')}>
          催办 OWNER
        </Button>
        <Button onClick={() => message.info('[Demo] 转人工 Runbook')}>转人工</Button>
      </Space>
    </div>
  );
}

export default function App() {
  const [nav, setNav] = useState<NavKey>('workbench');
  const [drawerTask, setDrawerTask] = useState<AgentTask | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const running = useMemo(() => MOCK_TASKS.filter((t) => t.status === 'running' || t.status === 'blocked').length, []);
  const blocked = useMemo(() => MOCK_TASKS.filter((t) => t.status === 'blocked').length, []);

  const taskColumns: ColumnsType<AgentTask> = [
    { title: '任务 ID', dataIndex: 'taskId', render: (t) => <span className="font-mono text-sky-300">{t}</span> },
    { title: '需求单', dataIndex: 'requestId', render: (t) => <span className="font-mono text-gray-400">{t}</span> },
    {
      title: '方向',
      dataIndex: 'direction',
      render: (d: AgentTask['direction']) => DIR[d],
    },
    {
      title: '当前 Phase',
      dataIndex: 'currentPhase',
      render: (p: string) => <Tag color="geekblue">{p}</Tag>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      render: (s: AgentTask['status']) => <Badge status={BADGE_STATUS[s]} text={STATUS_TAG[s]} />,
    },
    {
      title: '操作',
      render: (_, row) => (
        <Button type="link" size="small" onClick={() => setDrawerTask(row)}>
          编排详情
        </Button>
      ),
    },
  ];

  const rankColumns: ColumnsType<RankRow> = [
    { title: '节点 IP', dataIndex: 'ip', render: (t) => <span className="font-mono">{t}</span> },
    { title: 'Score', dataIndex: 'score', sorter: (a, b) => a.score - b.score },
    { title: '空闲度', dataIndex: 'idleRatio', render: (v: number) => `${(v * 100).toFixed(0)}%` },
    { title: '本部门占比', dataIndex: 'selfDeptRatio', render: (v: number) => `${(v * 100).toFixed(0)}%` },
    { title: '跨部门 OWNER 数', dataIndex: 'crossOwners' },
  ];

  const outreachColumns: ColumnsType<OutreachRow> = [
    { title: '记录 ID', dataIndex: 'id', render: (t) => <span className="font-mono">{t}</span> },
    { title: '任务', dataIndex: 'taskId', render: (t) => <span className="font-mono text-sky-300">{t}</span> },
    { title: '渠道', dataIndex: 'channel' },
    { title: 'OWNER', dataIndex: 'owner' },
    { title: 'message_id', dataIndex: 'messageId', render: (t) => <span className="font-mono text-xs">{t}</span> },
    {
      title: '状态',
      dataIndex: 'status',
      render: (s) => (s === 'read' ? <Tag color="green">已读</Tag> : <Tag>已送达</Tag>),
    },
  ];

  const menuItems: MenuProps['items'] = [
    { key: 'workbench', icon: <DashboardOutlined />, label: '工作台' },
    { key: 'requests', icon: <FileSearchOutlined />, label: '流转需求' },
    { key: 'selection', icon: <ApartmentOutlined />, label: '选机与算力画像' },
    { key: 'tasks', icon: <UnorderedListOutlined />, label: '任务编排' },
    { key: 'outreach', icon: <BellOutlined />, label: '触达与协同' },
  ];

  const onMenuClick: MenuProps['onClick'] = (e) => setNav(e.key as NavKey);

  const handleNewRequest = (v: NewRequestValues) => {
    setModalOpen(false);
    message.success(`已创建需求（Mock）：${v.dept} · ${v.gpuType} × ${v.count}`);
  };

  return (
    <Layout className="min-h-full bg-transparent">
      <Sider width={236} className="border-r border-white/10 !bg-slate-950/90">
        <div className="px-4 py-5">
          <div className="text-xs uppercase tracking-widest text-sky-400/90">九数算法中心</div>
          <div className="mt-1 text-base font-semibold text-gray-100">Agent 在离线流转</div>
          <Text type="secondary" className="text-xs">
            算力治理 · Demo
          </Text>
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[nav]}
          items={menuItems}
          onClick={onMenuClick}
          className="border-none bg-transparent"
        />
        <div className="mt-auto px-4 py-6 text-xs text-gray-600">
          snapshot: mock-20250320
          <br />
          无后端接口
        </div>
      </Sider>
      <Layout className="bg-transparent">
        <Header className="flex items-center justify-between border-b border-white/10 !bg-slate-950/50 !px-8 backdrop-blur">
          <div>
            <Title level={4} className="!mb-0 !text-gray-100">
              {nav === 'workbench' && '工作台'}
              {nav === 'requests' && '流转需求'}
              {nav === 'selection' && '选机与算力画像'}
              {nav === 'tasks' && '任务编排'}
              {nav === 'outreach' && '触达与协同'}
            </Title>
            <Text type="secondary" className="text-sm">
              全局概览 → 任务追踪 → 异常卡点干预
            </Text>
          </div>
          <Space>
            <Button icon={<SendOutlined />} onClick={() => message.info('[Demo] 同步数据快照')}>
              同步快照
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>
              新建流转需求
            </Button>
          </Space>
        </Header>
        <Content className="overflow-auto p-8">
          {nav === 'workbench' && (
            <div className="mx-auto max-w-6xl space-y-6">
              <div className="grid gap-4 md:grid-cols-3">
                <Card className="border-white/10 bg-slate-900/60" size="small">
                  <Text type="secondary">进行中任务</Text>
                  <div className="mt-1 text-3xl font-semibold text-sky-300">{running}</div>
                </Card>
                <Card className="border-white/10 bg-slate-900/60" size="small">
                  <Text type="secondary">需介入（卡点）</Text>
                  <div className="mt-1 text-3xl font-semibold text-amber-300">{blocked}</div>
                </Card>
                <Card className="border-white/10 bg-slate-900/60" size="small">
                  <Text type="secondary">数据快照</Text>
                  <div className="mt-1 font-mono text-sm text-emerald-300">JOIN 覆盖率 99.2%</div>
                </Card>
              </div>
              <PhasePipeline current="P2" />
              <Paragraph type="secondary" className="!mb-0 text-sm">
                工作台展示全局 Phase 管线与汇总指标；下方可切换到「任务编排」查看单任务工具链。
              </Paragraph>
              <Card title="进行中的 Agent 任务" className="border-white/10 bg-slate-900/40">
                <Table rowKey="taskId" columns={taskColumns} dataSource={MOCK_TASKS} pagination={false} size="small" />
              </Card>
            </div>
          )}

          {nav === 'requests' && (
            <div className="mx-auto max-w-5xl">
              <Card
                title="流转需求单（Flow Request）"
                extra={
                  <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>
                    新建
                  </Button>
                }
                className="border-white/10 bg-slate-900/40"
              >
                <Table
                  rowKey="id"
                  dataSource={MOCK_REQUESTS}
                  pagination={false}
                  columns={[
                    { title: '需求 ID', dataIndex: 'id', render: (t) => <span className="font-mono text-sky-300">{t}</span> },
                    { title: '摘要', dataIndex: 'summary' },
                    { title: '部门', dataIndex: 'dept' },
                    { title: '创建时间', dataIndex: 'createdAt' },
                    {
                      title: '状态',
                      dataIndex: 'state',
                      render: (s: string) => {
                        const m: Record<string, string> = {
                          draft: '草稿',
                          ranking: '选机中',
                          executing: '执行中',
                          done: '已完成',
                        };
                        return <Tag>{m[s] ?? s}</Tag>;
                      },
                    },
                  ]}
                />
              </Card>
            </div>
          )}

          {nav === 'selection' && (
            <div className="mx-auto max-w-6xl space-y-4">
              <Card className="border-white/10 bg-slate-900/40" size="small">
                <Space split={<span className="text-gray-600">|</span>}>
                  <Text>宿主机表行数：1240</Text>
                  <Text>容器表行数：8832</Text>
                  <Text className="text-emerald-400">校验：已用卡 vs 容器汇总 Δ &lt; 0.5%</Text>
                </Space>
              </Card>
              <Card title="Cost Model 候选排名（Mock）" className="border-white/10 bg-slate-900/40">
                <Table rowKey="ip" columns={rankColumns} dataSource={MOCK_RANK} pagination={false} />
              </Card>
            </div>
          )}

          {nav === 'tasks' && (
            <div className="mx-auto max-w-6xl">
              <Card title="任务编排 · 状态机与工具调用" className="border-white/10 bg-slate-900/40">
                <Table rowKey="taskId" columns={taskColumns} dataSource={MOCK_TASKS} />
              </Card>
            </div>
          )}

          {nav === 'outreach' && (
            <div className="mx-auto max-w-6xl">
              <Card title="IM 触达记录（聚合 OWNER）" className="border-white/10 bg-slate-900/40">
                <Table rowKey="id" columns={outreachColumns} dataSource={MOCK_OUTREACH} pagination={false} />
              </Card>
            </div>
          )}
        </Content>
      </Layout>

      <Drawer
        title={drawerTask ? `编排详情 · ${drawerTask.taskId}` : ''}
        placement="right"
        width={440}
        onClose={() => setDrawerTask(null)}
        open={!!drawerTask}
        className="[&_.ant-drawer-content]:!bg-[#0f172a]"
      >
        {drawerTask ? <TaskPhaseDetail task={drawerTask} /> : null}
      </Drawer>

      <NewRequestModal open={modalOpen} onClose={() => setModalOpen(false)} onSubmit={handleNewRequest} />
    </Layout>
  );
}
