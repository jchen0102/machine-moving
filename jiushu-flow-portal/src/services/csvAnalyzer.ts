/**
 * CSV 解析与选机分析服务
 * 基于设计文档 §5 Cost Model 实现
 */

import Papa from 'papaparse';

// =============================================================================
// 类型定义
// =============================================================================

/** 宿主机行（来自 CSV） */
export interface HostRow {
  ip: string;
  hostname?: string;
  total_gpu?: number;
  used_gpu?: number;
  gpu_type?: string;
  status?: string;
  rack?: string;
  zone?: string;
  label?: string;  // serving=在线池, train=离线池
  [key: string]: unknown;
}

/** 容器行（来自 CSV） */
export interface ContainerRow {
  host_ip: string;
  container?: string;
  owner?: string;
  dept?: string;
  app?: string;
  gpu?: number;
  status?: string;
  [key: string]: unknown;
}

/** 聚合后的节点数据 */
export interface AggregatedNode {
  ip: string;
  hostname: string;
  total_gpu: number;
  used_gpu: number;
  gpu_type: string;
  status: string;
  rack: string;
  zone: string;
  label: string;  // serving / train
  /** 按部门聚合的 GPU 使用量 */
  gpu_by_dept: Record<string, number>;
  /** 该节点上的容器列表 */
  containers: ContainerRow[];
  /** 总 GPU（来自容器表校验） */
  total_gpu_from_containers: number;
}

/** 候选节点打分结果 */
export interface ScoredHost {
  ip: string;
  hostname: string;
  score: number;
  /** 空闲率得分 */
  idle_score: number;
  /** 部门对齐得分 */
  dept_score: number;
  /** 跨部门惩罚 */
  cross_penalty: number;
  /** 爆炸半径 */
  explosion_radius: {
    total_pods: number;
    affected_depts: number;
    affected_owners: number;
  };
  /** 可解释性详情 */
  explain: {
    used_ratio: number;
    idle_ratio: number;
    dept_self_ratio: number;
    rack: string;
    zone: string;
  };
  /** 候选节点当前标签 */
  current_label: string;
  /** 建议目标标签 */
  target_label: string;
}

/** 选机报告 */
export interface SelectionReport {
  demand_dept: string;
  direction: 'online_to_offline' | 'offline_to_online';
  gpu_type: string;
  count: number;
  candidates: ScoredHost[];
  summary: {
    total_hosts_scanned: number;
    eligible_hosts: number;
    top_score: number;
    avg_score: number;
  };
  /** 数据漂移警告 */
  drift_warnings: string[];
}

/** 用户意图 */
export interface UserIntent {
  direction: 'online_to_offline' | 'offline_to_online';
  gpu_count: number;
  gpu_type?: string;
  dept?: string;
  emergency?: boolean;
  raw_text: string;
}

// =============================================================================
// CSV 解析
// =============================================================================

/**
 * 解析宿主机 CSV
 * 期望列：ip/主机IP, hostname/宿主机Hostname, total_gpu/总卡数, used_gpu/已用卡数,
 *         gpu_type/GPU型号, status/状态, rack/RACK/机架, zone/ZONE/机房, label/标签/池
 */
export function parseHostCSV(csvText: string): HostRow[] {
  const result = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  return result.data.map((row) => {
    const normalizeKey = (keys: string[]) => {
      for (const key of keys) {
        const found = Object.keys(row).find((k) => k.includes(key) || key.includes(k));
        if (found) return found;
      }
      return null;
    };

    const ip = row[normalizeKey(['ip', 'IP', '主机IP', '宿主机IP']) || ''] || '';
    const hostname = row[normalizeKey(['hostname', 'Hostname', '宿主机Hostname', '节点']) || ''] || ip;
    const total_gpu = parseInt(row[normalizeKey(['total_gpu', '总卡数', 'GPU数', 'TotalGPU', 'GPU']) || ''] || '0', 10);
    const used_gpu = parseInt(row[normalizeKey(['used_gpu', '已用卡数', 'UsedGPU', '已用']) || ''] || '0', 10);
    const gpu_type = row[normalizeKey(['gpu_type', 'GPU型号', 'GPUType', '卡型']) || ''] || 'Unknown';
    const status = row[normalizeKey(['status', 'Status', '状态']) || ''] || 'Unknown';
    const rack = row[normalizeKey(['rack', 'RACK', '机架', ' Rack']) || ''] || '';
    const zone = row[normalizeKey(['zone', 'ZONE', '机房', '可用区']) || ''] || '';
    const label = row[normalizeKey(['label', '池', 'pool', 'Pool', '标签']) || ''] || '';

    return { ip, hostname, total_gpu, used_gpu, gpu_type, status, rack, zone, label };
  });
}

/**
 * 解析容器 CSV
 * 期望列：host_ip/宿主机IP, container/容器名, owner/OWNER, dept/部门, app/应用, gpu/GPU, status/状态
 */
