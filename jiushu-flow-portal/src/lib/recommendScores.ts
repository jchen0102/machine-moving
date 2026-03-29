import { calculateScores } from '../hooks/useCalculateScores';
import type { FlowConfig, RecordRow, ScoredCandidate } from '../types/scheduler';

export type RecommendScoresBundle = {
  scores: ScoredCandidate[];
  /** 非空时表示在放宽条件后才有候选，便于对话与排障提示 */
  relaxedNote: string | null;
};

/**
 * 为「开始推荐」构建打分列表：先严格按工单口径，若无候选则放宽 GPU 型号（工单与 CSV Model 不一致时常见）。
 */
export function buildScoresForRecommend(
  hosts: RecordRow[],
  pods: RecordRow[],
  flow: FlowConfig,
): RecommendScoresBundle {
  if (!hosts.length) {
    return { scores: [], relaxedNote: null };
  }

  const strict = calculateScores(hosts, pods, flow);
  if (strict.length > 0) {
    return { scores: strict, relaxedNote: null };
  }

  const gw = flow.gpuType?.trim();
  if (gw) {
    const noGpu = calculateScores(hosts, pods, { ...flow, gpuType: '' });
    if (noGpu.length > 0) {
      return {
        scores: noGpu,
        relaxedNote:
          '按工单 GPU 型号未匹配到任何节点；已暂时放宽型号筛选后重算。请核对节点清单中的型号/卡类型列与工单是否一致。',
      };
    }
  }

  return {
    scores: [],
    relaxedNote:
      '环境快照已接入，但在当前「流转方向 + 池标签（serving/train）」下仍无候选。请检查宿主机池标签与工单方向是否一致，或容器所在宿主机 IP 是否与清单对齐。',
  };
}
