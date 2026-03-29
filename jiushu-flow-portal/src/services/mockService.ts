/**
 * Mock API 服务 - 模拟后端 LLM 响应
 * 逼真的流式响应，包括 Timeline 和 Artifact 数据
 */

import type { Artifact } from '../types';

// =============================================================================
// 全局开关 - 设为 true 使用 Mock，设为 false 使用真实 API
// =============================================================================
export const USE_MOCK = false;

// =============================================================================
// Mock 数据类型
// =============================================================================

interface MockChatResponse {
  reply: string;
  hasArtifact?: boolean;
  artifactData?: unknown;
  artifactType?: string;
  sessionId?: string;
}

// =============================================================================
// User (业务方) Mock 数据
// =============================================================================

const USER_MOCK_RESPONSES: Record<string, MockChatResponse> = {
  '申请离转在线': {
    reply: `收到您的需求，正在分析集群状态...\n\n根据您部门（H800 GPU 需求）的情况，我为您推荐以下方案：\n\n📊 **配额分析**\n- 您当前 H800 配额：32 卡\n- 已使用：18 卡\n- 空闲：14 卡\n\n💡 **建议方案**\n建议申请 4 台 H800 机器进行离线转在线操作，这样可以满足您的紧急需求。\n\n是否需要我进一步生成具体的选机方案？`,
    hasArtifact: false,
  },
  '查询本部门配额': {
    reply: `正在查询您的部门配额信息...\n\n📊 **本部门资源配额**\n\n| 资源类型 | 总额度 | 已使用 | 空闲 |\n|---------|-------|-------|-----|\n| H800 GPU | 32 卡 | 18 卡 | 14 卡 |\n| A100 GPU | 16 卡 | 8 卡 | 8 卡 |\n| CPU 核数 | 256 核 | 124 核 | 132 核 |\n| 内存总量 | 1024 GB | 512 GB | 512 GB |\n\n⚠️ **使用率提醒**：H800 使用率达 56%，建议及时释放闲置资源。`,
    hasArtifact: false,
  },
  '紧急扩容': {
    reply: `⚠️ 检测到紧急扩容需求，正在启动快速通道...\n\n📋 **紧急扩容申请**\n- 资源类型：H800 GPU\n- 申请数量：8 卡\n- 优先级：紧急\n\n我将立即为您生成选机方案，请稍候...`,
    hasArtifact: true,
    artifactType: 'cost_model_table',
    artifactData: [
      { ip: '11.87.16.194', score: 0.923, idleRatio: 0.85, selfDeptRatio: 0.92, crossOwners: 0 },
      { ip: '11.87.16.195', score: 0.881, idleRatio: 0.72, selfDeptRatio: 0.88, crossOwners: 1 },
      { ip: '11.87.16.201', score: 0.856, idleRatio: 0.65, selfDeptRatio: 0.95, crossOwners: 0 },
      { ip: '11.87.16.208', score: 0.834, idleRatio: 0.58, selfDeptRatio: 0.78, crossOwners: 2 },
    ],
  },
  '离线转在线': {
    reply: `好的，正在为您处理离线转在线申请...\n\n🔄 **离线转在线流程**\n\n1. 正在检查目标机器状态...\n2. 验证配额可用性...\n3. 准备下发调度指令...\n\n请在右侧画布中确认操作，然后点击执行。`,
    hasArtifact: true,
    artifactType: 'release_confirmation',
    artifactData: [
      { hostIp: '11.87.16.194', appName: '推荐模型服务', containerId: 'cnt-001' },
      { hostIp: '11.87.16.195', appName: '特征工程服务', containerId: 'cnt-002' },
    ],
  },
};

// =============================================================================
// Admin (管理员) Mock 数据
// =============================================================================

