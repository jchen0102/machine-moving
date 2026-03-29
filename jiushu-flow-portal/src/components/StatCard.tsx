import { Card, Statistic } from 'antd';
import type { ReactNode } from 'react';

type StatCardProps = {
  title: string;
  value: number | string;
  suffix?: string;
  icon?: ReactNode;
  accentClass?: string;
  description?: string;
};

export function StatCard({
  title,
  value,
  suffix,
  icon,
  accentClass = 'from-slate-50 to-white',
  description,
}: StatCardProps) {
  return (
    <Card
      className={`rounded-2xl border-slate-200/80 shadow-sm bg-gradient-to-br ${accentClass}`}
      styles={{ body: { padding: '20px 22px' } }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500 mb-1">
            {title}
          </div>
          <Statistic
            value={value}
            suffix={suffix}
            valueStyle={{ fontSize: 28, fontWeight: 700, color: '#0f172a' }}
          />
          {description ? (
            <p className="mt-2 text-xs text-slate-500 leading-relaxed">{description}</p>
          ) : null}
        </div>
        {icon ? (
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/80 text-xl shadow-inner">
            {icon}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
