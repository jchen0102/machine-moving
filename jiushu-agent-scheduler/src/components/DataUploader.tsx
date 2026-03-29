import { useRef } from 'react';
import { Database, Upload } from 'lucide-react';
import Papa from 'papaparse';
import type { RecordRow } from '../types';
import { SAMPLE_HOST_CSV, SAMPLE_POD_CSV } from '../samples';

type Props = {
  hosts: RecordRow[];
  pods: RecordRow[];
  onHosts: (rows: RecordRow[]) => void;
  onPods: (rows: RecordRow[]) => void;
  onLoadSamples: () => void;
};

function parseText(csv: string): Promise<RecordRow[]> {
  return new Promise((resolve, reject) => {
    Papa.parse<RecordRow>(csv, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => resolve(res.data as RecordRow[]),
      error: reject,
    });
  });
}

export function DataUploader({ hosts, pods, onHosts, onPods, onLoadSamples }: Props) {
  const hRef = useRef<HTMLInputElement>(null);
  const pRef = useRef<HTMLInputElement>(null);

  const loadSamples = async () => {
    const [h, p] = await Promise.all([parseText(SAMPLE_HOST_CSV), parseText(SAMPLE_POD_CSV)]);
    onHosts(h);
    onPods(p);
    onLoadSamples();
  };

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-zinc-200">数据接入 · CSV</h3>
        </div>
        <button
          type="button"
          onClick={() => void loadSamples()}
          className="text-[11px] px-2 py-1 rounded-md border border-zinc-700 text-zinc-400 hover:text-cyan-300 hover:border-cyan-500/40"
        >
          加载内置样例
        </button>
      </div>
      <p className="text-[11px] text-zinc-500 leading-relaxed">
        节点表需含：<span className="text-zinc-400">宿主机IP、总卡数、卡类型</span>；Pod 表需含：
        <span className="text-zinc-400">宿主机IP、应用名称、部门、GPU、状态</span>。已用卡数<strong className="text-rose-400">不参与</strong>
        打分——真实占用仅由 Pod 聚合（Double-Commit）。
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="flex flex-col gap-2 cursor-pointer group">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Upload className="w-3.5 h-3.5 group-hover:text-cyan-400 transition" />
            节点表 CSV
          </div>
          <div className="rounded-lg border border-dashed border-zinc-700 group-hover:border-cyan-500/50 bg-black/40 px-3 py-6 text-center text-[11px] text-zinc-500">
            {hosts.length ? `已解析 ${hosts.length} 行` : '点击或拖拽上传'}
          </div>
          <input
            ref={hRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              Papa.parse<RecordRow>(f, {
                header: true,
                skipEmptyLines: true,
                complete: (res) => onHosts(res.data as RecordRow[]),
              });
            }}
          />
          <button
            type="button"
            onClick={() => hRef.current?.click()}
            className="text-[10px] text-cyan-500/80 hover:text-cyan-300"
          >
            选择文件
          </button>
        </label>
        <label className="flex flex-col gap-2 cursor-pointer group">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Upload className="w-3.5 h-3.5 group-hover:text-emerald-400 transition" />
            Pod 表 CSV
          </div>
          <div className="rounded-lg border border-dashed border-zinc-700 group-hover:border-emerald-500/50 bg-black/40 px-3 py-6 text-center text-[11px] text-zinc-500">
            {pods.length ? `已解析 ${pods.length} 行` : '点击或拖拽上传'}
          </div>
          <input
            ref={pRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              Papa.parse<RecordRow>(f, {
                header: true,
                skipEmptyLines: true,
                complete: (res) => onPods(res.data as RecordRow[]),
              });
            }}
          />
          <button
            type="button"
            onClick={() => pRef.current?.click()}
            className="text-[10px] text-emerald-500/80 hover:text-emerald-300"
          >
            选择文件
          </button>
        </label>
      </div>
    </div>
  );
}
