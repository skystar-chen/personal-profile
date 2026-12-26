import type { WikiCompileRunRecord } from '../domain/knowledge.models';

/** Wiki 脏数据判定：无脏数据时跳过编译，避免无意义的 LLM 调用 */
export function decideWikiCompile(dirtyCount: number): 'skip' | 'compile' {
  return dirtyCount <= 0 ? 'skip' : 'compile';
}

/** 计算本次编译范围起点：取最近成功或跳过运行的范围终点，旧记录回退到 watermark_after */
export function resolveWikiRangeStart(
  baseline: Pick<WikiCompileRunRecord, 'rangeEndAt' | 'watermarkAfter'> | null
): number {
  if (!baseline) {
    return 0;
  }
  return baseline.rangeEndAt > 0 ? baseline.rangeEndAt : baseline.watermarkAfter;
}

/** 乐观清除脏标记的条件判断：编译期间来源再次更新时不得清除 */
export function canClearWikiDirty(currentUpdatedAt: number, processedUpdatedAt: number): boolean {
  return currentUpdatedAt === processedUpdatedAt;
}

/** 计算 Wiki 编译水位：取本次处理来源的最大 updated_at，无来源返回 0 */
export function computeWatermark(updatedAtList: number[]): number {
  return updatedAtList.reduce((max, value) => (value > max ? value : max), 0);
}
