/**
 * 左侧边栏 - Manus 风格卡片式会话列表
 */

import { useState } from 'react';
import { useStore } from '../../store/useStore';
import { useAppStore } from '../../store/useAppStore';
import { SessionStatus, SESSION_TYPE_LABELS } from '../../types';

const STATUS_CONFIG: Record<SessionStatus, { label: string; color: string }> = {
  [SessionStatus.PENDING_REVIEW]: { label: '待审核', color: '#eab308' },
  [SessionStatus.EVALUATING]: { label: '分析中', color: '#3b82f6' },
  [SessionStatus.WAITING_USER_ACTION]: { label: '等待确认', color: '#f97316' },
  [SessionStatus.READY_FOR_EXECUTION]: { label: '待执行', color: '#22c55e' },
  [SessionStatus.COMPLETED]: { label: '已完成', color: '#71717a' },
};

function formatTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  if (hours < 24) return `${hours} 小时前`;
  return `${days} 天前`;
}

export function Sidebar() {
  const { sessions, activeSessionId, setActiveSession, addSession } = useStore();
  const { role, setRole } = useAppStore();
  const [hoveredSession, setHoveredSession] = useState<string | null>(null);

  const handleNewTask = () => {
    const newSession = {
      id: `session-${Date.now()}`,
      title: '新需求',
      role: role,
      status: SessionStatus.PENDING_REVIEW,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    addSession(newSession);
    setActiveSession(newSession.id);
  };

  return (
    <div className="h-full flex flex-col" style={{ background: '#ffffff' }}>
      {/* 顶部 Logo + 角色切换 */}
      <div className="px-4 py-5 border-b" style={{ borderColor: '#e4e4e7' }}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center text-base font-bold" style={{ background: '#2563eb', color: '#ffffff' }}>
              ⚡
            </div>
            <div>
              <div className="text-sm font-semibold" style={{ color: '#18181b' }}>Flow Agent</div>
              <div className="text-xs" style={{ color: '#71717a' }}>智能调度助手</div>
            </div>
          </div>
        </div>

        {/* 角色切换 */}
        <div className="flex gap-1 p-1 rounded-xl" style={{ background: '#f4f4f5' }}>
          <button
            onClick={() => setRole('user')}
            className="flex-1 py-2 text-xs font-medium rounded-lg transition-all"
            style={{
              background: role === 'user' ? '#ffffff' : 'transparent',
              color: role === 'user' ? '#18181b' : '#71717a',
              boxShadow: role === 'user' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
            }}
          >
            👤 业务方
          </button>
          <button
            onClick={() => setRole('admin')}
            className="flex-1 py-2 text-xs font-medium rounded-lg transition-all"
            style={{
              background: role === 'admin' ? '#ffffff' : 'transparent',
              color: role === 'admin' ? '#18181b' : '#71717a',
              boxShadow: role === 'admin' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
            }}
          >
            🔧 管理员
          </button>
        </div>

        {/* 新建任务按钮 */}
        <button
          onClick={handleNewTask}
          className="w-full mt-4 py-3 rounded-xl text-sm font-semibold transition-all hover:opacity-90"
          style={{ background: '#18181b', color: '#ffffff' }}
        >
          + 新建任务
        </button>
      </div>

      {/* 会话列表 */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        <div className="px-2 py-2 text-xs font-medium uppercase tracking-wider mb-2" style={{ color: '#a1a1aa' }}>
          对话列表
        </div>
        <div className="space-y-2">
          {sessions
            .filter((s) => s.role === role)
            .map((session) => {
              const isActive = session.id === activeSessionId;
              const isHovered = hoveredSession === session.id;
              const status = STATUS_CONFIG[session.status];

              const typeInfo = SESSION_TYPE_LABELS[session.type] || SESSION_TYPE_LABELS.general;

              return (
                <button
                  key={session.id}
                  onClick={() => setActiveSession(session.id)}
                  onMouseEnter={() => setHoveredSession(session.id)}
                  onMouseLeave={() => setHoveredSession(null)}
                  className="w-full text-left p-4 rounded-xl transition-all"
                  style={{
                    background: isActive ? '#f4f4f5' : isHovered ? '#fafafa' : 'transparent',
                    border: `1px solid ${isActive ? '#e4e4e7' : 'transparent'}`,
                  }}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center text-sm flex-shrink-0"
                      style={{ background: isActive ? typeInfo.color : '#f4f4f5', color: isActive ? '#fff' : typeInfo.color }}
                    >
                      {typeInfo.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate" style={{ color: isActive ? '#18181b' : '#71717a' }}>
                        {session.title}
                      </div>
                      <div className="text-xs mt-1" style={{ color: '#a1a1aa' }}>
                        {formatTime(session.createdAt ?? Date.now())}
                      </div>
                      <div className="flex items-center gap-2 mt-2">
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
                          style={{ background: `${status.color}15`, color: status.color }}
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ background: status.color }} />
                          {status.label}
                        </span>
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
                          style={{ background: `${typeInfo.color}15`, color: typeInfo.color }}
                        >
                          {typeInfo.icon} {typeInfo.label}
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
        </div>
      </div>

      {/* 底部用户信息 */}
      <div className="px-4 py-4 border-t" style={{ borderColor: '#e4e4e7' }}>
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm" style={{ background: '#f4f4f5' }}>
            {role === 'user' ? '👤' : '🔧'}
          </div>
          <div>
            <div className="text-sm font-medium" style={{ color: '#18181b' }}>
              {role === 'user' ? '业务用户' : '平台管理员'}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#22c55e' }} />
              <span className="text-xs" style={{ color: '#71717a' }}>在线</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
