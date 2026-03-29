/**
 * 聊天区域 — Manus 风格对话界面
 * 支持真实后端 API 与 Mock 模式切换
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import { useStore } from '../../store/useStore';
import { useAppStore } from '../../store/useAppStore';
import { SessionStatus, Session, Artifact } from '../../types';
import { LiveTimeline } from '../LiveTimeline';
import { ImageUploader } from '../ImageUploader';
import { ThinkingIndicator } from '../ThinkingIndicator';
import { chat, chatV2, parseIntent } from '../../services/apiService';
import { USE_MOCK, mockChat } from '../../services/mockService';

interface Props {
  onFirstMessageSent?: () => void;
}

/** 根据用户消息分类会话类型 */
function classifyIntent(text: string): { type: import('../../types').SessionType; title: string } {
  const lower = text.toLowerCase();

  if (lower.includes('配额') || lower.includes('quota') || lower.includes('额度')) {
    return { type: 'quota', title: '配额查询' };
  }
  if (lower.includes('紧急') || lower.includes('应急') || lower.includes('加急')) {
    return { type: 'emergency', title: '紧急扩容' };
  }
  if (lower.includes('离线') && lower.includes('在线')) {
    if (lower.includes('离线转在线') || lower.includes('离线->在线')) {
      return { type: 'offline_to_online', title: '离线转在线' };
    }
    if (lower.includes('在线转离线') || lower.includes('在线->离线')) {
      return { type: 'online_to_offline', title: '在线转离线' };
    }
    return { type: 'offline_to_online', title: '离转在线' };
  }
  if (lower.includes('申请') && (lower.includes('机器') || lower.includes('gpu') || lower.includes('h800') || lower.includes('a100'))) {
    return { type: 'machine_apply', title: '机器申请' };
  }
  if (lower.includes('靶机') || lower.includes('选机') || lower.includes('协调')) {
    return { type: 'machine_coord', title: '机器协调' };
  }
  if (lower.includes('集群') || lower.includes('csv') || lower.includes('节点')) {
    return { type: 'cluster_analysis', title: '集群分析' };
  }

  return { type: 'general', title: text.slice(0, 15) + (text.length > 15 ? '...' : '') };
}

const QUICK_ACTIONS = [
  { icon: '✨', text: '申请离转在线', sub: '申请 4 台 H800 离线转在线', type: 'offline_to_online' as const },
  { icon: '📊', text: '查看配额', sub: '查看我的配额', type: 'quota' as const },
  { icon: '🚀', text: '紧急扩容', sub: '紧急扩容 8 台 H800', type: 'emergency' as const },
  { icon: '🔄', text: '离线转在线', sub: '申请离线转在线', type: 'offline_to_online' as const },
];

interface LiveStep {
  id: string;
  text: string;
  status: 'pending' | 'running' | 'done' | 'error';
}

interface LocalMessage {
  id: string;
  role: 'user' | 'agent';
  content: string;
  images?: { url: string; name: string }[];
  liveSteps?: LiveStep[];
  thinkingChain?: string[];
  hasArtifact?: boolean;
  artifactId?: string;
  intentParsed?: boolean;
  /** 多 Agent 结果 */
  agentResults?: Array<{
    agentKey: string;
    agentName: string;
    status: 'pending' | 'running' | 'done' | 'error';
    output: string;
  }>;
}

const WELCOME_MESSAGE: LocalMessage = {
  id: 'welcome',
  role: 'agent',
  content: '您好！我是九数算力调度助手 ⚡\n\n我可以帮您：\n• 申请机器在离线流转\n• 查询配额使用情况\n• 紧急扩容需求\n• 上传截图分析集群状态\n\n请描述您的需求，或选择下方快捷指令。',
};

