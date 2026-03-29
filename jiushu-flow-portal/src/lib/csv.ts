import Papa from 'papaparse';
import type { RecordRow } from '../types/scheduler';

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

export const HOST_INVENTORY_HOST_IP_KEYS = [
  '宿主机IP', '宿主机ip', 'node', 'Node',
  '物理机IP', '物理机ip', '节点IP', '节点ip',
  '主机IP', '主机ip', '机器IP', '机器ip', 'HostIP', 'host_ip',
];

export function pickInventoryHostIp(row: RecordRow): string | null {
  const v = pick(row, HOST_INVENTORY_HOST_IP_KEYS).trim();
  return v || null;
}

export const HOST_INVENTORY_GPU_MODEL_KEYS = [
  'Model', 'model', 'GPU型号', 'gpu型号', '卡类型', 'GPU类型', 'gpu_type',
];

export function pickInventoryGpuModel(row: RecordRow): string {
  return pick(row, HOST_INVENTORY_GPU_MODEL_KEYS).trim();
}

export const POD_HOST_BIND_KEYS = [
  '宿主机IP', '宿主机ip', '物理机IP', '物理机ip',
  '节点IP', '节点ip', '主机IP', '主机ip', '机器IP', '机器ip', 'HostIP',
];

export function pickPodHostIp(row: RecordRow): string {
  return pick(row, POD_HOST_BIND_KEYS);
}

export const POD_IDC_KEYS = ['机房', 'IDC', 'idc', '数据中心', 'data_center', 'DataCenter', 'dc', 'DC'];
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
