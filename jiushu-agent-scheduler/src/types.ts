/** 解析后的 CSV 行（宽松键名） */
export type RecordRow = Record<string, string>;

export type FlowDirection = 'serving_to_train' | 'train_to_serving';
export type RunMode = 'emergency' | 'normal';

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

export interface ScoredCandidate {
  ip: string;
  rack: string;
  gpuType: string;
  totalGpu: number;
  /** 铁律：仅由 Pod 聚合得到 */
  realUsedGpu: number;
  realFreeGpu: number;
  selfGpu: number;
  crossGpu: number;
  idleScore: number;
  purityScore: number;
  crossPenalty: number;
  adPenalty: number;
  adTag: string | null;
  totalScore: number;
  cot: CoTBlock;
}
