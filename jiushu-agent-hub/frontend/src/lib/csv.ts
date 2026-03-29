import Papa from 'papaparse';
import type { RecordRow } from '../types';

export function parseCsvFile(file: File): Promise<RecordRow[]> {
  return new Promise((resolve, reject) => {
    Papa.parse<RecordRow>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => resolve(res.data as RecordRow[]),
      error: reject,
    });
  });
}

export function parseCsvText(csv: string): Promise<RecordRow[]> {
  return new Promise((resolve, reject) => {
    Papa.parse<RecordRow>(csv, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => resolve(res.data as RecordRow[]),
      error: reject,
    });
  });
}

export function pick(row: RecordRow, keys: string[]): string {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== '') return String(row[k]);
  }
  return '';
}

/**
 * 节点清单：宿主机物理 IP 列（与 Pod「宿主机IP」 join）。
 * 约定：`node` 与 `宿主机IP` **同为宿主机物理 IP**（见 `dataContract.ts`）；优先读 `宿主机IP`，其次 `node`。
 */
export const HOST_INVENTORY_HOST_IP_KEYS = [
  '宿主机IP',
  '宿主机ip',
  'node',
  'Node',
  '物理机IP',
  '物理机ip',
  '节点IP',
  '节点ip',
  '主机IP',
  '主机ip',
  '机器IP',
  '机器ip',
  'HostIP',
  'host_ip',
];

export function pickInventoryHostIp(row: RecordRow): string | null {
  const v = pick(row, HOST_INVENTORY_HOST_IP_KEYS).trim();
  return v || null;
}

/**
 * 节点清单：GPU 型号（与每条 node/宿主机IP 行对应），**优先 `Model`**，与流转策略 `gpuType` 对齐筛选。
 */
export const HOST_INVENTORY_GPU_MODEL_KEYS = [
  'Model',
  'model',
  'GPU型号',
  'gpu型号',
  '卡类型',
  'GPU类型',
  'gpu_type',
];

export function pickInventoryGpuModel(row: RecordRow): string {
  return pick(row, HOST_INVENTORY_GPU_MODEL_KEYS).trim();
}

/**
 * Pod 行：与节点清单 join 的必须是「Pod 所在宿主机物理机」的 IP（与清单中 node/宿主机IP 一致）。
 * 仅白名单显式列名；**不包含** `node`/`host_ip`（Pod 导出里常被误填为容器或 K8s 节点名）；
 * **绝不**从 `容器IP`/`PodIP` 等列取值（那些是用户服务实例地址，与迁移靶机无关）。
 */
export const POD_HOST_BIND_KEYS = [
  '宿主机IP',
  '宿主机ip',
  '物理机IP',
  '物理机ip',
  '节点IP',
  '节点ip',
  '主机IP',
  '主机ip',
  '机器IP',
  '机器ip',
  'HostIP',
];

export function pickPodHostIp(row: RecordRow): string {
  return pick(row, POD_HOST_BIND_KEYS);
}

/** Pod 行：机房 / 数据中心（与策略「机房」筛选一致，大小写不敏感比对） */
export const POD_IDC_KEYS = [
  '机房',
  'IDC',
  'idc',
  '数据中心',
  'data_center',
  'DataCenter',
  'dc',
  'DC',
];

/** Pod 行：可用区 / zone */
export const POD_ZONE_KEYS = ['zone', 'Zone', 'ZONE', '可用区', 'availability_zone', 'AvailabilityZone'];

export function pickPodIdc(row: RecordRow): string {
  return pick(row, POD_IDC_KEYS).trim();
}

export function pickPodZone(row: RecordRow): string {
  return pick(row, POD_ZONE_KEYS).trim();
}

function normLocationCell(s: string): string {
  return s.trim().toLowerCase();
}

/** 与 FlowConfig.idc / .zone 比对；任一为空表示该维度不筛选 */
export function podMatchesLocationFilters(row: RecordRow, idcFilter: string, zoneFilter: string): boolean {
  const wantI = idcFilter.trim();
  const wantZ = zoneFilter.trim();
  if (!wantI && !wantZ) return true;
  if (wantI && normLocationCell(pickPodIdc(row)) !== normLocationCell(wantI)) return false;
  if (wantZ && normLocationCell(pickPodZone(row)) !== normLocationCell(wantZ)) return false;
  return true;
}

export function collectPodIdcZoneOptions(rows: RecordRow[]): { idcs: string[]; zones: string[] } {
  const idcSet = new Set<string>();
  const zoneSet = new Set<string>();
  for (const r of rows) {
    const i = pickPodIdc(r);
    const z = pickPodZone(r);
    if (i) idcSet.add(i);
    if (z) zoneSet.add(z);
  }
  return {
    idcs: [...idcSet].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    zones: [...zoneSet].sort((a, b) => a.localeCompare(b, 'zh-CN')),
  };
}

export function num(s: string): number {
  const n = parseFloat(String(s).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}