export function parseContainerCSV(csvText: string): ContainerRow[] {
  const result = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  return result.data.map((row) => {
    const normalizeKey = (keys: string[]) => {
      for (const key of keys) {
        const found = Object.keys(row).find((k) => k.includes(key) || key.includes(k));
        if (found) return found;
      }
      return null;
    };

    const host_ip = row[normalizeKey(['host_ip', '宿主机IP', 'IP', '主机IP', '物理机IP']) || ''] || '';
    const container = row[normalizeKey(['container', '容器', 'pod', 'Pod', '容器名']) || ''] || '';
    const owner = row[normalizeKey(['owner', 'Owner', 'OWNER', '负责人']) || ''] || '';
    const dept = row[normalizeKey(['dept', 'Dept', '部门', '一级部门']) || ''] || '';
    const app = row[normalizeKey(['app', 'App', '应用', '应用名']) || ''] || '';
    const gpu = parseInt(row[normalizeKey(['gpu', 'GPU', 'gpu数']) || ''] || '0', 10);
    const status = row[normalizeKey(['status', 'Status', '状态']) || ''] || 'Unknown';

    return { host_ip, container, owner, dept, app, gpu, status };
  });
}

// =============================================================================
// 数据关联与聚合 (JoinAndAggregate)
// =============================================================================

/**
 * 按 host_ip 聚合容器数据
 */
function aggregateContainers(containers: ContainerRow[]): Record<string, ContainerRow[]> {
  const grouped: Record<string, ContainerRow[]> = {};
  for (const c of containers) {
    if (!grouped[c.host_ip]) {
      grouped[c.host_ip] = [];
    }
    grouped[c.host_ip].push(c);
  }
  return grouped;
}

/**
 * 关联宿主机表和容器表
 */
export function joinAndAggregate(
  hosts: HostRow[],
  containers: ContainerRow[]
): { nodes: AggregatedNode[]; driftWarnings: string[] } {
  const containerGroups = aggregateContainers(containers);
  const nodes: AggregatedNode[] = [];
  const driftWarnings: string[] = [];

  for (const host of hosts) {
    const hostContainers = containerGroups[host.ip] || [];

    // 按部门聚合 GPU
    const gpuByDept: Record<string, number> = {};
    let totalFromContainers = 0;
    for (const c of hostContainers) {
      const dept = c.dept || 'Unknown';
      gpuByDept[dept] = (gpuByDept[dept] || 0) + (c.gpu || 0);
      totalFromContainers += c.gpu || 0;
    }

    // 检测数据漂移
    if (host.used_gpu !== undefined && totalFromContainers > 0) {
      const diff = Math.abs(host.used_gpu - totalFromContainers);
      if (diff > 1) {
        driftWarnings.push(
          `节点 ${host.ip}: 宿主机表显示已用 ${host.used_gpu} 卡，容器表汇总 ${totalFromContainers} 卡，差异 ${diff}`
        );
      }
    }

    // 解析标签
    const label = parseLabel(host.label || '');

    nodes.push({
      ip: host.ip,
      hostname: host.hostname || host.ip,
      total_gpu: host.total_gpu || 0,
      used_gpu: host.used_gpu || 0,
      gpu_type: host.gpu_type || 'Unknown',
      status: host.status || 'Unknown',
      rack: host.rack || '',
      zone: host.zone || '',
      label,
      gpu_by_dept: gpuByDept,
      containers: hostContainers,
      total_gpu_from_containers: totalFromContainers,
    });
  }

  return { nodes, driftWarnings };
}

/**
 * 解析标签为标准格式
 */
function parseLabel(label: string): string {
  const lower = label.toLowerCase();
  if (lower.includes('serving') || lower === '在线') return 'serving';
  if (lower.includes('train') || lower === '离线') return 'train';
  return 'unknown';
}

// =============================================================================
// 选机打分 (RankCandidates) - 基于 §5 Cost Model
// =============================================================================

/**
 * Cost Model 权重配置
 */
interface CostModelWeights {
  alpha: number;  // 空闲倾向权重
  beta: number;   // 部门对齐权重
  gamma: number;  // 跨部门惩罚权重
}

const DEFAULT_WEIGHTS: CostModelWeights = {
  alpha: 0.45,
  beta: 0.55,
  gamma: 0.15,
};

/**
 * 选机打分
 * @param nodes 聚合后的节点列表
 * @param demandDept 需求方部门
 * @param direction 流转方向
 * @param gpuType GPU 类型
 * @param count 需要数量
 * @param weights 打分权重
 */
