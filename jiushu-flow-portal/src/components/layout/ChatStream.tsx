/**
 * 中间对话区 - Chat Stream (MVP 版本)
 * 支持 LLM 对话、CSV 分析、选机报告
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import { useStore } from '../../store/useStore';
import { SessionStatus } from '../../types';
import { llmService, isLLMConfigured, type ChatMessage } from '../../services/llmService';
import {
  parseIntent,
  joinAndAggregate,
  generateSelectionReport,
  type HostRow,
  type ContainerRow,
  type SelectionReport,
  type UserIntent,
} from '../../services/csvAnalyzer';
import { CsvUploader } from '../CsvUploader';
import { LLMSettings } from '../LLMSettings';

// =============================================================================
// 类型扩展
// =============================================================================

type MessageType =
  | 'text'
  | 'user_input'     // 用户输入
  | 'intent_card'    // 意图确认卡片
  | 'report_card'    // 选机报告卡片
  | 'approval_card'  // 审批卡片
  | 'execution_card' // 执行进度卡片
  | 'llm_stream'     // LLM 流式输出
  | 'csv_upload'     // CSV 上传提示
  | 'settings';      // 设置面板

interface ExtendedMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'agent' | 'system';
  type: MessageType;
  content: string;
  report?: SelectionReport;
  intent?: UserIntent;
  createdAt?: number;
}

// =============================================================================
// 快捷指令
// =============================================================================

const QUICK_ACTIONS = [
  { icon: '📤', text: '上传 CSV 并分析', action: 'upload_csv' },
  { icon: '⚡', text: '我要 4 台 H800 在线转离线', action: 'request_online_to_offline' },
  { icon: '🔄', text: '申请 2 台 A100 离线转在线', action: 'request_offline_to_online' },
  { icon: '📊', text: '查看当前集群状态', action: 'check_status' },
];

// =============================================================================
// 主组件
// =============================================================================

interface ChatStreamProps {
  currentRole: 'user' | 'admin';
}

export function ChatStream({ currentRole }: ChatStreamProps) {
  const { activeSessionId, sessions, updateSession } = useStore();
  const [messages, setMessages] = useState<ExtendedMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [hostData, setHostData] = useState<HostRow[] | null>(null);
  const [containerData, setContainerData] = useState<ContainerRow[] | null>(null);
  const [showCsvUpload, setShowCsvUpload] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId);

  // 初始化欢迎消息
  useEffect(() => {
    if (activeSessionId && messages.length === 0) {
      setMessages([
        {
          id: 'welcome',
          sessionId: activeSessionId,
          role: 'agent',
          type: 'text',
          content: `👋 您好！我是九数算力调度助手。

我可以帮您：
• 申请机器在离线流转（在线↔离线）
• 分析集群状态和机器分布
• 推荐最优的候选节点

请上传 CSV 数据文件，或者直接描述您的需求。`,
          createdAt: Date.now(),
        },
      ]);
    }
  }, [activeSessionId]);

  // 自动滚动
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // 发送消息
  const handleSend = useCallback(async () => {
    if (!inputValue.trim() || !activeSessionId || isLoading) return;

    const userMessage: ExtendedMessage = {
      id: `msg-${Date.now()}`,
      sessionId: activeSessionId,
      role: 'user',
      type: 'user_input',
      content: inputValue.trim(),
      createdAt: Date.now(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue('');
    setIsLoading(true);

    try {
      // 检查是否已配置 LLM
      if (!isLLMConfigured()) {
        // 无 LLM，使用规则引擎分析
        const intent = parseIntent(userMessage.content);

        if (!hostData) {
          // 提示上传 CSV
          setMessages((prev) => [
            ...prev,
            {
              id: `msg-${Date.now() + 1}`,
              sessionId: activeSessionId,
              role: 'agent',
              type: 'csv_upload',
              content: '请先上传集群 CSV 数据文件，我才能帮您分析。',
              createdAt: Date.now(),
            },
          ]);
          setIsLoading(false);
          return;
        }

        // 使用规则引擎分析
        const { nodes, driftWarnings } = joinAndAggregate(hostData, containerData || []);
        const report = generateSelectionReport(intent, nodes);

        // 添加意图卡片
        const intentCard: ExtendedMessage = {
          id: `msg-${Date.now() + 1}`,
          sessionId: activeSessionId,
          role: 'agent',
          type: 'intent_card',
          content: `我理解您的需求是：**${intent.direction === 'online_to_offline' ? '在线→离线' : '离线→在线'}**，${intent.gpu_count} 台${intent.gpu_type || ''} GPU${intent.dept ? `，部门：${intent.dept}` : ''}${intent.emergency ? '（紧急）' : ''}`,
          intent,
          createdAt: Date.now(),
        };
        setMessages((prev) => [...prev, intentCard]);

        // 添加选机报告
        if (report.candidates.length > 0) {
          const reportCard: ExtendedMessage = {
            id: `msg-${Date.now() + 2}`,
            sessionId: activeSessionId,
            role: 'agent',
            type: 'report_card',
            content: `根据 Cost Model 分析，我为您推荐以下 ${report.candidates.length} 个候选节点：`,
            report,
            createdAt: Date.now(),
          };
          setMessages((prev) => [...prev, reportCard]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: `msg-${Date.now() + 2}`,
              sessionId: activeSessionId,
              role: 'agent',
              type: 'text',
              content: '抱歉，没有找到符合条件的候选节点。请尝试调整需求（数量、GPU类型、方向等）。',
              createdAt: Date.now(),
            },
          ]);
        }
      } else {
        // 使用 LLM 分析
        const { nodes, driftWarnings } = hostData
          ? joinAndAggregate(hostData, containerData || [])
          : { nodes: [], driftWarnings: [] };

        const intent = parseIntent(userMessage.content);

        // 流式输出 LLM 响应
        const llmMessageId = `msg-${Date.now()}`;
        let llmContent = '';

        setMessages((prev) => [
          ...prev,
          {
            id: llmMessageId,
            sessionId: activeSessionId,
            role: 'agent',
            type: 'llm_stream',
            content: '',
            createdAt: Date.now(),
          },
        ]);

        const chatMessages: ChatMessage[] = [
          {
            id: 'system',
            role: 'system',
            content: `你是九数算力调度助手。当用户描述需求时：
1. 先理解意图（在线↔离线、GPU类型、数量、部门）
2. 如果有数据，分析并给出推荐
3. 如果没有数据，引导用户上传 CSV
4. 用中文回复，保持专业但友好的语气

可用快捷指令：
- "${QUICK_ACTIONS[0].text}" - 上传 CSV 分析
- "${QUICK_ACTIONS[1].text}" - 申请在线转离线
- "${QUICK_ACTIONS[2].text}" - 申请离线转在线`,
          },
          {
            id: 'context',
            role: 'system',
            content: hostData
              ? `当前已加载数据：${hostData.length} 台宿主机，${containerData?.length || 0} 个容器`
              : '尚未加载数据，请引导用户上传 CSV',
          },
          {
            id: 'user',
            role: 'user',
            content: userMessage.content,
          },
        ];

        try {
          for await (const chunk of llmService.chatStream(chatMessages, (c) => {
            llmContent += c;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === llmMessageId ? { ...m, content: llmContent } : m
              )
            );
          })) {
            // 流式处理在上面的回调中完成
          }

          // LLM 回复完成后，尝试提取并显示结构化报告
          const intent = parseIntent(userMessage.content);
          if (hostData && nodes.length > 0) {
            const report = generateSelectionReport(intent, nodes);
            if (report.candidates.length > 0) {
              // 添加意图卡片
              setMessages((prev) => [
                ...prev,
                {
                  id: `msg-${Date.now()}`,
                  sessionId: activeSessionId,
                  role: 'agent',
                  type: 'intent_card',
                  content: `基于您的需求 **${intent.direction === 'online_to_offline' ? '在线→离线' : '离线→在线'}**，${intent.gpu_count} 台${intent.gpu_type || ''} GPU`,
                  intent,
                  createdAt: Date.now(),
                },
              ]);

              // 添加报告卡片
              setMessages((prev) => [
                ...prev,
                {
                  id: `msg-${Date.now() + 1}`,
                  sessionId: activeSessionId,
                  role: 'agent',
                  type: 'report_card',
                  content: `推荐以下候选节点：`,
                  report,
                  createdAt: Date.now(),
                },
              ]);
            }
          }
        } catch (err) {
          // LLM 调用失败
          setMessages((prev) =>
            prev.map((m) =>
              m.id === llmMessageId
                ? { ...m, content: `LLM 调用失败: ${err}` }
                : m
            )
          );
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, [inputValue, activeSessionId, isLoading, hostData, containerData]);

  // 处理快捷指令
  const handleQuickAction = (action: string) => {
    switch (action) {
      case 'upload_csv':
        setShowCsvUpload(true);
        break;
      case 'request_online_to_offline':
        setInputValue('我要 4 台 H800 从在线池移到离线池');
        inputRef.current?.focus();
        break;
      case 'request_offline_to_online':
        setInputValue('申请 2 台 A100 从离线池移到在线池');
        inputRef.current?.focus();
        break;
      case 'check_status':
        setInputValue('查看当前集群状态');
        inputRef.current?.focus();
        break;
    }
  };

  // 处理 CSV 上传完成
  const handleCsvLoaded = (hosts: HostRow[], containers: ContainerRow[]) => {
    setHostData(hosts);
    setContainerData(containers);
    setShowCsvUpload(false);

    const msg: ExtendedMessage = {
      id: `msg-${Date.now()}`,
      sessionId: activeSessionId!,
      role: 'agent',
      type: 'text',
      content: `✅ 数据加载完成！

📊 宿主机：${hosts.length} 台
📦 容器：${containers.length} 个
🏷️ 在线池节点：${hosts.filter((h) => h.label?.toLowerCase().includes('serving')).length} 台
🏷️ 离线池节点：${hosts.filter((h) => h.label?.toLowerCase().includes('train')).length} 台

现在可以告诉我您的需求了，比如：「申请 4 台 H800 从在线转离线」`,
      createdAt: Date.now(),
    };
    setMessages((prev) => [...prev, msg]);
  };

  return (
    <section className="h-full w-full flex flex-col bg-zinc-950">
      {/* 顶部 Header */}
      <header className="px-6 py-4 border-b border-zinc-800 bg-zinc-900/50 backdrop-blur-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-white font-medium text-sm">
              {activeSession?.title || '智能算力调度'}
            </h2>
            <p className="text-zinc-500 text-xs mt-0.5">
              {isLLMConfigured() ? '🤖 LLM 已连接' : '📋 本地规则引擎'}
              {hostData && ' · 数据已加载'}
            </p>
          </div>
          <button
            onClick={() => setShowSettings(!showSettings)}
            className="p-2 text-zinc-400 hover:text-white transition-colors"
          >
            ⚙️
          </button>
        </div>

        {/* 设置面板 */}
        {showSettings && (
          <div className="mt-4">
            <LLMSettings onConfigured={() => setShowSettings(false)} />
          </div>
        )}
      </header>

      {/* CSV 上传区域 */}
      {showCsvUpload && (
        <div className="p-6 border-b border-zinc-800">
          <CsvUploader onDataLoaded={handleCsvLoaded} />
        </div>
      )}

      {/* 消息列表 */}
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} currentRole={currentRole} />
        ))}

        {isLoading && (
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-sm">
              🤖
            </div>
            <div className="flex-1">
              <div className="text-xs text-zinc-500 mb-1">Agent 思考中...</div>
              <div className="flex gap-1">
                <div className="w-2 h-2 bg-zinc-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-2 h-2 bg-zinc-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-2 h-2 bg-zinc-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* 快捷指令 */}
      <div className="px-6 py-2 border-t border-zinc-800/50">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {QUICK_ACTIONS.map((action) => (
            <button
              key={action.action}
              onClick={() => handleQuickAction(action.action)}
              className="chip-btn whitespace-nowrap flex items-center gap-1.5"
            >
              <span>{action.icon}</span>
              <span>{action.text}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 输入框 */}
      <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-900/30">
        <div className="flex gap-3">
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder={hostData ? '描述您的需求...' : '请先上传 CSV 数据文件'}
            disabled={!activeSession}
            className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-4 py-2.5
                       text-sm text-white placeholder-zinc-500
                       focus:outline-none focus:ring-2 focus:ring-zinc-600 focus:border-transparent
                       disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          />
          <button
            onClick={handleSend}
            disabled={!activeSession || !inputValue.trim() || isLoading}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-700 disabled:opacity-50
                       text-white text-sm font-medium rounded-lg transition-colors
                       disabled:cursor-not-allowed"
          >
            {isLoading ? '...' : '发送'}
          </button>
        </div>
      </div>
    </section>
  );
}

// =============================================================================
// 消息气泡组件
// =============================================================================

function MessageBubble({
  message,
  currentRole,
}: {
  message: ExtendedMessage;
  currentRole: 'user' | 'admin';
}) {
  const isAgent = message.role === 'agent';
  const isUser = message.role === 'user';

  // 根据类型渲染不同内容
  if (message.type === 'csv_upload' || message.type === 'settings') {
    return (
      <div className="flex gap-3">
        <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-sm">
          🤖
        </div>
        <div className="flex-1 max-w-[85%]">
          <div className="text-xs text-zinc-500 mb-1.5 px-1">
            Agent
          </div>
          <div className="text-zinc-300 text-sm leading-relaxed">
            {message.content}
          </div>
        </div>
      </div>
    );
  }

  if (message.type === 'intent_card') {
    return <IntentCardBubble message={message} />;
  }

  if (message.type === 'report_card' && message.report) {
    return <ReportCardBubble message={message} />;
  }

  // 默认文本消息
  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div
        className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center text-sm ${
          isAgent ? 'bg-zinc-800' : 'bg-blue-600'
        }`}
      >
        {isAgent ? '🤖' : '👤'}
      </div>
      <div className={`flex-1 max-w-[85%] ${isUser ? 'items-end' : 'items-start'} flex flex-col`}>
        <div className="text-xs text-zinc-500 mb-1.5 px-1">
          {isUser ? '你' : 'Agent'}
        </div>
        <div
          className={`px-4 py-3 rounded-2xl text-sm leading-relaxed ${
            isAgent
              ? 'bg-zinc-800/90 text-zinc-100 rounded-tl-md'
              : 'bg-blue-600 text-white rounded-tr-md'
          }`}
        >
          {message.content}
        </div>
        <div className="text-xs text-zinc-500 mt-1.5 px-1">
          {message.createdAt && new Date(message.createdAt).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 意图确认卡片
// =============================================================================

function IntentCardBubble({ message }: { message: ExtendedMessage }) {
  const { updateSession } = useStore();

  const directionText = message.intent?.direction === 'online_to_offline' ? '在线 → 离线' : '离线 → 在线';

  return (
    <div className="flex gap-3">
      <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-sm">
        🤖
      </div>
      <div className="flex-1 max-w-[85%]">
        <div className="text-xs text-zinc-500 mb-1.5 px-1">Agent · 意图确认</div>
        <div className="bg-zinc-800/80 backdrop-blur-md rounded-2xl rounded-tl-md overflow-hidden ring-1 ring-zinc-700/50">
          <div className="px-4 py-3 bg-gradient-to-r from-zinc-800 to-zinc-800/80 border-b border-zinc-700/50">
            <div className="flex items-center gap-2">
              <span className="text-lg">📋</span>
              <span className="text-white font-medium text-sm">需求摘要</span>
            </div>
          </div>
          <div className="px-4 py-4">
            <p className="text-zinc-200 text-sm mb-4">{message.content}</p>
            <div className="grid grid-cols-2 gap-3">
              <InfoItem label="流转方向" value={directionText} />
              <InfoItem label="GPU 数量" value={`${message.intent?.gpu_count || '-'} 台`} />
              <InfoItem label="GPU 类型" value={message.intent?.gpu_type || '不限制'} />
              <InfoItem label="需求部门" value={message.intent?.dept || '未指定'} />
            </div>
          </div>
          <div className="px-4 py-3 bg-zinc-900/30 border-t border-zinc-700/30">
            <button
              onClick={() => {
                const session = useStore.getState().sessions.find((s) => s.id === message.sessionId);
                if (session) {
                  updateSession(session.id, { status: SessionStatus.READY_FOR_EXECUTION });
                }
              }}
              className="w-full py-2.5 bg-green-600 hover:bg-green-500 text-white text-sm font-medium
                         rounded-lg transition-all duration-200"
            >
              ✅ 确认需求，开始选机
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 选机报告卡片
// =============================================================================

function ReportCardBubble({ message }: { message: ExtendedMessage }) {
  const { report } = message;
  if (!report) return null;

  const topCandidates = report.candidates.slice(0, 5);

  return (
    <div className="flex gap-3">
      <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-sm">
        🤖
      </div>
      <div className="flex-1 max-w-[85%]">
        <div className="text-xs text-zinc-500 mb-1.5 px-1">Agent · 选机报告</div>
        <div className="bg-zinc-800/80 backdrop-blur-md rounded-2xl rounded-tl-md overflow-hidden ring-1 ring-zinc-700/50">
          <div className="px-4 py-3 bg-gradient-to-r from-blue-900/30 to-blue-800/20 border-b border-blue-500/30">
            <div className="flex items-center gap-2">
              <span className="text-lg">📊</span>
              <span className="text-blue-300 font-medium text-sm">Cost Model 选机报告</span>
            </div>
          </div>
          <div className="px-4 py-4">
            <p className="text-zinc-300 text-sm mb-4">{message.content}</p>

            {/* 统计概览 */}
            <div className="grid grid-cols-4 gap-2 mb-4">
              <StatBox label="扫描节点" value={report.summary.total_hosts_scanned} />
              <StatBox label="符合条件" value={report.summary.eligible_hosts} />
              <StatBox label="最高得分" value={report.summary.top_score.toFixed(2)} />
              <StatBox label="平均得分" value={report.summary.avg_score.toFixed(2)} />
            </div>

            {/* 候选列表 */}
            <div className="space-y-2">
              {topCandidates.map((candidate, index) => (
                <div
                  key={candidate.ip}
                  className={`p-3 rounded-lg border ${
                    index === 0
                      ? 'bg-green-500/10 border-green-500/30'
                      : 'bg-zinc-900/50 border-zinc-700/50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-medium ${
                          index === 0 ? 'bg-green-500 text-white' : 'bg-zinc-700 text-zinc-300'
                        }`}
                      >
                        {index + 1}
                      </span>
                      <span className="text-white font-medium text-sm">{candidate.ip}</span>
                      <span className="text-zinc-500 text-xs">{candidate.hostname}</span>
                    </div>
                    <div className="text-right">
                      <div className="text-green-400 font-medium text-sm">
                        {candidate.score.toFixed(2)}
                      </div>
                      <div className="text-zinc-500 text-xs">
                        {candidate.explain.rack || '-'}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-4 text-xs">
                    <span className="text-zinc-400">
                      空闲率: {(candidate.explain.idle_ratio * 100).toFixed(0)}%
                    </span>
                    <span className="text-zinc-400">
                      本部门占比: {(candidate.explain.dept_self_ratio * 100).toFixed(0)}%
                    </span>
                    <span className="text-orange-400">
                      影响 {candidate.explosion_radius.total_pods} Pods
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-xs px-2 py-0.5 rounded bg-zinc-800 text-zinc-400">
                      {candidate.current_label === 'serving' ? '在线' : '离线'} →
                      {candidate.target_label === 'train' ? '离线' : '在线'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* 漂移警告 */}
            {report.drift_warnings.length > 0 && (
              <div className="mt-4 p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                <div className="text-amber-400 text-xs font-medium mb-1">⚠️ 数据漂移警告</div>
                {report.drift_warnings.slice(0, 3).map((w, i) => (
                  <div key={i} className="text-zinc-400 text-xs">{w}</div>
                ))}
              </div>
            )}
          </div>
          <div className="px-4 py-3 bg-zinc-900/30 border-t border-zinc-700/30">
            <button
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium
                         rounded-lg transition-all duration-200"
            >
              🚀 确认方案，开始执行流转
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 辅助组件
// =============================================================================

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-zinc-900/50 rounded-lg p-2">
      <div className="text-zinc-500 text-xs">{label}</div>
      <div className="text-white text-sm font-medium mt-0.5">{value}</div>
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-zinc-900/50 rounded-lg p-2 text-center">
      <div className="text-white text-sm font-bold">{value}</div>
      <div className="text-zinc-500 text-xs">{label}</div>
    </div>
  );
}
