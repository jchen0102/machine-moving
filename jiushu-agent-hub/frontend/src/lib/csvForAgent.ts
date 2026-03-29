import Papa from 'papaparse';
import type { RecordRow } from '@/types';
import { CSV_CACHE_KEYS } from '@/lib/csvCacheKeys';
import { idbGet } from '@/lib/idb';

type CachedCsv = { name: string; text: string; at: number };

/**
 * 供「Agent 直读双表」调用后端：优先用 IndexedDB 中的 CSV 原文（保留列顺序），否则从行数据反序列化。
 */
export async function getCsvTextsForAgent(
  hosts: RecordRow[],
  pods: RecordRow[],
): Promise<{ hostsCsv: string; podsCsv: string }> {
  const [ch, cp] = await Promise.all([
    idbGet<CachedCsv>(CSV_CACHE_KEYS.hosts),
    idbGet<CachedCsv>(CSV_CACHE_KEYS.pods),
  ]);
  const hostsCsv = ch?.text?.trim() ? ch.text : hosts.length ? Papa.unparse(hosts) : '';
  const podsCsv = cp?.text?.trim() ? cp.text : pods.length ? Papa.unparse(pods) : '';
  return { hostsCsv, podsCsv };
}