export function rankCandidates(
  nodes: AggregatedNode[],
  demandDept: string,
  direction: 'online_to_offline' | 'offline_to_online',
  gpuType?: string,
  count: number = 1,
  weights: CostModelWeights = DEFAULT_WEIGHTS
): ScoredHost[] {
  const { alpha, beta, gamma } = weights;

  // 过滤候选节点
  const candidates = nodes.filter((node) => {
    // 状态必须正常
    if (!['Ready', 'Ready', '正常', '可调度'].includes(node.status)) {
      return false;
    }

    // GPU 类型匹配
    if (gpuType && node.gpu_type !== gpuType) {
      return false;
    }

    // 标签方向匹配
    if (direction === 'online_to_offline' && node.label !== 'serving') {
      return false;  // 在线→离线需要当前在在线池的节点
    }
    if (direction === 'offline_to_online' && node.label !== 'train') {
      return false;  // 离线→在线需要当前在离线池的节点
    }

    return true;
  });

  // 对每个候选节点打分
  const scored: ScoredHost[] = candidates.map((node) => {
    const G = Math.max(node.total_gpu, 1);
    const U = node.used_gpu || 0;

    // 空闲倾向得分
    const idleScore = 1 - U / G;

    // 部门对齐得分
    const total = node.total_gpu_from_containers || U;
    const selfDeptGPU = node.gpu_by_dept[demandDept] || 0;
    const deptScore = total > 0 ? selfDeptGPU / total : 0;

    // 跨部门惩罚
    const crossPenalty = total > 0 ? (total - selfDeptGPU) / total : 0;

    // 综合得分
    const score = alpha * idleScore + beta * deptScore - gamma * crossPenalty;

    // 爆炸半径
    const allDepts = new Set(Object.keys(node.gpu_by_dept));
    const allOwners = new Set(node.containers.map((c) => c.owner).filter(Boolean));

    // 目标标签
    const targetLabel = direction === 'online_to_offline' ? 'train' : 'serving';

    return {
      ip: node.ip,
      hostname: node.hostname,
      score,
      idle_score: idleScore,
      dept_score: deptScore,
      cross_penalty: crossPenalty,
      explosion_radius: {
        total_pods: node.containers.length,
        affected_depts: allDepts.size,
        affected_owners: allOwners.size,
      },
      explain: {
        used_ratio: U / G,
        idle_ratio: idleScore,
        dept_self_ratio: deptScore,
        rack: node.rack,
        zone: node.zone,
      },
      current_label: node.label,
      target_label: targetLabel,
    };
  });

  // 按分数降序排序
  scored.sort((a, b) => b.score - a.score);

  // 返回 top-k
  return scored.slice(0, count);
}

// =============================================================================
// 生成选机报告
// =============================================================================

/**
 * 生成完整的选机报告
 */
export function generateSelectionReport(
  intent: UserIntent,
  nodes: AggregatedNode[],
  weights?: CostModelWeights
): SelectionReport {
  const candidates = rankCandidates(
    nodes,
    intent.dept || 'Unknown',
    intent.direction,
    intent.gpu_type,
    intent.gpu_count,
    weights
  );

  const eligibleCount = candidates.length;
  const totalScanned = nodes.length;
  const scores = candidates.map((c) => c.score);

  const summary = {
    total_hosts_scanned: totalScanned,
    eligible_hosts: eligibleCount,
    top_score: scores[0] || 0,
    avg_score: scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0,
  };

  // 数据漂移警告
  const driftWarnings: string[] = [];
  for (const node of nodes) {
    if (node.used_gpu !== undefined && node.total_gpu_from_containers > 0) {
      const diff = Math.abs(node.used_gpu - node.total_gpu_from_containers);
      if (diff > 1) {
        driftWarnings.push(`节点 ${node.ip}: 表显已用 ${node.used_gpu} 卡，容器汇总 ${node.total_gpu_from_containers} 卡`);
      }
    }
  }

  return {
    demand_dept: intent.dept || 'Unknown',
    direction: intent.direction,
    gpu_type: intent.gpu_type || 'Any',
    count: intent.gpu_count,
    candidates,
    summary,
    drift_warnings: driftWarnings.slice(0, 5),  // 最多显示 5 条
  };
}

// =============================================================================
// 意图解析（简化版）
// =============================================================================

/**
 * 从用户文本解析意图
 */
export function parseIntent(text: string): UserIntent {
  const lower = text.toLowerCase();

  // 解析方向
  let direction: 'online_to_offline' | 'offline_to_online' = 'online_to_offline';
  if (lower.includes('离线') || lower.includes('train')) {
    direction = 'offline_to_online';
  }

  // 解析数量
  const countMatch = text.match(/(\d+)\s*(台|个|张|卡|GPU)?/);
  const gpu_count = countMatch ? parseInt(countMatch[1], 10) : 1;

  // 解析 GPU 类型
  let gpu_type: string | undefined;
  const gpuTypes = ['H800', 'A100', 'A800', 'H100', 'A30', 'A10', 'L40', '4090', 'V100'];
  for (const type of gpuTypes) {
    if (lower.includes(type.toLowerCase())) {
      gpu_type = type;
      break;
    }
  }

  // 解析部门
  let dept: string | undefined;
  const deptMatch = text.match(/(?:部门|组|团队|属于)\s*(\S+)/);
  if (deptMatch) {
    dept = deptMatch[1];
  }

  // 解析是否紧急
  const emergency = lower.includes('紧急') || lower.includes('急') || lower.includes('asap');

  return {
    direction,
    gpu_count,
    gpu_type,
    dept,
    emergency,
    raw_text: text,
  };
}
