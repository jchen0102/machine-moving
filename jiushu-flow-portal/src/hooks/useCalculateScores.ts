import { useMemo } from 'react';
import type { FlowConfig, RecordRow, ScoredCandidate } from '../types/scheduler';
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

function parseQuickMigrateKeywords(raw: string): string[] {
  return raw.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
}

function isQuickMigrateDept(dept: string, keywords: string[]): boolean {
  if (!keywords.length) return false;
  return keywords.some((kw) => deptMatches(dept, kw));
}

export function calculateScores(
  hosts: RecordRow[],
  pods: RecordRow[],
  config: FlowConfig,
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
      if (isAdRisk(app)) { adHit = true; adReason = app.slice(0, 48); }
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
    const penaltyUnits = (crossGpuHard + crossGpuQuick * QUICK_MIGRATE_CROSS_WEIGHT) / 8;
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
  config: FlowConfig,
): ScoredCandidate[] {
  return useMemo(() => {
    if (!hosts.length) return [];
    return calculateScores(hosts, pods, config);
  }, [hosts, pods, config]);
}
