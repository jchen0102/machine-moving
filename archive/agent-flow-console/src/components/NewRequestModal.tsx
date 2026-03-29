import { Form, Input, InputNumber, Modal, Radio, Space, Typography } from 'antd';

const { Text } = Typography;

export type NewRequestValues = {
  nl: string;
  direction: 'offline-online' | 'online-offline';
  gpuType: string;
  count: number;
  dept: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  onSubmit: (v: NewRequestValues) => void;
};

export function NewRequestModal({ open, onClose, onSubmit }: Props) {
  const [form] = Form.useForm<NewRequestValues>();

  return (
    <Modal
      title="新建流转需求"
      open={open}
      onCancel={onClose}
      width={560}
      okText="解析并创建"
      onOk={() => form.submit()}
      destroyOnClose
    >
      <Text type="secondary" className="mb-4 block text-sm">
        支持自然语言描述；提交后由 Agent 解析为结构化 spec（Demo 为本地 Mock）。
      </Text>
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          nl: '帮我把离线池里 8 台 H800 转到在线推理池，部门：推荐算法，今晚前完成。',
          direction: 'offline-online',
          gpuType: 'H800',
          count: 8,
          dept: '推荐算法',
        }}
        onFinish={onSubmit}
      >
        <Form.Item label="自然语言意图" name="nl" rules={[{ required: true }]}>
          <Input.TextArea rows={4} className="font-sans" />
        </Form.Item>
        <Form.Item label="转换方向" name="direction" rules={[{ required: true }]}>
          <Radio.Group>
            <Space direction="vertical">
              <Radio value="offline-online">离线 → 在线</Radio>
              <Radio value="online-offline">在线 → 离线</Radio>
            </Space>
          </Radio.Group>
        </Form.Item>
        <Space wrap className="w-full">
          <Form.Item label="卡型" name="gpuType" rules={[{ required: true }]}>
            <Input className="w-40" />
          </Form.Item>
          <Form.Item label="台数" name="count" rules={[{ required: true }]}>
            <InputNumber min={1} max={999} className="w-32" />
          </Form.Item>
          <Form.Item label="需求部门" name="dept" rules={[{ required: true }]}>
            <Input className="w-48" />
          </Form.Item>
        </Space>
      </Form>
    </Modal>
  );
}
