import { Button, Card, Typography } from 'antd';
const { Text } = Typography;

export function ActionRequiredBanner({ service, ip, loading, onConfirm }: { service:string; ip:string; loading:boolean; onConfirm:()=>void }) {
  return (
    <Card className="border-rose-200 bg-rose-50">
      <div className="flex items-center justify-between gap-4">
        <div>
          <Text strong>🚨 您的服务 {service} 需进行资源迁移，平台已启动无损过桥（IP: {ip}）。</Text>
        </div>
        <Button type="primary" loading={loading} onClick={onConfirm}>我已完成释放</Button>
      </div>
    </Card>
  );
}