const ADMIN_MOCK_RESPONSES: Record<string, MockChatResponse> = {
  '申请离转在线': {
    reply: `📋 **收到业务方离转在线申请**\n\n正在分析集群拓扑和靶机评分...\n\n基于 Cost Model 综合评分，我已生成以下推荐方案：\n\n| 靶机 IP | 综合得分 | 空闲率 | 本部门占比 | 跨部门影响 |\n|---------|---------|-------|-----------|-----------|\n| 11.87.16.194 | 0.923 | 85% | 92% | 无 |\n| 11.87.16.195 | 0.881 | 72% | 88% | 1个部门 |\n| 11.87.16.201 | 0.856 | 65% | 95% | 无 |\n| 11.87.16.208 | 0.834 | 58% | 78% | 2个部门 |\n\n✅ 点击右侧「查看详情」查看完整评分和执行 Timeline。`,
    hasArtifact: true,
    artifactType: 'cost_model_table',
    artifactData: [
      { ip: '11.87.16.194', score: 0.923, idleRatio: 0.85, selfDeptRatio: 0.92, crossOwners: 0 },
      { ip: '11.87.16.195', score: 0.881, idleRatio: 0.72, selfDeptRatio: 0.88, crossOwners: 1 },
      { ip: '11.87.16.201', score: 0.856, idleRatio: 0.65, selfDeptRatio: 0.95, crossOwners: 0 },
      { ip: '11.87.16.208', score: 0.834, idleRatio: 0.58, selfDeptRatio: 0.78, crossOwners: 2 },
    ],
  },
  '查询本部门配额': {
    reply: `📊 **集群配额管理视图**\n\n| 部门 | H800(已用/总额) | A100(已用/总额) | CPU(已用/总额) |\n|-----|----------------|----------------|----------------|\n| 推荐系统 | 18/32 | 8/16 | 124/256 |\n| 特征工程 | 12/24 | 4/12 | 86/192 |\n| 模型训练 | 22/32 | 10/16 | 180/256 |\n| 数据平台 | 8/16 | 2/8 | 48/128 |\n\n🟢 **集群总体状态**: 128/150 节点在线\n🔴 **告警**: 2 个节点 CPU > 90%`,
    hasArtifact: false,
  },
  '紧急扩容': {
    reply: `⚡ **紧急扩容审批 - 快速通道**\n\n申请人：推荐系统部门\n资源类型：H800 GPU × 8 卡\n紧急程度：高\n\n正在启动紧急调度流程...\n\n我将立即生成靶机推荐方案，请确认执行。`,
    hasArtifact: true,
    artifactType: 'cost_model_table',
    artifactData: [
      { ip: '11.87.16.194', score: 0.923, idleRatio: 0.85, selfDeptRatio: 0.92, crossOwners: 0 },
      { ip: '11.87.16.195', score: 0.881, idleRatio: 0.72, selfDeptRatio: 0.88, crossOwners: 1 },
      { ip: '11.87.16.201', score: 0.856, idleRatio: 0.65, selfDeptRatio: 0.95, crossOwners: 0 },
      { ip: '11.87.16.208', score: 0.834, idleRatio: 0.58, selfDeptRatio: 0.78, crossOwners: 2 },
    ],
  },
  '离线转在线': {
    reply: `🔄 **离线转在线调度确认**\n\n目标机器：11.87.16.194, 11.87.16.195\n操作类型：离线 → 在线\n\n**执行前检查：**\n- [x] 配额校验通过\n- [x] 拓扑关系确认（同机架优先）\n- [x] 爆炸半径评估通过\n\n请确认执行调度，系统将自动：\n1. 下发 Cordon 封锁指令\n2. 执行 Double-Commit 数据校验\n3. 完成容器迁移`,
    hasArtifact: true,
    artifactType: 'cost_model_table',
    artifactData: [
      { ip: '11.87.16.194', score: 0.923, idleRatio: 0.85, selfDeptRatio: 0.92, crossOwners: 0 },
      { ip: '11.87.16.195', score: 0.881, idleRatio: 0.72, selfDeptRatio: 0.88, crossOwners: 1 },
    ],
  },
};

// =============================================================================
// 默认回复（未匹配时）
// =============================================================================

