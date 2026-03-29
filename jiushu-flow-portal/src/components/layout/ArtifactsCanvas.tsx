/**
 * 右侧动态画布区 - Artifacts Canvas
 * 40% 宽度，展示 Artifact 内容，带滑入动画
 */

import { useStore } from '../../store/useStore';
import type { Artifact } from '../../types';

/** Artifact 类型到展示组件的映射 */
const ARTIFACT_RENDERERS: Record<string, (data: unknown) => React.ReactNode> = {
  topology_graph: renderTopologyGraph,
  cost_model_table: renderCostModelTable,
  json_diff: renderJsonDiff,
};

/** Artifact 类型中文名 */
const ARTIFACT_TYPE_NAMES: Record<string, string> = {
  topology_graph: '拓扑图',
  cost_model_table: '成本模型',
  json_diff: '配置变更',
};

interface ArtifactsCanvasProps {
  /** 当前角色 */
  currentRole: 'user' | 'admin';
}

export function ArtifactsCanvas({ currentRole }: ArtifactsCanvasProps) {
  const { activeSessionId, getArtifactsBySession, activeArtifactId, setActiveArtifact } =
    useStore();

  // 获取当前会话的 Artifacts
  const artifacts = activeSessionId ? getArtifactsBySession(activeSessionId) : [];
  const activeArtifact = artifacts.find((a) => a.id === activeArtifactId);

  return (
    <section className="h-full w-full flex flex-col bg-zinc-900 border-l border-zinc-800">
      {/* 顶部 Header */}
      <header className="px-6 py-4 border-b border-zinc-800">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-white font-medium text-sm">动态画布</h2>
            <p className="text-zinc-500 text-xs mt-0.5">
              {activeArtifact
                ? ARTIFACT_TYPE_NAMES[activeArtifact.type] || activeArtifact.type
                : 'Artifact 展示区'}
            </p>
          </div>
          {artifacts.length > 0 && (
            <div className="text-xs text-zinc-500">
              {artifacts.length} 个画布
            </div>
          )}
        </div>
      </header>

      {/* 内容区 */}
      <div className="flex-1 overflow-hidden relative">
        {artifacts.length === 0 ? (
          /* 骨架屏 */
          <div className="h-full flex flex-col items-center justify-center text-zinc-500 p-6">
            <div className="text-5xl mb-4 opacity-30">📊</div>
            <div className="text-sm text-center">
              {activeSessionId
                ? '暂无画布数据\nAgent 将在这里展示分析结果'
                : '请先选择一个会话'}
            </div>

            {/* 骨架屏占位动画 */}
            {activeSessionId && (
              <div className="mt-8 w-full max-w-xs space-y-3">
                <SkeletonBox />
                <SkeletonBox height="h-32" />
                <SkeletonBox />
              </div>
            )}
          </div>
        ) : (
          <div className="h-full flex">
            {/* 缩略图列表 */}
            <div className="w-20 border-r border-zinc-800 overflow-y-auto py-2 space-y-2 px-2">
              {artifacts.map((artifact) => {
                const isActive = artifact.id === activeArtifactId;
                return (
                  <button
                    key={artifact.id}
                    onClick={() => setActiveArtifact(artifact.id)}
                    className={`w-full aspect-square rounded-lg flex flex-col items-center justify-center
                                text-xs transition-all duration-200 ${
                                  isActive
                                    ? 'bg-zinc-800 ring-1 ring-zinc-600'
                                    : 'bg-zinc-800/50 hover:bg-zinc-800'
                                }`}
                  >
                    <span className="text-lg mb-1">
                      {artifact.type === 'topology_graph' && '🕸️'}
                      {artifact.type === 'cost_model_table' && '📋'}
                      {artifact.type === 'json_diff' && '📄'}
                    </span>
                    <span className="text-zinc-400 text-[10px] leading-tight px-1 text-center">
                      {ARTIFACT_TYPE_NAMES[artifact.type] || artifact.type}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 展开的 Artifact 内容 */}
            <div className="flex-1 overflow-auto">
              {activeArtifact ? (
                <div className="p-4 animate-in slide-in-from-right-4 duration-300">
                  {renderArtifactContent(activeArtifact)}
                </div>
              ) : (
                <div className="h-full flex items-center justify-center text-zinc-500 text-sm">
                  选择一个画布查看详情
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/** 渲染 Artifact 内容 */
function renderArtifactContent(artifact: Artifact) {
  const renderer = ARTIFACT_RENDERERS[artifact.type];
  if (!renderer) {
    return (
      <div className="text-zinc-500 text-sm">
        未知类型: {artifact.type}
      </div>
    );
  }
  return <>{renderer(artifact.data)}</>;
}

/** 拓扑图渲染 */
function renderTopologyGraph(data: unknown) {
  const graphData = data as {
    nodes: Array<{ id: string; label: string; status: string }>;
    edges: Array<{ from: string; to: string }>;
  };

  return (
    <div className="bg-zinc-950 rounded-xl p-4">
      <div className="text-xs text-zinc-500 mb-4 font-medium uppercase tracking-wider">
        节点拓扑图
      </div>
      <div className="relative min-h-48">
        {/* 简化拓扑展示 */}
        <div className="flex flex-wrap gap-4 justify-center items-center">
          {graphData.nodes.map((node) => (
            <div
              key={node.id}
              className={`px-4 py-3 rounded-lg border-2 flex flex-col items-center min-w-[100px] ${
                node.status === 'warning'
                  ? 'border-amber-500/50 bg-amber-500/10'
                  : 'border-zinc-600 bg-zinc-800/50'
              }`}
            >
              <span className="text-xs text-zinc-400 mb-1">{node.id}</span>
              <span className="text-sm text-white font-medium">{node.label}</span>
            </div>
          ))}
        </div>
        {/* 边的简化展示 */}
        <div className="mt-4 flex justify-center gap-2">
          {graphData.edges.map((edge, i) => (
            <span key={i} className="text-xs text-zinc-500">
              {edge.from} → {edge.to}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 成本模型表格渲染 */
function renderCostModelTable(data: unknown) {
  const tableData = data as {
    headers: string[];
    rows: string[][];
  };

  return (
    <div className="bg-zinc-950 rounded-xl p-4">
      <div className="text-xs text-zinc-500 mb-4 font-medium uppercase tracking-wider">
        成本模型分析
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-700">
              {tableData.headers.map((header, i) => (
                <th
                  key={i}
                  className="px-3 py-2 text-left text-zinc-400 font-medium"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tableData.rows.map((row, i) => (
              <tr
                key={i}
                className="border-b border-zinc-800/50 hover:bg-zinc-800/20"
              >
                {row.map((cell, j) => (
                  <td key={j} className="px-3 py-2.5 text-zinc-300">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** JSON Diff 渲染 */
function renderJsonDiff(data: unknown) {
  const diffData = data as {
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    changedFields: string[];
  };

  return (
    <div className="bg-zinc-950 rounded-xl p-4">
      <div className="text-xs text-zinc-500 mb-4 font-medium uppercase tracking-wider">
        配置变更对比
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-zinc-800/30 rounded-lg p-3">
          <div className="text-xs text-red-400 mb-2 font-medium">变更前</div>
          <pre className="text-xs text-zinc-400 overflow-x-auto">
            {JSON.stringify(diffData.before, null, 2)}
          </pre>
        </div>
        <div className="bg-zinc-800/30 rounded-lg p-3">
          <div className="text-xs text-green-400 mb-2 font-medium">变更后</div>
          <pre className="text-xs text-zinc-400 overflow-x-auto">
            {JSON.stringify(diffData.after, null, 2)}
          </pre>
        </div>
      </div>
      <div className="mt-3 text-xs text-zinc-500">
        变更字段: {diffData.changedFields.join(', ')}
      </div>
    </div>
  );
}

/** 骨架屏占位组件 */
function SkeletonBox({ height = 'h-16' }: { height?: string }) {
  return (
    <div className={`${height} bg-zinc-800/30 rounded-lg animate-pulse`} />
  );
}
