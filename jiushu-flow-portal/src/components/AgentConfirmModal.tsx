import { Modal, Table, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { AgentCandidate } from '../mock/data';

const { Text } = Typography;

type AgentConfirmModalProps = {
  open: boolean;
  loading: boolean;
  candidates: AgentCandidate[];
  onCancel: () => void;
  onConfirm: () => void;
};

export function AgentConfirmModal({
  open,
  loading,
  candidates,
  onCancel,
  onConfirm,
}: AgentConfirmModalProps) {
  const columns: ColumnsType<AgentCandidate> = [
    {
      title: '节点',
      dataIndex: 'node',
      key: 'node',
      render: (t, r) => (
        <span>
          <Text strong>{t}</Text>
          <Text type="secondary" className="ml-2 text-xs">
            {r.rack}
          </Text>
        </span>
      ),
    },
    {
      title: (
        <Tooltip title="综合得分 = 空闲率得分 + 本部门业务占比得分（示意）">
          <span>总分</span>
        </Tooltip>
      ),
      dataIndex: 'totalScore',
      key: 'totalScore',
      width: 88,
      render: (v: number, row) => (
        <Tooltip
          title={
            <span className="text-xs">
              空闲率得分 {row.idleScore} + 本部门业务占比得分 {row.deptShareScore} = {v} 分
            </span>
          }
        >
          <Text strong className="cursor-help text-blue-600">
            {v}
          </Text>
        </Tooltip>
      ),
    },
    {
      title: '运行中 Pod 数',
      dataIndex: 'runningPods',
      key: 'runningPods',
      width: 120,
    },
    {
      title: '涉及业务方数',
      dataIndex: 'businessParties',
      key: 'businessParties',
      width: 120,
    },
  ];

  return (
    <Modal
      title="Agent 选机结果确认"
      open={open}
      onCancel={onCancel}
      onOk={onConfirm}
      okText="确认执行"
      cancelText="取消"
      confirmLoading={loading}
      width={880}
      destroyOnClose
    >
      <p className="mb-3 text-sm text-slate-600">
        以下为 Agent 基于策略与约束给出的候选排序。悬停「总分」可查看得分明细；爆炸半径列用于评估影响面。
      </p>
      <Table<AgentCandidate>
        rowKey="key"
        size="small"
        pagination={false}
        columns={columns}
        dataSource={candidates}
        scroll={{ x: 640 }}
      />
    </Modal>
  );
}