const DEFAULT_USER_RESPONSE: MockChatResponse = {
  reply: `收到您的需求：「{input}」\n\n正在分析集群状态...\n\n根据您描述的需求，我建议：\n1. 先查看当前配额使用情况\n2. 选择合适的机器类型\n3. 确认后自动执行流转\n\n请问具体需要什么帮助？`,
  hasArtifact: false,
};

const DEFAULT_ADMIN_RESPONSE: MockChatResponse = {
  reply: `📋 收到调度请求：「{input}」\n\n正在分析集群拓扑和资源状态...\n\n我已生成推荐方案，点击右侧「查看详情」查看靶机评分和对比图。\n\n如需调整参数或查看其他方案，请告诉我。`,
  hasArtifact: true,
  artifactType: 'cost_model_table',
  artifactData: [
    { ip: '11.87.16.194', score: 0.923, idleRatio: 0.85, selfDeptRatio: 0.92, crossOwners: 0 },
    { ip: '11.87.16.195', score: 0.881, idleRatio: 0.72, selfDeptRatio: 0.88, crossOwners: 1 },
    { ip: '11.87.16.201', score: 0.856, idleRatio: 0.65, selfDeptRatio: 0.95, crossOwners: 0 },
    { ip: '11.87.16.208', score: 0.834, idleRatio: 0.58, selfDeptRatio: 0.78, crossOwners: 2 },
  ],
};

// =============================================================================
// Mock API 函数
// =============================================================================

export interface MockChatRequest {
  persona: 'requester' | 'admin';
  messages: { role: 'user' | 'assistant'; content: string }[];
}

/**
 * 模拟网络延迟
 */
function randomDelay(minMs: number = 500, maxMs: number = 1500): Promise<void> {
  const delay = Math.random() * (maxMs - minMs) + minMs;
  return new Promise((resolve) => setTimeout(resolve, delay));
}

/**
 * 获取最后一条用户消息
 */
function getLastUserMessage(messages: { role: string; content: string }[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') {
      return messages[i].content;
    }
  }
  return '';
}

/**
 * 检查消息是否包含某个关键词
 */
function containsKeyword(message: string, keywords: string[]): string | null {
  const lowerMsg = message.toLowerCase();
  for (const keyword of keywords) {
    if (lowerMsg.includes(keyword.toLowerCase())) {
      return keyword;
    }
  }
  return null;
}

/**
 * 模拟 Chat API 调用
 */
export async function mockChat(request: MockChatRequest): Promise<MockChatResponse> {
  // 模拟网络延迟
  await randomDelay(300, 800);

  const lastMessage = getLastUserMessage(request.messages);
  const isAdmin = request.persona === 'admin';

  // 根据角色选择数据源
  const responses = isAdmin ? ADMIN_MOCK_RESPONSES : USER_MOCK_RESPONSES;

  // 尝试匹配快捷指令关键词
  const keywords = ['申请离转在线', '查看配额', '查询本部门配额', '紧急扩容', '离线转在线', '申请', '扩容', '配额', '离线', '在线'];
  const matchedKeyword = containsKeyword(lastMessage, keywords);

  let response: MockChatResponse;

  if (matchedKeyword && responses[matchedKeyword]) {
    response = { ...responses[matchedKeyword] };
  } else {
    // 使用默认回复
    response = isAdmin ? { ...DEFAULT_ADMIN_RESPONSE } : { ...DEFAULT_USER_RESPONSE };
    response.reply = response.reply.replace('{input}', lastMessage.slice(0, 20));
  }

  return response;
}

/**
 * 模拟流式回复（逐字输出）
 */
export async function* mockChatStream(
  request: MockChatRequest,
  onChunk?: (content: string) => void
): AsyncGenerator<string> {
  const response = await mockChat(request);
  const text = response.reply;

  // 模拟逐字输出
  for (const char of text) {
    onChunk?.(char);
    yield char;
    // 模拟打字速度（10-30ms 每字符）
    await new Promise((resolve) =>
      setTimeout(resolve, Math.random() * 20 + 10)
    );
  }
}
