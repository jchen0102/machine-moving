import Papa from 'papaparse';
import type { RecordRow } from '../types';

export function parseCsvFile(file: File): Promise<RecordRow[]> {
  return new Promise((resolve, reject) => {
    Papa.parse<RecordRow>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => resolve(res.data as RecordRow[]),
      error: (err) => reject(err),
    });
  });
}

export function pick(row: RecordRow, keys: string[]): string {
  for (const k of keys) {
        if (row[k] !== undefined && row[k] !== '') return String(row[k]);
      }
  return '';
}

export function num(s: string): number {
  const n = parseFloat(String(s).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}
