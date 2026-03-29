import { useMemo } from 'react';
import type { ParsedIntent, RecordRow, ScoredCandidate } from '../types';
import { num, pick } from '../lib/csv';

const AD_PATTERNS = [/predictor-gpu/i, /ads/i, /广告/g, /ad[-_]/i];

function isAdRisk(appName: string): boolean {
  return AD_PATTERNS.some((re) => re.test(appName));
}

function deptMatches(dept: string, keywords: string[]): boolean {
  if (!dept) return false;
  return keywords.some((k) => dept.includes(k));
}

/**
 * 铁律 1：used_gpu 必须由 Pod 表聚合，绝不信任节点表「已用卡数」。
 * 铁律 2：应用名命中广告特征词扣 100 分并打标签。
 * 打分：空闲率(40) + 本部门纯度(60) - 跨部门惩罚（紧急/常规按公式）。
 */
export function calculateScores(
  hosts: RecordRow[],
  pods: RecordRow[],
  intent: ParsedIntent
): ScoredCandidate[] {
  const ipKeyHost = ['宿主机IP'];
  const ipKeyPod = ['宿主机IP'];
  const totalGpuKeys = ['总卡数'];
  const gpuTypeKeys = ['卡类型', 'GPU型号'];
  const rackKeys = ['RACK', 'rack'];
  const statusPod = ['状态'];
  const appNameKeys = ['应用名称', '应用'];
  const deptKeys = ['部门', '一级部门'];
  const gpuKeys = ['GPU', 'VGPU', 'gpu'];

  const runningPods = pods.filter((p) => {
    const st = pick(p, statusPod).toLowerCase();
    return st === 'running' || st === '';
  });

  const podsByHost = new Map<string, RecordRow[]>();
  for (const p of runningPods) {
    const ip = pick(p, ipKeyPod);
    if (!ip) continue;
    if (!podsByHost.has(ip)) podsByHost.set(ip, []);
    podsByHost.get(ip)!.push(p);
  }

  const out: ScoredCandidate[] = [];

  for (const h of hosts) {
    const ip = pick(h, ipKeyHost);
    if (!ip) continue;
    const gpuType = pick(h, gpuTypeKeys);
    if (intent.gpuType && gpuType && !gpuType.toUpperCase().includes(intent.gpuType.toUpperCase())) {
      continue;
    }

    const totalGpuRaw = num(pick(h, totalGpuKeys));
    const totalGpu = totalGpuRaw > 0 ? totalGpuRaw : 8;
    const hostPods = podsByHost.get(ip) ?? [];

    let realUsedGpu = 0;
    let selfGpu = 0;
    let crossGpu = 0;
    let adHit = false;
    let adReason = '';

    for (const p of hostPods) {
      const g = num(pick(p, gpuKeys));
      realUsedGpu += g;
      const dept = pick(p, deptKeys);
      const app = pick(p, appNameKeys);
      if (isAdRisk(app)) {
        adHit = true;
        adReason = app.slice(0, 40);
      }
      if (deptMatches(dept, intent.demandDeptKeywords)) {
        selfGpu += g;
      } else {
        crossGpu += g;
      }
    }

    const realFreeGpu = Math.max(0, totalGpu - realUsedGpu);

    const idleScore = Math.min(40, (realFreeGpu / 8) * 40);
    const purityScore =
      realUsedGpu <= 0 ? 0 : Math.min(60, (selfGpu / realUsedGpu) * 60);

    const penaltyBase = crossGpu / 8;
    const crossPenalty =
      intent.emergency ? penaltyBase * 10 : penaltyBase * 100;

    const adPenalty = adHit ? 100 : 0;

    let totalScore = idleScore + purityScore - crossPenalty - adPenalty;

    const adTag = adHit ? `[⚠️高危:含广告特征] ${adReason}` : null;

    const cot: ScoredCandidate['cot'] = {
      observation: `探测到真实占用 ${realUsedGpu.toFixed(1)} 卡，其中需求方「${intent.demandDeptKeywords.join('、')}」占用 ${selfGpu.toFixed(1)} 卡，跨部门 ${crossGpu.toFixed(1)} 卡。`,
      thought: adHit
        ? '命中应用字典黑名单：疑似广告/隐形流量特征，需人工复核或否决。'
        : intent.emergency
          ? '符合紧急模式容忍度，跨部门沟通成本在可接受阈值内。'
          : '常规模式对跨部门惩罚更严格，优先本部门纯度高的节点。',
      action: adHit
        ? '建议人工否决或换机；若业务确认无风险可特批放行。'
        : '列为优选靶机，建议分配过桥配额并进入 Double-Commit 校验。',
    };

    out.push({
      ip,
      rack: pick(h, rackKeys) || '—',
      gpuType: gpuType || '—',
      totalGpu,
      realUsedGpu,
      realFreeGpu,
      selfGpu,
      crossGpu,
      idleScore,
      purityScore,
      crossPenalty,
      adPenalty,
      adTag,
      totalScore,
      cot,
    });
  }

  out.sort((a, b) => b.totalScore - a.totalScore);
  return out;
}

export function useCalculateScores(hosts: RecordRow[], pods: RecordRow[], intent: ParsedIntent) {
  return useMemo(() => {
    if (!hosts.length || !pods.length) return [];
    return calculateScores(hosts, pods, intent);
  }, [hosts, pods, intent]);
}
