import type { ReactNode } from 'react';
import { Steps } from 'antd';
import {
  ApiOutlined,
  BranchesOutlined,
  LockOutlined,
  RadarChartOutlined,
} from '@ant-design/icons';
import type { PhaseId } from '../mock/data';

const PHASES: { id: PhaseId; title: string; desc: string; icon: ReactNode }[] = [
  { id: 'P1', title: 'Phase 1', desc: '意图与数据汇聚', icon: <ApiOutlined /> },
  { id: 'P2', title: 'Phase 2', desc: '智能选机', icon: <RadarChartOutlined /> },
  { id: 'P3', title: 'Phase 3', desc: '阻断与触达', icon: <LockOutlined /> },
  { id: 'P4', title: 'Phase 4', desc: '监听与收尾', icon: <BranchesOutlined /> },
];

export function PhasePipeline({ current }: { current: PhaseId }) {
  const idx = PHASES.findIndex((p) => p.id === current);
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/50 p-4 backdrop-blur">
      <Steps
        current={idx >= 0 ? idx : 0}
        items={PHASES.map((p) => ({
          title: <span className="text-gray-100">{p.title}</span>,
          description: <span className="text-xs text-gray-500">{p.desc}</span>,
          icon: <span className="text-sky-400">{p.icon}</span>,
        }))}
      />
    </div>
  );
}
