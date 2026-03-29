import { useEffect, useMemo, useRef, useState } from 'react';
import { Database, RefreshCcw, Trash2, Upload } from 'lucide-react';
import Papa from 'papaparse';
import type { RecordRow } from '@/types';
import { SAMPLE_HOST_CSV, SAMPLE_POD_CSV } from '@/samples';
import { parseCsvText } from '@/lib/csv';
import { CSV_CACHE_KEYS } from '@/lib/csvCacheKeys';
import { idbDel, idbGet, idbSet } from '@/lib/idb';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

type Props = {
  /** 与当前流转配置台数对齐，用于文案提示 */
  recommendTopK: number;
  hosts: RecordRow[];
  pods: RecordRow[];
  highlightMissing?: boolean;
  onHosts: (rows: RecordRow[]) => void;
  onPods: (rows: RecordRow[]) => void;
};

type CachedCsv = { name: string; text: string; at: number };
const HOSTS_KEY = CSV_CACHE_KEYS.hosts;
const PODS_KEY = CSV_CACHE_KEYS.pods;

export function DataUploader({ recommendTopK, hosts, pods, highlightMissing = false, onHosts, onPods }: Props) {
  const hRef = useRef<HTMLInputElement>(null);
  const pRef = useRef<HTMLInputElement>(null);
  const [cacheErr, setCacheErr] = useState<string | null>(null);
  const [cacheInfo, setCacheInfo] = useState<{ hosts?: CachedCsv; pods?: CachedCsv } | null>(null);
  const [restoring, setRestoring] = useState(false);

  const loadSamples = async () => {
    const [h, p] = await Promise.all([parseCsvText(SAMPLE_HOST_CSV), parseCsvText(SAMPLE_POD_CSV)]);
    onHosts(h);
    onPods(p);
    setCacheErr(null);
    try {
      await Promise.all([
        idbSet(HOSTS_KEY, { name: 'SAMPLE_HOST_CSV', text: SAMPLE_HOST_CSV, at: Date.now() } satisfies CachedCsv),
        idbSet(PODS_KEY, { name: 'SAMPLE_POD_CSV', text: SAMPLE_POD_CSV, at: Date.now() } satisfies CachedCsv),
      ]);
      setCacheInfo({
        hosts: { name: 'SAMPLE_HOST_CSV', text: '', at: Date.now() },
        pods: { name: 'SAMPLE_POD_CSV', text: '', at: Date.now() },
      });
    } catch (e) {
      setCacheErr(e instanceof Error ? e.message : '本地缓存写入失败');
    }
  };

  const canRestore = useMemo(() => hosts.length === 0 || pods.length === 0, [hosts.length, pods.length]);

  const restoreFromCache = async () => {
    setRestoring(true);
    setCacheErr(null);
    try {
      const [ch, cp] = await Promise.all([idbGet<CachedCsv>(HOSTS_KEY), idbGet<CachedCsv>(PODS_KEY)]);
      setCacheInfo({ hosts: ch ?? undefined, pods: cp ?? undefined });
      if (hosts.length === 0 && ch?.text) onHosts(await parseCsvText(ch.text));
      if (pods.length === 0 && cp?.text) onPods(await parseCsvText(cp.text));
    } catch (e) {
      setCacheErr(e instanceof Error ? e.message : '本地缓存恢复失败');
    } finally {
      setRestoring(false);
    }
  };

  const clearCache = async () => {
    setCacheErr(null);
    try {
      await Promise.all([idbDel(HOSTS_KEY), idbDel(PODS_KEY)]);
      setCacheInfo(null);
    } catch (e) {
      setCacheErr(e instanceof Error ? e.message : '清除本地缓存失败');
    }
  };

  useEffect(() => {
    if (!canRestore) return;
    void restoreFromCache();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Card className={highlightMissing ? 'border-amber-400 shadow-[0_0_0_2px_rgba(251,191,36,0.2)]' : ''}>
      <CardHeader className="border-b border-border bg-muted/30">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-primary" />
            <CardTitle className="text-sm">① 环境快照接入</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" variant="outline" size="sm" onClick={() => void loadSamples()}>
              加载内置样例
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={restoring}
              onClick={() => void restoreFromCache()}
              title="恢复上次缓存"
            >
              <RefreshCcw className="mr-1.5 h-3.5 w-3.5" />
              恢复
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => void clearCache()} title="清除本地缓存">
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              清除
            </Button>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground pt-1">
          同步最新宿主机状态与工作负载分布后，可在左侧 Copilot 描述需求；系统展示至多 {recommendTopK} 条推荐候选（本地演示，非生产实时源）。
        </p>
        {cacheErr && <p className="mt-2 text-[11px] text-destructive">{cacheErr}</p>}
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center gap-1 text-[11px] text-muted-foreground">
            <Upload className="h-3 w-3" /> 同步最新宿主机状态（CSV）
          </div>
          <div
            role="button"
            tabIndex={0}
            onClick={() => hRef.current?.click()}
            onKeyDown={(e) => e.key === 'Enter' && hRef.current?.click()}
            className="cursor-pointer rounded-md border border-dashed border-border bg-card px-3 py-8 text-center text-[11px] text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/[0.03]"
          >
            {hosts.length ? `已导入 ${hosts.length} 行` : '点击上传'}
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
                complete: async (res) => {
                  onHosts(res.data as RecordRow[]);
                  try {
                    const text = await f.text();
                    await idbSet(HOSTS_KEY, { name: f.name, text, at: Date.now() } satisfies CachedCsv);
                    setCacheInfo((prev) => ({ hosts: { name: f.name, text: '', at: Date.now() }, pods: prev?.pods }));
                  } catch (err) {
                    setCacheErr(err instanceof Error ? err.message : '本地缓存写入失败');
                  }
                },
              });
            }}
          />
        </div>
        <div>
          <div className="mb-1 flex items-center gap-1 text-[11px] text-muted-foreground">
            <Upload className="h-3 w-3" /> 同步最新容器分布（CSV）
          </div>
          <div
            role="button"
            tabIndex={0}
            onClick={() => pRef.current?.click()}
            onKeyDown={(e) => e.key === 'Enter' && pRef.current?.click()}
            className="cursor-pointer rounded-md border border-dashed border-border bg-card px-3 py-8 text-center text-[11px] text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/[0.03]"
          >
            {pods.length ? `已导入 ${pods.length} 行` : '点击上传'}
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
                complete: async (res) => {
                  onPods(res.data as RecordRow[]);
                  try {
                    const text = await f.text();
                    await idbSet(PODS_KEY, { name: f.name, text, at: Date.now() } satisfies CachedCsv);
                    setCacheInfo((prev) => ({ hosts: prev?.hosts, pods: { name: f.name, text: '', at: Date.now() } }));
                  } catch (err) {
                    setCacheErr(err instanceof Error ? err.message : '本地缓存写入失败');
                  }
                },
              });
            }}
          />
        </div>
      </CardContent>
    </Card>
  );
}
