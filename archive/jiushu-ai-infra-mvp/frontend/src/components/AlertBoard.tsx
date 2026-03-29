import { Card } from 'antd';

export function AlertBoard({ timeoutCount, failedCount }: { timeoutCount:number; failedCount:number }) {
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <Card className="bg-red-600 text-white border-red-400">迁移超时挂起: {timeoutCount} 个</Card>
      <Card className="bg-orange-500 text-white border-orange-400">Agent执行失败: {failedCount} 个</Card>
    </div>
  );
}
