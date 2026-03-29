import type { RecordRow } from '../types/scheduler';
import { pick } from './csv';

/** 节点清单 label 推断：serving≈在线推理池，train≈离线训练池（与算力方向 serving→train / train→serving 对应） */
export type HostRoleGuess = 'serving' | 'train' | 'unknown';

/** 优先用于池推断与展示：与产品约定一致（label=serving/train） */
const LABEL_ROLE_KEYS = [
  'label',
  'label_jdos_jd_com_pool',
  'label_jdos_jd_com_role',
  'role',
  'pool',
  'node_pool',
];

function inferRoleFromCellText(v: string): HostRoleGuess {
  const s = v.toLowerCase();
  const serving = /\bserving\b/.test(s);
  const train = /\btrain\b/.test(s) || /\btraining\b/.test(s);
  if (serving && !train) return 'serving';
  if (train && !serving) return 'train';
  if (serving && train) return 'unknown';
  return 'unknown';
}

/**
 * 根据节点清单行推断离在线池（约定：`label` 列含 serving=在线、train=离线）。
 * 若 `label`（及别名列）有值，**仅在该列**上识别，避免误命中其它字段中的 training 等子串；
 * 若该列为空，再扫描整行各单元格。
 */
export function inferHostRoleFromLabels(row: RecordRow): HostRoleGuess {
  const primary = pick(row, LABEL_ROLE_KEYS).trim();
  if (primary) {
    const r = inferRoleFromCellText(primary);
    if (r !== 'unknown') return r;
  }
  const vals = Object.values(row).map((s) => String(s).toLowerCase());
  let serving = false;
  let train = false;
  for (const v of vals) {
    if (/\bserving\b/.test(v)) serving = true;
    if (/\btrain\b/.test(v) || /\btraining\b/.test(v)) train = true;
  }
  if (serving && !train) return 'serving';
  if (train && !serving) return 'train';
  if (serving && train) return 'unknown';
  return 'unknown';
}

/** 展示用：优先取显式 label 列 */
const LABEL_DISPLAY_KEYS = LABEL_ROLE_KEYS;

export function pickLabelDisplay(row: RecordRow): string {
  const t = pick(row, LABEL_DISPLAY_KEYS);
  return t.trim() || '—';
}

/** 当前流转方向下，该主机是否应进入候选（按池与方向对齐） */
export function hostMatchesFlowDirection(
  direction: 'serving_to_train' | 'train_to_serving',
  role: HostRoleGuess,
): boolean {
  if (direction === 'serving_to_train') {
    // 在线→离线：serving 机器 → train；候选为 serving 池（排除已是纯 train 池的 node）
    return role !== 'train';
  }
  // 离线→在线：train 机器 → serving；候选为 train 池（排除已是纯 serving 池的 node）
  return role !== 'serving';
}