export function ChatArea({ onFirstMessageSent }: Props) {
  const { role } = useAppStore();
  const {
    sessions, activeSessionId, addSession, setActiveSession,
    addMessage, addArtifact, setActiveArtifact, updateSession,
  } = useStore();

  const [messages, setMessages] = useState<LocalMessage[]>([WELCOME_MESSAGE]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [hasSentFirst, setHasSentFirst] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [attachedImages, setAttachedImages] = useState<{ url: string; name: string }[]>([]);
  const [hostsCsv, setHostsCsv] = useState<string>('');
  const [podsCsv, setPodsCsv] = useState<string>('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleDragOver = useCallback((e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); }, []);
  const handleDragLeave = useCallback((e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); }, []);
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.name.endsWith('.csv') || file.type === 'text/csv')) {
      setAttachedFile(file);
      if (!hasSentFirst) handleSendWithFile(file.name);
    }
  }, [hasSentFirst]);

  /** 构建发给后端的消息历史 */
  const buildApiMessages = (extraUserContent: string) => {
    const history = messages
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({ role: m.role === 'agent' ? 'assistant' as const : 'user' as const, content: m.content }));
    history.push({ role: 'user', content: extraUserContent });
    return history;
  };

  /** 调用后端或 Mock，使用多 Agent 协作接口 */
  const callChat = async (userContent: string) => {
    const apiMessages = buildApiMessages(userContent);

    if (USE_MOCK) {
      return mockChat({ persona: role === 'admin' ? 'admin' : 'requester', messages: apiMessages });
    }

    const persona = role === 'admin' ? 'admin' as const : 'requester' as const;

    // 使用 chatV2 多 Agent 协作接口，传入 CSV 数据（仅 admin 模式）
    const result = await chatV2({
      persona,
      messages: apiMessages,
      hosts_csv: role === 'admin' ? hostsCsv || undefined : undefined,
      pods_csv: role === 'admin' ? podsCsv || undefined : undefined,
    });

    return {
      reply: result.final_reply,
      hasArtifact: result.has_artifact,
      artifactData: result.artifact_data,
      artifactType: result.artifact_type,
      agentResults: result.agents.map(a => ({
        agentKey: a.agent_key,
        agentName: a.agent_name,
        status: a.status as 'pending' | 'running' | 'done' | 'error',
        output: a.output,
      })),
    };
  };

  const handleSend = async () => {
    if ((!inputValue.trim() && attachedImages.length === 0 && !attachedFile) || isLoading) return;

    const userContent = inputValue.trim();
    const fileName = attachedFile?.name;

    // 每次发消息都创建新会话（新任务）
    const intentInfo = classifyIntent(userContent);
    const currentSessionType = intentInfo.type;

    const newSession: Session = {
      id: `session-${Date.now()}`,
      title: intentInfo.title,
      type: currentSessionType,
      role: role,
      status: SessionStatus.EVALUATING,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    addSession(newSession);
    setActiveSession(newSession.id);
    setHasSentFirst(true);
    onFirstMessageSent?.();

    // 构建单条消息的对话
    const userMsg: LocalMessage = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: userContent || `上传了 ${attachedImages.length} 张图片${fileName ? ` 和文件 ${fileName}` : ''}`,
      images: attachedImages.length > 0 ? attachedImages : undefined,
    };
    setMessages([userMsg]);  // 重置消息，只保留当前用户消息
    setInputValue('');
    setAttachedFile(null);
    setAttachedImages([]);
    setIsLoading(true);

    if (attachedImages.length > 0) {
      handleImageAnalysis(userMsg.id);
      return;
    }

    try {
      const response = await callChat(userContent);

      let artifactId: string | undefined;
      if (response.hasArtifact && response.artifactData) {
        artifactId = `artifact-${Date.now()}`;
        const artifact: Artifact = {
          id: artifactId,
          sessionId: newSession.id,
          type: (response.artifactType as any) || 'cost_model_table',
          data: response.artifactData,
          createdAt: Date.now(),
        };
        addArtifact(artifact);
      }

      const agentMsg: LocalMessage = {
        id: `msg-${Date.now() + 1}`,
        role: 'agent',
        content: response.reply + (response.hasArtifact ? '\n\n📊 点击右侧「查看详情」查看详细分析。' : ''),
        hasArtifact: !!artifactId,
        artifactId,
        agentResults: response.agentResults,
      };
      setMessages((prev) => [...prev, agentMsg]);
    } catch (error: any) {
      const errorMsg: LocalMessage = {
        id: `msg-${Date.now() + 1}`,
        role: 'agent',
        content: `抱歉，调用大模型时出错：${error.message}\n\n请检查后端服务是否运行（端口 8789）。`,
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleImageAnalysis = (userMsgId: string) => {
    const thinkingMsgId = `thinking-${Date.now()}`;
    setMessages((prev) => [...prev, { id: thinkingMsgId, role: 'agent' as const, content: '', thinkingChain: [] }]);

    const thoughts = [
      '观察到用户上传了截图，需要分析图片内容',
      '正在识别截图中的集群状态信息...',
      '识别到多个节点的运行状态和负载情况',
      '综合分析后，准备给出建议',
    ];

    let thoughtIndex = 0;
    const thoughtInterval = setInterval(() => {
      if (thoughtIndex < thoughts.length) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkingMsgId
              ? { ...m, thinkingChain: [...(m.thinkingChain || []), thoughts[thoughtIndex]] }
              : m,
          ),
        );
        thoughtIndex++;
      } else {
        clearInterval(thoughtInterval);
      }
    }, 1000);

    setTimeout(() => {
      clearInterval(thoughtInterval);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === thinkingMsgId
            ? {
                ...m,
                content: `已分析您上传的 ${attachedImages.length} 张截图。\n\n📊 分析结果：\n• 截图包含集群状态监控信息\n• 识别到约 8 个节点的运行状态\n• 发现 2 个节点处于高负载（CPU > 80%）\n• 建议优先对高负载节点进行扩容或迁移\n\n是否需要我进一步分析具体选机建议？`,
                thinkingChain: undefined,
              }
            : m,
        ),
      );
      setIsLoading(false);
    }, 5000);
  };

  const handleSendWithFile = async (fileName: string) => {
    const intentInfo = classifyIntent(fileName);
    const newSession: Session = {
      id: `session-${Date.now()}`,
      title: intentInfo.title,
      type: fileName.toLowerCase().includes('csv') ? 'cluster_analysis' : intentInfo.type,
      role: role,
      status: SessionStatus.EVALUATING,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    addSession(newSession);
    setActiveSession(newSession.id);

    addMessage({
      id: `msg-${Date.now()}`,
      sessionId: newSession.id,
      role: 'user',
      type: 'text',
      content: fileName,
      createdAt: Date.now(),
    });

    setHasSentFirst(true);
    onFirstMessageSent?.();

    const userMsg: LocalMessage = { id: `msg-${Date.now()}`, role: 'user', content: fileName };
    setMessages([userMsg]);
    setInputValue('');
    setAttachedFile(null);
    setIsLoading(true);

    try {
      const response = await callChat(fileName);

      let artifactId: string | undefined;
      if (response.hasArtifact && response.artifactData) {
        artifactId = `artifact-${Date.now()}`;
        const artifact: Artifact = {
          id: artifactId,
          sessionId: newSession.id,
          type: (response.artifactType as any) || 'cost_model_table',
          data: response.artifactData,
          createdAt: Date.now(),
        };
        addArtifact(artifact);
      }

      const agentMsg: LocalMessage = {
        id: `msg-${Date.now() + 1}`,
        role: 'agent',
        content: response.reply + (response.hasArtifact ? '\n\n📊 已生成分析，点击右侧「查看详情」查看。' : ''),
        hasArtifact: !!artifactId,
        artifactId,
        agentResults: response.agentResults,
      };
      setMessages((prev) => [...prev, agentMsg]);
    } catch (error: any) {
      const errorMsg: LocalMessage = {
        id: `msg-${Date.now() + 1}`,
        role: 'agent',
        content: `抱歉，调用大模型时出错：${error.message}\n\n请检查后端服务是否运行。`,
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickAction = (action: (typeof QUICK_ACTIONS)[0]) => {
    setInputValue(action.sub);
    document.querySelector<HTMLInputElement>('.input')?.focus();
  };

  const handleViewArtifact = (artifactId: string) => {
    setActiveArtifact(artifactId);
  };

  const handleExecuteSchedule = () => {
    const msgId = `msg-${Date.now()}`;
    const steps: LiveStep[] = [
      { id: '1', text: '正在聚合最新宿主机与容器快照...', status: 'pending' },
      { id: '2', text: '锁定目标靶机 11.87.16.194', status: 'pending' },
      { id: '3', text: '正在执行 Double-Commit 数据校验 (防超卖)...', status: 'pending' },
      { id: '4', text: '校验通过，下发 K8s Cordon 封锁指令...', status: 'pending' },
    ];

    const execMsg: LocalMessage = { id: msgId, role: 'user', content: '🚀 确认执行调度', liveSteps: steps };
    setMessages((prev) => [...prev, execMsg]);

    const stepStatuses: Array<'done' | 'done' | 'running' | 'pending'> = ['done', 'done', 'running', 'pending'];
    const delays = [1500, 1000, 2500, 1500];

    let accumulatedDelay = 0;
    stepStatuses.forEach((status, index) => {
      accumulatedDelay += delays[index];
      setTimeout(() => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? { ...m, liveSteps: m.liveSteps?.map((s, i) => (i <= index ? { ...s, status: stepStatuses[i] } : s)) }
              : m,
          ),
        );
      }, accumulatedDelay);
    });

    if (activeSession) {
      updateSession(activeSession.id, { status: SessionStatus.WAITING_USER_ACTION });
    }
  };

  const handleRemoveFile = () => { setAttachedFile(null); };

  return (
    <div className="h-full flex flex-col" style={{ background: '#ffffff' }}>
      {/* Header */}
      <div className="px-6 py-4 border-b" style={{ borderColor: '#e4e4e7', background: '#ffffff' }}>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-semibold" style={{ color: '#18181b' }}>
              {activeSession ? activeSession.title : '新对话'}
            </h1>
            <p className="text-xs mt-0.5" style={{ color: '#71717a' }}>
              {activeSession ? (
                <span
                  className="status-badge"
                  style={{
                    background: `${STATUS_COLORS[activeSession.status]}15`,
                    color: STATUS_COLORS[activeSession.status],
                  }}
                >
                  {STATUS_LABELS[activeSession.status]}
                </span>
              ) : (
                '九数算力调度助手'
              )}
            </p>
          </div>
          {activeSession && (
            <div className="text-xs px-2 py-1 rounded-lg" style={{ background: '#f4f4f5', color: '#71717a' }}>
              {role === 'user' ? '👤 业务方' : '🔧 管理员'}
            </div>
          )}
        </div>
      </div>

      {/* 消息列表 */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        <div className="max-w-2xl mx-auto space-y-4">
          {/* Admin 模式 CSV 上传 */}
          {role === 'admin' && !hostsCsv && !podsCsv && (
            <div
              className="border-2 border-dashed rounded-xl p-6 text-center cursor-pointer hover:border-blue-400 transition-colors mb-4"
              style={{ borderColor: '#d1d5db' }}
              onClick={() => {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = '.csv';
                input.multiple = true;
                input.onchange = async (e) => {
                  const files = (e.target as HTMLInputElement).files;
                  if (!files) return;
                  for (const file of Array.from(files)) {
                    const text = await file.text();
                    const lowerName = file.name.toLowerCase();
                    if (lowerName.includes('host') || lowerName.includes('节点') || lowerName.includes('node')) {
                      setHostsCsv(text);
                    } else if (lowerName.includes('pod') || lowerName.includes('容器')) {
                      setPodsCsv(text);
                    } else {
                      // 默认第一个为 hosts，第二个为 pods
                      if (!hostsCsv) setHostsCsv(text);
                      else if (!podsCsv) setPodsCsv(text);
                    }
                  }
                };
                input.click();
              }}
            >
              <div className="text-3xl mb-2">📊</div>
              <div className="text-sm font-medium" style={{ color: '#374151' }}>
                上传集群数据（CSV）
              </div>
              <div className="text-xs mt-1" style={{ color: '#6b7280' }}>
                拖拽或点击上传 宿主机节点表 + Pod 容器分布表
              </div>
              <div className="text-xs mt-2 px-3 py-1 rounded-full inline-block" style={{ background: '#fef3c7', color: '#92400e' }}>
                上传后自动分析靶机
              </div>
            </div>
          )}

          {/* 已上传 CSV 提示 */}
          {(hostsCsv || podsCsv) && (
            <div className="flex gap-2 mb-4 flex-wrap">
              {hostsCsv && (
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs" style={{ background: '#dcfce7', color: '#166534' }}>
                  <span>📊</span>
                  <span>宿主机节点表已上传</span>
                  <button
                    onClick={() => setHostsCsv('')}
                    className="ml-1 hover:opacity-70"
                  >✕</button>
                </div>
              )}
              {podsCsv && (
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs" style={{ background: '#dbeafe', color: '#1e40af' }}>
                  <span>📦</span>
                  <span>Pod容器分布表已上传</span>
                  <button
                    onClick={() => setPodsCsv('')}
                    className="ml-1 hover:opacity-70"
                  >✕</button>
                </div>
              )}
              <div className="text-xs px-3 py-1.5 rounded-full" style={{ background: '#f3f4f6', color: '#6b7280' }}>
                输入分析指令触发集群分析
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className="flex gap-3 animate-fade-in"
              style={{ flexDirection: msg.role === 'user' ? 'row-reverse' : 'row' }}
            >
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center text-sm flex-shrink-0"
                style={{ background: msg.role === 'agent' ? '#f4f4f5' : '#2563eb' }}
              >
                {msg.role === 'agent' ? '🤖' : '👤'}
              </div>
              <div className="flex flex-col gap-2 max-w-[75%]">
                {msg.images && msg.images.length > 0 && (
                  <div className="flex flex-wrap gap-2" style={{ maxWidth: 300 }}>
                    {msg.images.map((img, idx) => (
                      <img
                        key={idx}
                        src={img.url}
                        alt={img.name}
                        className="rounded-lg object-cover cursor-pointer hover:opacity-90 transition-opacity"
                        style={{ width: 80, height: 80, border: '2px solid #e4e4e7' }}
                        onClick={() => window.open(img.url, '_blank')}
                      />
                    ))}
                  </div>
                )}
                <div
                  className="px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap"
                  style={{
                    background: msg.role === 'agent' ? '#f4f4f5' : '#2563eb',
                    color: msg.role === 'agent' ? '#18181b' : '#ffffff',
                    borderRadius: msg.role === 'agent' ? '4px 16px 16px 16px' : '16px 4px 16px 16px',
                  }}
                >
                  {msg.content}
                  {msg.hasArtifact && msg.artifactId && (
                    <button
                      onClick={() => handleViewArtifact(msg.artifactId!)}
                      className="mt-2 text-xs px-3 py-1 rounded-lg transition-colors block"
                      style={{ background: 'rgba(0,0,0,0.1)', color: msg.role === 'agent' ? '#2563eb' : '#93c5fd' }}
                    >
                      查看详情 →
                    </button>
                  )}
                </div>
                {msg.role === 'agent' && msg.thinkingChain && msg.thinkingChain.length > 0 && (
                  <div className="ml-2">
                    <ThinkingIndicator thoughts={msg.thinkingChain} />
                  </div>
                )}
                {/* 多 Agent 处理结果展示 */}
                {msg.role === 'agent' && msg.agentResults && msg.agentResults.length > 0 && (
                  <div className="mt-3 space-y-3">
                    {msg.agentResults.map((agent, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border p-4 transition-all"
                        style={{
                          background: agent.status === 'running' ? '#fefce8' : agent.status === 'done' ? '#f0fdf4' : '#fef2f2',
                          borderColor: agent.status === 'running' ? '#fde047' : agent.status === 'done' ? '#bbf7d0' : '#fecaca',
                        }}
                      >
                        <div className="flex items-center gap-2 mb-2">
                          <span className={`text-sm font-medium ${
                            agent.status === 'running' ? 'text-amber-600' :
                            agent.status === 'done' ? 'text-green-600' : 'text-red-600'
                          }`}>
                            {agent.status === 'running' && '⚙️'}
                            {agent.status === 'done' && '✅'}
                            {agent.status === 'error' && '❌'}
                            {agent.status === 'pending' && '⏳'}
                          </span>
                          <span className="text-sm font-medium" style={{ color: '#18181b' }}>
                            {agent.agentName}
                          </span>
                          {agent.status === 'running' && (
                            <span className="text-xs animate-pulse" style={{ color: '#71717a' }}>
                              处理中...
                            </span>
                          )}
                        </div>
                        {agent.output && (
                          <div
                            className="text-sm whitespace-pre-wrap"
                            style={{ color: '#374151' }}
                          >
                            {agent.output}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {messages.map((msg) => {
            if (!msg.liveSteps || msg.liveSteps.length === 0) return null;
            return (
              <div key={`timeline-${msg.id}`} className="animate-fade-in" style={{ marginTop: '8px' }}>
                <LiveTimeline steps={msg.liveSteps} />
                {msg.liveSteps.every((s) => s.status === 'done') && (
                  <button
                    onClick={handleExecuteSchedule}
                    className="mt-2 w-full py-2 rounded-lg text-sm font-medium text-white bg-green-600 hover:bg-green-500 transition-colors"
                  >
                    ✓ 确认执行调度
                  </button>
                )}
              </div>
            );
          })}

          {isLoading && (
            <div className="flex gap-3 animate-fade-in">
              <div className="w-8 h-8 rounded-xl flex items-center justify-center text-sm" style={{ background: '#f4f4f5' }}>🤖</div>
              <div className="px-4 py-3 rounded-2xl" style={{ background: '#f4f4f5', borderRadius: '4px 16px 16px 16px' }}>
                <div className="flex items-center gap-1">
                  <div className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ background: '#71717a', animationDelay: '0ms' }} />
                  <div className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ background: '#71717a', animationDelay: '150ms' }} />
                  <div className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ background: '#71717a', animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* 快捷指令 */}
      <div className="px-6 py-3 border-t" style={{ borderColor: '#e4e4e7', background: '#fafafa' }}>
        <div className="flex gap-2 overflow-x-auto pb-1 max-w-2xl mx-auto">
          {QUICK_ACTIONS.map((action) => (
            <button
              key={action.text}
              onClick={() => handleQuickAction(action)}
              className="chip-btn whitespace-nowrap flex-shrink-0 flex items-center gap-1.5"
            >
              <span>{action.icon}</span>
              <span>{action.text}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 输入框 */}
      <div
        className="px-6 py-4 border-t transition-colors"
        style={{ borderColor: '#e4e4e7', background: '#ffffff' }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {isDragging && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-lg mb-4" style={{ background: 'rgba(37, 99, 235, 0.1)' }}>
            <div className="text-center">
              <span className="text-3xl">📁</span>
              <p className="text-sm text-blue-600 mt-1">松开以上传文件</p>
            </div>
          </div>
        )}

        <div className="max-w-2xl mx-auto space-y-3">
          {attachedImages.length > 0 && (
            <ImageUploader images={attachedImages} onImagesChange={setAttachedImages} maxImages={5} />
          )}

          {attachedFile && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg" style={{ background: '#f4f4f5' }}>
              <span className="text-sm">📄</span>
              <span className="flex-1 text-sm truncate" style={{ color: '#71717a' }}>{attachedFile.name}</span>
              <span className="text-xs" style={{ color: '#a1a1aa' }}>{(attachedFile.size / 1024).toFixed(1)} KB</span>
              <button onClick={handleRemoveFile} style={{ color: '#71717a' }}>✕</button>
            </div>
          )}

          <div className="flex gap-3">
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder="描述您的算力需求，支持上传截图分析..."
              className="input flex-1"
            />
            <button
              onClick={() => {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = 'image/*';
                input.multiple = true;
                input.onchange = (e) => {
                  const files = (e.target as HTMLInputElement).files;
                  if (files) {
                    Array.from(files).forEach((file) => {
                      const reader = new FileReader();
                      reader.onload = (event) => {
                        const url = event.target?.result as string;
                        setAttachedImages((prev) => [...prev, { url, name: file.name }]);
                      };
                      reader.readAsDataURL(file);
                    });
                  }
                };
                input.click();
              }}
              disabled={isLoading}
              className="px-3 py-2 rounded-lg border transition-colors"
              style={{ borderColor: '#e4e4e7', color: '#71717a' }}
              title="上传图片"
            >
              📷
            </button>
            <button
              onClick={handleSend}
              disabled={(!inputValue.trim() && attachedImages.length === 0 && !attachedFile) || isLoading}
              className="btn-primary px-6"
            >
              发送
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const STATUS_LABELS: Record<SessionStatus, string> = {
  [SessionStatus.PENDING_REVIEW]: '待审核',
  [SessionStatus.EVALUATING]: '分析中',
  [SessionStatus.WAITING_USER_ACTION]: '等待确认',
  [SessionStatus.READY_FOR_EXECUTION]: '待执行',
  [SessionStatus.COMPLETED]: '已完成',
};

const STATUS_COLORS: Record<SessionStatus, string> = {
  [SessionStatus.PENDING_REVIEW]: '#eab308',
  [SessionStatus.EVALUATING]: '#3b82f6',
  [SessionStatus.WAITING_USER_ACTION]: '#f97316',
  [SessionStatus.READY_FOR_EXECUTION]: '#22c55e',
  [SessionStatus.COMPLETED]: '#71717a',
};
