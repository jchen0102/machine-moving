export type RecordRow = Record<string, string>;

export type FlowDirection = 'serving_to_train' | 'train_to_serving';

/** 前端流转配置（与 Cost Model、表单联动） */
export type FlowConfig = {
  direction: FlowDirection;
  count: number;
  dept: string;
  gpuType: string;
  idc: string;
  zone: string;
  emergency: boolean;
  quickMigrateDeptKeywords: string;
};

export interface ScoredCandidate {
  ip: string;
  roleLabel: 'serving' | 'train' | 'unknown';
  labelText: string;
  rack: string;
  gpuType: string;
  totalGpu: number;
  realUsedGpu: number;
  realFreeGpu: number;
  selfGpu: number;
  crossGpu: number;
  crossGpuQuickMigrate: number;
  idleScore: number;
  purityScore: number;
  crossPenalty: number;
  adPenalty: number;
  adTag: string | null;
  totalScore: number;
}

export function toScoreDetails(c: ScoredCandidate): Record<string, unknown> {
  return {
    ip: c.ip,
    role_label: c.roleLabel,
    label_text: c.labelText,
    rack: c.rack,
    gpuType: c.gpuType,
    totalGpu: c.totalGpu,
    realUsedGpu: c.realUsedGpu,
    realFreeGpu: c.realFreeGpu,
    selfGpu: c.selfGpu,
    crossGpu: c.crossGpu,
    crossGpuQuickMigrate: c.crossGpuQuickMigrate,
    idleScore: c.idleScore,
    purityScore: c.purityScore,
    crossPenalty: c.crossPenalty,
    adPenalty: c.adPenalty,
    adTag: c.adTag,
    totalScore: c.totalScore,
  };
}

export interface ParsedIntent {
  direction: FlowDirection;
  gpuType: string;
  count: number;
  demandDeptKeywords: string[];
  avoidAd: boolean;
  emergency: boolean;
}

export interface CoTBlock {
  observation: string;
  thought: string;
  action: string;
}
