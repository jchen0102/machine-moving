/**
 * 产品与表单共用的 GPU 型号简写；节点清单 `Model` 列通过 normalize 后的包含关系匹配（见 inventoryMatchesGpuFilter）。
 */
export const GPU_TYPE_OPTIONS = [
  '4090',
  '4090D',
  '910B4',
  'A10',
  'A100',
  'A100-RDMA',
  'A30',
  'Ascend910',
  'H800',
  'L40S',
  'P40',
  'V100',
  'HC',
  'G1',
  'G2',
  'H20',
  'MLU590',
  'G6',
  'G5',
  'A800',
] as const;

/** 字母数字归一化，用于 A100-RDMA / A100 RDMA 等价 */
export function normalizeGpuSku(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** 清单 Model 是否满足策略卡型筛选（空策略 = 不筛选） */
export function inventoryMatchesGpuFilter(inventoryModel: string, filter: string): boolean {
  const f = filter.trim();
  if (!f) return true;
  const wi = normalizeGpuSku(inventoryModel);
  const wf = normalizeGpuSku(f);
  if (!wf) return true;
  return wi.includes(wf);
}

const INTENT_MATCH_ORDER = [...GPU_TYPE_OPTIONS].sort(
  (a, b) => normalizeGpuSku(b).length - normalizeGpuSku(a).length,
);

/** 将 NL / LLM 解析出的 gpu_type 规范为表单可选值；无法识别则 undefined（保留原配置） */
export function normalizeGpuTypeFromIntent(raw: string | null | undefined): string | undefined {
  if (raw == null || !String(raw).trim()) return undefined;
  const u = normalizeGpuSku(String(raw));
  if (!u) return undefined;
  for (const g of INTENT_MATCH_ORDER) {
    const needle = normalizeGpuSku(g);
    if (needle && u.includes(needle)) return g;
  }
  return undefined;
}
