export type RecordRow = Record<string, string>;

/** 前端流转配置（与 Cost Model、表单联动） */
export type FlowConfig = {
  direction: 'serving_to_train' | 'train_to_serving';
  count: number;
  dept: string;
  gpuType: string;
  /** Pod 表「机房」等列：任选一个出现在该机至少一条 Running Pod 上则候选保留；空 = 不限制 */
  idc: string;
  /** Pod 表「zone / 可用区」：同上 */
  zone: string;
  emergency: boolean;
  /** 逗号分隔；Pod 部门字段命中时视为「易协调迁移」，跨部门惩罚大幅降权 */
  quickMigrateDeptKeywords: string;
};

export interface ScoredCandidate {
  /** 仅来自节点清单行的物理机 IP；与 Pod 表「宿主机IP」等白名单列聚合对齐，非「容器IP」列 */
  ip: string;
  /** 节点清单 label 推断：serving≈在线，train≈离线；与流转方向共同筛选候选 */
  roleLabel: 'serving' | 'train' | 'unknown';
  /** 节点清单中用于展示的 label/role/pool 原文摘要 */
  labelText: string;
  rack: string;
  /** 节点清单该行 GPU 型号（优先 `Model`，其次 GPU型号/卡类型）；与策略 gpuType 筛选一致 */
  gpuType: string;
  totalGpu: number;
  realUsedGpu: number;
  realFreeGpu: number;
  selfGpu: number;
  /** 非需求部门的 GPU 合计 */
  crossGpu: number;
  /** 其中部门命中「快速迁移」关键字的 GPU（易协调腾空） */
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
