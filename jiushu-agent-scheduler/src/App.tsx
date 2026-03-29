/**
 * Manus 风格 - 纯对话界面
 */

import { useState, useRef, useEffect } from 'react';
import { Send, Plus, Settings, MessageCircle, ChevronLeft } from 'lucide-react';
import { useAppStore } from './store/useAppStore';
import type { ParsedIntent } from './types';

const QUICK_ACTIONS = [
  { icon: '✨', text: '申请 4 台 H800' },
  { icon: '🚀', text: '紧急扩容' },
  { icon: '📊', text: '查看配额' },
  { icon: '🔄', text: '离线转在线' },
];

interface Message {
  id: string;
  role: 'user' | 'agent';
  content: string;
}

export default function App() {
  const [inputValue, setInputValue] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMessages([
      {
        id: 'welcome',
        role: 'agent',
        content: '您好！我是算力调度助手。\n\n描述您的需求，我来帮您调度。',
      },
    ]);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = () => {
    if (!inputValue.trim() || isLoading) return;

    const userMsg: Message = { id: `msg-${Date.now()}`, role: 'user', content: inputValue.trim() };
    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    setIsLoading(true);

    setTimeout(() => {
      const agentMsg: Message = {
        id: `msg-${Date.now() + 1}`,
        role: 'agent',
        content: '收到需求，正在分析集群状态...\n\n已为您推荐 3 台靶机：\n\n1. 11.87.16.194 - 得分 92\n2. 11.87.16.195 - 得分 78\n3. 11.87.16.198 - 得分 65',
      };
      setMessages((prev) => [...prev, agentMsg]);
      setIsLoading(false);
    }, 800);
  };

  return (
    <div className="h-screen w-screen flex overflow-hidden" style={{ background: '#0a0a0a' }}>
      {/* 左侧边栏 */}
      <div
        className="h-full flex flex-col items-center py-4 border-r transition-all duration-200"
        style={{
          width: sidebarOpen ? '200px' : '56px',
          background: '#141414',
          borderColor: '#262626',
        }}
      >
        {/* Logo */}
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="w-10 h-10 rounded-xl flex items-center justify-center mb-4"
          style={{ background: '#1a1a1a' }}
        >
          <span className="text-lg">⚡</span>
        </button>

        {/* 新建对话 */}
        <button
          className="w-10 h-10 rounded-xl flex items-center justify-center mb-4"
          style={{ background: '#2563eb' }}
        >
          <Plus className="w-4 h-4 text-white" />
        </button>

        {/* 对话列表 */}
        <div className="flex-1 space-y-2 overflow-y-auto">
          {[1, 2, 3].map((i) => (
            <button
              key={i}
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: '#1a1a1a' }}
            >
              <MessageCircle className="w-4 h-4" style={{ color: '#71717a' }} />
            </button>
          ))}
        </div>

        {/* 设置 */}
        <button
          className="w-10 h-10 rounded-xl flex items-center justify-center"
          style={{ background: '#1a1a1a' }}
        >
          <Settings className="w-4 h-4" style={{ color: '#71717a' }} />
        </button>
      </div>

      {/* 右侧主区域 */}
      <div className="flex-1 flex flex-col h-full">
        {/* 顶部栏 */}
        <header
          className="h-14 flex items-center justify-between px-6 border-b"
          style={{ background: '#0a0a0a', borderColor: '#1a1a1a' }}
        >
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium" style={{ color: '#ffffff' }}>九数算力</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-xs" style={{ color: '#525252' }}>2026年3月27日</span>
            <button
              onClick={() => useAppStore.getState().toggleRole()}
              className="px-3 py-1.5 rounded-full text-xs"
              style={{ background: '#1a1a1a', color: '#71717a' }}
            >
              {useAppStore.getState().role === 'user' ? '👤 业务' : '🔧 管理'}
            </button>
          </div>
        </header>

        {/* 对话区域 */}
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-6 py-6">
            {/* 快捷指令 */}
            <div className="flex gap-2 mb-6 flex-wrap">
              {QUICK_ACTIONS.map((action) => (
                <button
                  key={action.text}
                  onClick={() => setInputValue(action.text)}
                  className="px-3 py-1.5 text-xs rounded-full border"
                  style={{
                    background: 'transparent',
                    borderColor: '#262626',
                    color: '#a1a1aa',
                  }}
                >
                  {action.icon} {action.text}
                </button>
              ))}
            </div>

            {/* 消息列表 */}
            <div className="space-y-6">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className="flex gap-3"
                  style={{ flexDirection: msg.role === 'user' ? 'row-reverse' : 'row' }}
                >
                  <div
                    className="w-8 h-8 rounded-lg flex-shrink-0 flex items-center justify-center text-sm"
                    style={{ background: msg.role === 'agent' ? '#1a1a1a' : '#2563eb' }}
                  >
                    {msg.role === 'agent' ? '🤖' : '👤'}
                  </div>
                  <div
                    className="px-4 py-3 rounded-2xl text-sm leading-relaxed max-w-[70%]"
                    style={{
                      background: msg.role === 'agent' ? '#1a1a1a' : '#2563eb',
                      color: '#ffffff',
                      borderRadius: msg.role === 'agent' ? '4px 16px 16px 16px' : '16px 4px 16px 16px',
                    }}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}

              {isLoading && (
                <div className="flex gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#1a1a1a] flex items-center justify-center text-sm">🤖</div>
                  <div
                    className="px-4 py-3 rounded-2xl"
                    style={{ background: '#1a1a1a', borderRadius: '4px 16px 16px 16px' }}
                  >
                    <div className="flex gap-1">
                      <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ background: '#525252', animationDelay: '0ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ background: '#525252', animationDelay: '150ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ background: '#525252', animationDelay: '300ms' }} />
                    </div>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </div>
        </div>

        {/* 输入框 */}
        <div className="border-t px-6 py-4" style={{ background: '#0a0a0a', borderColor: '#1a1a1a' }}>
          <div className="max-w-3xl mx-auto">
            <div
              className="flex items-center gap-3 px-4 py-3 rounded-2xl border"
              style={{ background: '#141414', borderColor: '#262626' }}
            >
              <button className="flex-shrink-0">
                <svg className="w-5 h-5" fill="none" stroke="#525252" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                </svg>
              </button>
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                placeholder="描述您的算力需求..."
                className="flex-1 bg-transparent text-sm outline-none"
                style={{ color: '#ffffff' }}
              />
              <button
                onClick={handleSend}
                disabled={!inputValue.trim() || isLoading}
                className="flex-shrink-0 p-2 rounded-xl"
                style={{ background: inputValue.trim() ? '#2563eb' : '#1a1a1a' }}
              >
                <svg className="w-4 h-4" fill="none" stroke={inputValue.trim() ? '#ffffff' : '#525252'} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
