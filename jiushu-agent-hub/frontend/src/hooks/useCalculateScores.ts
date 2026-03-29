import { useMemo } from 'react';
import type { FlowConfig, RecordRow, ScoredCandidate } from '../types';
import {
  num,
  pick,
  pickInventoryGpuModel,
  pickInventoryHostIp,
  pickPodHostIp,
  podMatchesLocationFilters,
} from '../lib/csv';
import { inventoryMatchesGpuFilter } from '../lib/gpuTypes';
import { hostMatchesFlowDirection, inferHostRoleFromLabels, pickLabelDisplay } from '../lib/hostRole';
import { QUICK_MIGRATE_CROSS_WEIGHT } from '../lib/scoringConstants';

const AD_PATTERNS = [/predictor-gpu/i, /ads/i, /广告/g, /ad[-_]/i];

function isAdRisk(appName: string): boolean {
  return AD_PATTERNS.some((re) => re.test(appName));
}

function deptMatches(dept: string, keyword: string): boolean {
  if (!dept || !keyword) return false;
  return dept.includes(keyword);
}

/** 解析「快速可迁移」部门关键字（中英文逗号） */
function parseQuickMigrateKeywords(raw: string): string[] {
  return raw
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** 非需求部门负载中，命中任一关键字则视为易协调迁移（跨部门惩罚降权） */
function isQuickMigrateDept(dept: string, keywords: string[]): boolean {
  if (!keywords.length) return false;
  return keywords.some((kw) => deptMatches(dept, kw));
}

/**
 * 确定性 Cost Model（前端 Thick）：
 * - 真实已用卡数由 Pod 表按「Pod 所在宿主机物理 IP」聚合（防超卖 / Double-Commit）
 * - **节点清单** `node` / `宿主机IP` 均为宿主机物理 IP（见 dataContract）；**Pod** 用 `pickPodHostIp`（宿主机IP）与清单对齐
 * - **容器 IP / PodIP**：仅表示用户服务实例，**不参与 join**，也**不会**出现在推荐候选 IP 中（候选仅来自节点清单行）
 * - 广告特征：应用名命中词典扣 100 分
 * - 非需求部门 GPU 拆成「难协调」与「易协调迁移」（quickMigrateDeptKeywords）；后者跨部门惩罚按 QUICK_MIGRATE_CROSS_WEIGHT 加权
 * - 节点清单 **label**（及含 serving/train 的字段）区分在线(serving)与离线(train)池；按 `direction` 筛选候选（在线→离线优先 serving 池，离线→在线优先 train 池）
 * - 节点清单 **Model / GPU型号 / 卡类型** 等为该 node 行的 GPU 型号；策略指定 `gpuType` 时**必须**能解析到型号且**包含**策略卡型，否则该节点不入候选
 */
export function calculateScores(
  hosts: RecordRow[],
  pods: RecordRow[],
  config: FlowConfig
): ScoredCandidate[] {
  const totalGpuKeys = ['总卡数', 'GPU总量'];
  const rackKeys = ['RACK', 'label_jdos_jd_com_rack'];
  const statusPod = ['状态'];
  const appNameKeys = ['应用名称', '应用'];
  const deptKeys = ['部门', '一级部门'];
  const gpuKeys = ['GPU', 'VGPU'];

  const runningPods = pods.filter((p) => {
    const st = pick(p, statusPod).toLowerCase();
    return st === 'running' || st === '';
  });

  const podsByHost = new Map<string, typeof runningPods>();
  for (const p of runningPods) {
    const ip = pickPodHostIp(p);
    if (!ip) continue;
    if (!podsByHost.has(ip)) podsByHost.set(ip, []);
    podsByHost.get(ip)!.push(p);
  }

  const demandKw = config.dept.trim();
  const quickKws = parseQuickMigrateKeywords(config.quickMigrateDeptKeywords ?? '');
  const wantIdc = config.idc?.trim() ?? '';
  const wantZone = config.zone?.trim() ?? '';
  const out: ScoredCandidate[] = [];

  for (const h of hosts) {
    const ip = pickInventoryHostIp(h);
    if (!ip) continue;
    const roleLabel = inferHostRoleFromLabels(h);
    if (!hostMatchesFlowDirection(config.direction, roleLabel)) continue;

    const gpuType = pickInventoryGpuModel(h);
    const wantGpu = config.gpuType?.trim();
    if (wantGpu) {
      if (!inventoryMatchesGpuFilter(gpuType, wantGpu)) continue;
    }

    const totalGpuRaw = num(pick(h, totalGpuKeys));
    const totalGpu = totalGpuRaw > 0 ? totalGpuRaw : 8;
    const hostPods = podsByHost.get(ip) ?? [];

    if (wantIdc || wantZone) {
      const locOk = hostPods.some((p) => podMatchesLocationFilters(p, wantIdc, wantZone));
      if (!locOk) continue;
    }

    let realUsedGpu = 0;
    let selfGpu = 0;
    let crossGpuHard = 0;
    let crossGpuQuick = 0;
    let adHit = false;
    let adReason = '';

    for (const p of hostPods) {
      const g = num(pick(p, gpuKeys));
      realUsedGpu += g;
      const dept = pick(p, deptKeys);
      const app = pick(p, appNameKeys);
      if (isAdRisk(app)) {
        adHit = true;
        adReason = app.slice(0, 48);
      }
      if (deptMatches(dept, demandKw)) {
        selfGpu += g;
      } else if (isQuickMigrateDept(dept, quickKws)) {
        crossGpuQuick += g;
      } else {
        crossGpuHard += g;
      }
    }

    const crossGpu = crossGpuHard + crossGpuQuick;
    const realFreeGpu = Math.max(0, totalGpu - realUsedGpu);
    const idleScore = Math.min(40, (realFreeGpu / 8) * 40);
    const purityScore = realUsedGpu <= 0 ? 0 : Math.min(60, (selfGpu / realUsedGpu) * 60);
    const penaltyUnits =
      (crossGpuHard + crossGpuQuick * QUICK_MIGRATE_CROSS_WEIGHT) / 8;
    const mult = config.emergency ? 10 : 100;
    const crossPenalty = penaltyUnits * mult;
    const adPenalty = adHit ? 100 : 0;
    const poolUnknownPenalty = roleLabel === 'unknown' ? 1 : 0;
    const totalScore = idleScore + purityScore - crossPenalty - adPenalty - poolUnknownPenalty;
    const adTag = adHit ? `[⚠️ 标记风险并排除（疑似广告类业务负载）] ${adReason}` : null;

    out.push({
      ip,
      roleLabel,
      labelText: pickLabelDisplay(h),
      rack: pick(h, rackKeys) || '—',
      gpuType: gpuType || '—',
      totalGpu,
      realUsedGpu,
      realFreeGpu,
      selfGpu,
      crossGpu,
      crossGpuQuickMigrate: crossGpuQuick,
      idleScore,
      purityScore,
      crossPenalty,
      adPenalty,
      adTag,
      totalScore,
    });
  }

  out.sort((a, b) => b.totalScore - a.totalScore);
  return out;
}

export function useCalculateScores(
  hosts: RecordRow[],
  pods: RecordRow[],
  config: FlowConfig
): ScoredCandidate[] {
  return useMemo(() => {
    /** 无 Pod 表时仍可按节点清单算分（负载为 0）；仅无宿主机时无候选 */
    if (!hosts.length) return [];
    return calculateScores(hosts, pods, config);
  }, [hosts, pods, config]);
}
