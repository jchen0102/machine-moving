/**
 * CSV 文件上传组件
 * 支持上传宿主机表和容器表
 */

import { useState, useRef } from 'react';
import { parseHostCSV, parseContainerCSV, type HostRow, type ContainerRow } from '../services/csvAnalyzer';

interface CsvUploaderProps {
  onDataLoaded: (hosts: HostRow[], containers: ContainerRow[]) => void;
  disabled?: boolean;
}

export function CsvUploader({ onDataLoaded, disabled }: CsvUploaderProps) {
  const [hostFile, setHostFile] = useState<File | null>(null);
  const [containerFile, setContainerFile] = useState<File | null>(null);
  const [hostData, setHostData] = useState<HostRow[] | null>(null);
  const [containerData, setContainerData] = useState<ContainerRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hostInputRef = useRef<HTMLInputElement>(null);
  const containerInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: 'host' | 'container'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();

      if (type === 'host') {
        setHostFile(file);
        const data = parseHostCSV(text);
        setHostData(data);
      } else {
        setContainerFile(file);
        const data = parseContainerCSV(text);
        setContainerData(data);
      }

      setError(null);
    } catch (err) {
      setError(`解析 ${type === 'host' ? '宿主机' : '容器'} CSV 失败: ${err}`);
    }
  };

  const handleConfirm = () => {
    if (!hostData || !containerData) {
      setError('请同时上传两个 CSV 文件');
      return;
    }
    onDataLoaded(hostData, containerData);
  };

  const isReady = hostData && containerData && hostData.length > 0 && containerData.length > 0;

  return (
    <div className="w-full max-w-lg mx-auto p-6 bg-zinc-900/80 backdrop-blur-md rounded-2xl ring-1 ring-zinc-700">
      <div className="flex items-center gap-3 mb-6">
        <span className="text-2xl">📁</span>
        <div>
          <h3 className="text-white font-medium">上传集群数据</h3>
          <p className="text-zinc-500 text-xs">请上传宿主机表和容器占用表</p>
        </div>
      </div>

      <div className="space-y-4">
        {/* 宿主机 CSV */}
        <div
          className={`p-4 rounded-xl border-2 border-dashed transition-colors ${
            hostFile
              ? 'border-green-500/50 bg-green-500/5'
              : 'border-zinc-700 hover:border-zinc-600'
          }`}
        >
          <input
            ref={hostInputRef}
            type="file"
            accept=".csv"
            onChange={(e) => handleFileSelect(e, 'host')}
            disabled={disabled}
            className="hidden"
          />
          <button
            onClick={() => hostInputRef.current?.click()}
            disabled={disabled}
            className="w-full flex items-center gap-3"
          >
            <span className="text-xl">🖥️</span>
            <div className="flex-1 text-left">
              <div className={`text-sm ${hostFile ? 'text-green-400' : 'text-zinc-300'}`}>
                {hostFile ? hostFile.name : '点击上传宿主机占用表 CSV'}
              </div>
              <div className="text-xs text-zinc-500">
                {hostData ? `${hostData.length} 条记录` : 'IP、总卡数、已用卡数、GPU型号、标签等'}
              </div>
            </div>
            {hostData && <span className="text-green-500">✓</span>}
          </button>
        </div>

        {/* 容器 CSV */}
        <div
          className={`p-4 rounded-xl border-2 border-dashed transition-colors ${
            containerFile
              ? 'border-green-500/50 bg-green-500/5'
              : 'border-zinc-700 hover:border-zinc-600'
          }`}
        >
          <input
            ref={containerInputRef}
            type="file"
            accept=".csv"
            onChange={(e) => handleFileSelect(e, 'container')}
            disabled={disabled}
            className="hidden"
          />
          <button
            onClick={() => containerInputRef.current?.click()}
            disabled={disabled}
            className="w-full flex items-center gap-3"
          >
            <span className="text-xl">📦</span>
            <div className="flex-1 text-left">
              <div className={`text-sm ${containerFile ? 'text-green-400' : 'text-zinc-300'}`}>
                {containerFile ? containerFile.name : '点击上传容器占用表 CSV'}
              </div>
              <div className="text-xs text-zinc-500">
                {containerData ? `${containerData.length} 条记录` : '宿主机IP、容器名、OWNER、部门、GPU数、状态等'}
              </div>
            </div>
            {containerData && <span className="text-green-500">✓</span>}
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      <button
        onClick={handleConfirm}
        disabled={!isReady || disabled}
        className={`w-full mt-6 py-3 rounded-xl font-medium transition-all ${
          isReady && !disabled
            ? 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20'
            : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
        }`}
      >
        {isReady ? `开始分析 (${hostData?.length} 主机 + ${containerData?.length} 容器)` : '等待上传文件...'}
      </button>
    </div>
  );
}
