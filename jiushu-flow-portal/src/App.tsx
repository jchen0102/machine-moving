/**
 * 九数算力调度 · Manus 风格界面
 * 支持冷启动居中布局和工作台分栏布局的无缝切换
 */

import { useState, useCallback, useEffect } from 'react';
import { Panel, Group, Separator } from 'react-resizable-panels';
import { Sidebar } from './components/layout/Sidebar';
import { ChatArea } from './components/layout/ChatArea';
import { Canvas } from './components/layout/Canvas';
import { useStore } from './store/useStore';
import { useAppStore } from './store/useAppStore';
import { SessionStatus, Session } from './types';

export default function App() {
  const { sessions, activeSessionId, addSession, setActiveSession, addMessage } = useStore();
  const { role } = useAppStore();
  const [inputValue, setInputValue] = useState('');
  const [hasSentFirst, setHasSentFirst] = useState(false);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const isColdStart = !activeSessionId || (sessions.length === 0 && !hasSentFirst);

  // 快捷指令
  const QUICK_ACTIONS = [
    { icon: '✨', text: '申请 4 台 H800', sub: '申请 4 台 H800' },
    { icon: '📊', text: '查询本部门配额', sub: '查询本部门配额' },
    { icon: '🚀', text: '紧急扩容', sub: '紧急扩容' },
    { icon: '🔄', text: '离线转在线', sub: '离线转在线' },
  ];

  const handleSendMessage = useCallback((text: string) => {
    if (!text.trim()) return;

    // 创建新会话
    const newSession: Session = {
      id: `session-${Date.now()}`,
      title: text.slice(0, 20) + (text.length > 20 ? '...' : ''),
      role: role,
      status: SessionStatus.EVALUATING,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    addSession(newSession);
    setActiveSession(newSession.id);

    // 添加消息
    addMessage({
      id: `msg-${Date.now()}`,
      sessionId: newSession.id,
      role: 'user',
      type: 'text',
      content: text,
      createdAt: Date.now(),
    });

    setHasSentFirst(true);
  }, [role, addSession, setActiveSession, addMessage]);

  const handleQuickAction = useCallback((action: typeof QUICK_ACTIONS[0]) => {
    handleSendMessage(action.sub);
  }, [handleSendMessage]);

  // 冷启动状态 - 居中布局
  if (isColdStart) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center" style={{ background: '#fafafa' }}>
        {/* Logo */}
        <div className="flex flex-col items-center gap-3 mb-12">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl font-bold" style={{ background: '#2563eb', color: '#ffffff' }}>
              ⚡
            </div>
            <div>
              <div className="text-2xl font-bold" style={{ color: '#18181b' }}>Flow Agent</div>
              <div className="text-sm" style={{ color: '#71717a' }}>智能调度助手</div>
            </div>
          </div>
          <div className="text-xs mt-2" style={{ color: '#a1a1aa' }}>
            Powered by MiniMax
          </div>
        </div>

        {/* 欢迎语 */}
        <h1 className="text-2xl font-semibold mb-8 text-center" style={{ color: '#18181b' }}>
          我是 Flow Agent，今天需要处理什么任务？
        </h1>

        {/* 输入框 */}
        <div className="w-full max-w-2xl px-4 mb-6">
          <div className="relative">
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && inputValue.trim()) {
                  handleSendMessage(inputValue.trim());
                  setInputValue('');
                }
              }}
              placeholder="描述您的算力需求..."
              className="w-full px-6 py-4 text-base rounded-2xl border transition-all"
              style={{
                background: '#ffffff',
                borderColor: '#e4e4e7',
                boxShadow: '0 4px 24px rgba(0,0,0,0.08)',
              }}
            />
            <button
              onClick={() => {
                if (inputValue.trim()) {
                  handleSendMessage(inputValue.trim());
                  setInputValue('');
                }
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 px-4 py-2 rounded-xl text-sm font-medium text-white transition-all"
              style={{ background: '#2563eb' }}
            >
              发送
            </button>
          </div>
        </div>

        {/* 快捷指令胶囊 */}
        <div className="flex gap-3 flex-wrap justify-center">
          {QUICK_ACTIONS.map((action) => (
            <button
              key={action.text}
              onClick={() => handleQuickAction(action)}
              className="px-4 py-2 rounded-full text-sm font-medium border transition-all"
              style={{
                background: '#ffffff',
                borderColor: '#e4e4e7',
                color: '#71717a',
              }}
            >
              <span className="mr-1.5">{action.icon}</span>
              {action.text}
            </button>
          ))}
        </div>

        {/* 底部提示 */}
        <div className="absolute bottom-8 text-xs" style={{ color: '#a1a1aa' }}>
          支持上传 CSV 文件或截图分析集群状态
        </div>
      </div>
    );
  }

  // 工作台状态 - 左右分栏布局
  return (
    <div className="h-screen w-screen flex overflow-hidden" style={{ background: '#fafafa' }}>
      {/* 左侧边栏 - 固定 280px */}
      <div
        className="h-full flex-shrink-0 border-r"
        style={{ width: 280, borderColor: '#e4e4e7', background: '#ffffff' }}
      >
        <Sidebar />
      </div>

      {/* 右侧主区域 - Split-Pane 4:6 */}
      <div className="flex-1 flex min-w-0">
        <Group orientation="horizontal" defaultLayout={{ chat: 40, canvas: 60 }}>
          <Panel id="chat" minSize={30}>
            <div className="h-full flex min-w-0" style={{ background: '#fafafa' }}>
              <div className="flex-1 min-w-0 border-r" style={{ borderColor: '#e4e4e7' }}>
                <ChatArea />
              </div>
            </div>
          </Panel>

          <Separator
            className="w-1 cursor-col-resize transition-colors"
            style={{ background: '#e4e4e7' }}
          />

          <Panel id="canvas" minSize={30}>
            <div className="h-full flex" style={{ background: '#fafafa' }}>
              <div className="flex-1 flex-shrink-0" style={{ width: 420 }}>
                <Canvas />
              </div>
            </div>
          </Panel>
        </Group>
      </div>
    </div>
  );
}
