/**
 * 右侧画布面板 - Manus 风格大对话框
 */

import { useState, useCallback } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useStore } from '../../store/useStore';
import { SessionStatus } from '../../types';
import { AdminCanvas } from '../AdminCanvas';
import { UserCanvas } from '../UserCanvas';

export function Canvas() {
  const { role } = useAppStore();
  const { sessions, activeSessionId, artifacts, activeArtifactId, addSession, setActiveSession } = useStore();
  const [isDragging, setIsDragging] = useState(false);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const activeArtifact = artifacts.find((a) => a.id === activeArtifactId);

  // 如果有激活的 artifact，显示 AdminCanvas
  if (activeArtifact && activeSession) {
    return (
      <div className="h-full flex flex-col" style={{ background: '#fafafa' }}>
        <AdminCanvas
          artifact={activeArtifact}
          onExecute={() => {
            console.log('执行调度', activeArtifact.id);
          }}
          onClose={() => {
            useStore.getState().setActiveArtifact(null);
          }}
        />
      </div>
    );
  }

  // 如果会话状态为 WAITING_USER_ACTION，显示 UserCanvas
  if (activeSession?.status === SessionStatus.WAITING_USER_ACTION) {
    return (
      <div className="h-full flex flex-col" style={{ background: '#fafafa' }}>
        <UserCanvas
          releaseItems={[
            { hostIp: '11.87.16.194', appName: '推荐模型服务', containerId: 'cnt-001' },
            { hostIp: '11.87.16.195', appName: '特征工程服务', containerId: 'cnt-002' },
          ]}
          onConfirm={async () => {
            await new Promise((r) => setTimeout(r, 1500));
            useStore.getState().updateSession(activeSession.id, {
              status: SessionStatus.READY_FOR_EXECUTION,
            });
          }}
        />
      </div>
    );
  }

  // 未发起对话时显示大对话框 (Manus 风格)
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.name.endsWith('.csv') || file.type === 'text/csv')) {
      const newSession = {
        id: `session-${Date.now()}`,
        title: file.name.slice(0, 20) + (file.name.length > 20 ? '...' : ''),
        role: role,
        status: SessionStatus.EVALUATING,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      useStore.getState().addSession(newSession);
      setActiveSession(newSession.id);
    }
  }, [role, setActiveSession]);

  const handleClick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        const newSession = {
          id: `session-${Date.now()}`,
          title: file.name.slice(0, 20) + (file.name.length > 20 ? '...' : ''),
          role: role,
          status: SessionStatus.EVALUATING,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        useStore.getState().addSession(newSession);
        setActiveSession(newSession.id);
      }
    };
    input.click();
  };

  return (
    <div
      className="h-full flex items-center justify-center p-8"
      style={{ background: '#fafafa' }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* 大对话框 */}
      <div
        className="w-full max-w-md rounded-2xl border-2 border-dashed transition-all cursor-pointer flex flex-col items-center justify-center py-16"
        style={{
          borderColor: isDragging ? '#2563eb' : '#e4e4e7',
          background: isDragging ? '#eff6ff' : '#ffffff',
        }}
        onClick={handleClick}
      >
        <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-6" style={{ background: '#f4f4f5' }}>
          <span className="text-3xl">📁</span>
        </div>
        <h3 className="text-base font-semibold mb-2" style={{ color: '#18181b' }}>
          {role === 'admin' ? 'Computer 资源评估' : '上传您的需求'}
        </h3>
        <p className="text-sm mb-4" style={{ color: '#71717a' }}>
          拖拽文件到此处或点击上传
        </p>
        <div className="flex items-center gap-2">
          <span className="text-xs px-2 py-1 rounded" style={{ background: '#f4f4f5', color: '#71717a' }}>CSV</span>
          <span className="text-xs px-2 py-1 rounded" style={{ background: '#f4f4f5', color: '#71717a' }}>截图</span>
          <span className="text-xs px-2 py-1 rounded" style={{ background: '#f4f4f5', color: '#71717a' }}>截图</span>
        </div>
      </div>
    </div>
  );
}
