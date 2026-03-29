/**
 * LLM API 服务
 * 封装大模型调用，支持对话和机器分析
 */

import type { UserIntent } from './csvAnalyzer';

// =============================================================================
// 类型定义
// =============================================================================

/** 消息结构 */
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt?: number;
}

/** 对话会话 */
export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
}

/** LLM API 配置 */
export interface LLMConfig {
  baseUrl: string;
  apiKey?: string;
  model: string;
}

/** 分析请求 */
export interface AnalyzeRequest {
  intent: UserIntent;
  hostData: unknown[];
  containerData: unknown[];
  conversationHistory?: ChatMessage[];
}

/** 分析响应 */
export interface AnalyzeResponse {
  intent: UserIntent;
  report: unknown;
  explanation: string;
  suggestedAction?: string;
}

// =============================================================================
// LLM 服务
// =============================================================================

class LLMService {
  private config: LLMConfig | null = null;

  configure(config: LLMConfig) {
    this.config = config;
  }

  isConfigured(): boolean {
    return this.config !== null && this.config.baseUrl.length > 0;
  }

  /**
   * 流式对话
   */
  async *chatStream(
    messages: ChatMessage[],
    onChunk?: (content: string) => void
  ): AsyncGenerator<string> {
    if (!this.config) {
      throw new Error('LLM 未配置');
    }

    const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.config.apiKey && { Authorization: `Bearer ${this.config.apiKey}` }),
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        stream: true,
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM API 错误: ${response.status}`);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('无法读取响应流');
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6);
          if (data === '[DONE]') {
            yield '';
            return;
          }
          try {
            const parsed = JSON.parse(data);
            const content = parsed.choices?.[0]?.delta?.content || '';
            if (content) {
              onChunk?.(content);
              yield content;
            }
          } catch {
            // 忽略解析错误
          }
        }
      }
    }
  }

  /**
   * 非流式对话
   */
  async chat(messages: ChatMessage[]): Promise<string> {
    let fullContent = '';
    for await (const chunk of this.chatStream(messages)) {
      fullContent += chunk;
    }
    return fullContent;
  }

  /**
   * 机器分析（结合 LLM + 规则）
   * 设计文档 §5 的 MVP 实现
   */
  async analyzeWithLLM(request: AnalyzeRequest): Promise<AnalyzeResponse> {
    if (!this.config) {
      throw new Error('LLM 未配置');
    }

    // 构建分析提示词
    const systemPrompt = `你是九数算法中心的算力调度助手。你的职责是：
1. 理解用户的机器流转需求（在线↔离线、GPU类型、数量）
2. 分析宿主机和容器数据，生成选机建议
3. 用清晰的方式解释选机理由

选机原则（来自设计文档 §5）：
- 优先选择空闲率高的节点（减少迁移量）
- 优先选择本部门业务占比高的节点（减少跨部门协调）
- 考虑拓扑因素（同机架优先，减少网络延迟）
- 关注爆炸半径（影响的服务和部门越少越好）

请用中文回复。`;

    const userPrompt = `用户需求：${request.intent.raw_text}

部门：${request.intent.dept || '未指定'}
方向：${request.intent.direction === 'online_to_offline' ? '在线→离线' : '离线→在线'}
数量：${request.intent.gpu_count} 台
GPU类型：${request.intent.gpu_type || '不限制'}
${request.intent.emergency ? '⚠️ 紧急需求' : ''}

宿主机数据（${request.hostData.length} 条）：
${JSON.stringify(request.hostData.slice(0, 20), null, 2)}

容器数据（${request.containerData.length} 条）：
${JSON.stringify(request.containerData.slice(0, 50), null, 2)}

请分析以上数据，生成选机建议，解释选机理由，并给出推荐的操作方案。`;

    const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.config.apiKey && { Authorization: `Bearer ${this.config.apiKey}` }),
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM API 错误: ${response.status}`);
    }

    const data = await response.json();
    const explanation = data.choices?.[0]?.message?.content || '';

    return {
      intent: request.intent,
      report: {},  // 结构化报告由规则引擎生成
      explanation,
      suggestedAction: this.extractAction(explanation),
    };
  }

  /**
   * 从 LLM 回复中提取建议操作
   */
  private extractAction(content: string): string {
    // 简单的关键词提取
    if (content.includes('建议') || content.includes('推荐')) {
      const match = content.match(/建议[^。]+[。]?/);
      if (match) return match[0];
    }
    return '请确认是否执行以上选机方案';
  }
}

// 单例导出
export const llmService = new LLMService();

// =============================================================================
// 便捷函数
// =============================================================================

/**
 * 检查 LLM 是否可用
 */
export function isLLMConfigured(): boolean {
  return llmService.isConfigured();
}

// =============================================================================
// 预留接口：图片分析 & 深度思考
// =============================================================================

/** 图片分析请求 */
export interface ImageAnalysisRequest {
  imageUrls: string[];  // base64 或 URL
  prompt?: string;
}

/** 图片分析响应 */
export interface ImageAnalysisResponse {
  analysis: string;      // 分析结果
  thoughts?: string[];   // 思考链（可选）
  extractedData?: Record<string, unknown>;  // 提取的结构化数据
}

/** 对话请求（支持思考链） */
export interface ChatWithThinkingRequest {
  messages: ChatMessage[];
  enableThinking?: boolean;  // 是否启用思考链
}

/**
 * 分析图片内容（预留 - 需接入 Qwen3 VL 8B API）
 */
export async function analyzeImage(request: ImageAnalysisRequest): Promise<ImageAnalysisResponse> {
  // TODO: 接入 Qwen3 VL 8B API
  // 预期 API 格式：
  // POST ${baseUrl}/vision
  // {
  //   "model": "qwen3-vl-8b",
  //   "messages": [
  //     {
  //       "role": "user",
  //       "content": [
  //         { "type": "text", "text": "请分析这张截图中的信息" },
  //         { "type": "image_url", "image_url": "data:image/..." }
  //       ]
  //     }
  //   ]
  // }

  console.log('[ImageAnalysis] 预留接口调用', request.imageUrls.length, '张图片');

  // 返回模拟数据，实际接入时替换
  return {
    analysis: '图片分析功能预留中，请接入 Qwen3 VL 8B API',
    thoughts: [
      '观察到截图包含集群状态信息',
      '识别到多个节点的 CPU 和内存使用率',
      '发现 2 个节点处于高负载状态',
    ],
  };
}

/**
 * 深度思考对话（预留 - 需接入支持思考链的模型）
 */
export async function* chatWithThinking(
  request: ChatWithThinkingRequest,
  onThought?: (thought: string) => void
): AsyncGenerator<string> {
  // TODO: 接入支持思考链的模型（如 Claude、o1 等）
  // 预期流程：
  // 1. 先输出思考链（<thinking>...</thinking>）
  // 2. 再输出最终回复

  console.log('[ChatWithThinking] 预留接口调用', request.messages.length, '条消息');

  // 模拟思考链输出
  const thoughts = [
    '用户询问的是关于集群状态的问题',
    '需要先了解当前有多少节点在线',
    '然后分析负载分布情况',
    '最后给出建议的优化方案',
  ];

  for (const thought of thoughts) {
    onThought?.(thought);
    yield '';  // 思考过程中不输出最终内容
  }

  // 返回模拟回复
  return '根据截图中的集群状态信息，我建议对高负载节点进行扩容或迁移低优先级工作负载。';
}
