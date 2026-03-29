/** 与 DataUploader 中 IndexedDB 键一致，供其他模块读取缓存原文 */
export const CSV_CACHE_KEYS = {
  hosts: 'csv.hosts.v1',
  pods: 'csv.pods.v1',
} as const;
