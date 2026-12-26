export interface RankedItem {
  id: string;
  rank: number;
}

export interface FusedItem {
  id: string;
  score: number;
}

export const RRF_K = 60;

/**
 * Reciprocal Rank Fusion：score = Σ 1 / (k + rank)，按分数降序、id 升序稳定排序。
 * 输入为两路（或更多路）有序 id 列表，rank 从 1 开始。
 */
export function rrfFuse(lists: string[][], k: number = RRF_K): FusedItem[] {
  const scores = new Map<string, number>();
  for (const list of lists) {
    const seen = new Set<string>();
    list.forEach((id, index) => {
      if (seen.has(id)) {
        return;
      }
      seen.add(id);
      const rank = index + 1;
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank));
    });
  }
  return [...scores.entries()]
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.id.localeCompare(b.id)));
}
