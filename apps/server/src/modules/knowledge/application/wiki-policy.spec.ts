import { describe, expect, it } from 'vitest';

import {
  canClearWikiDirty,
  computeWatermark,
  decideWikiCompile,
  resolveWikiRangeStart,
} from './wiki-policy';

describe('wiki-policy', () => {
  it('无脏数据时跳过编译', () => {
    expect(decideWikiCompile(0)).toBe('skip');
    expect(decideWikiCompile(-1)).toBe('skip');
  });

  it('存在脏数据时进入编译', () => {
    expect(decideWikiCompile(1)).toBe('compile');
    expect(decideWikiCompile(12)).toBe('compile');
  });

  it('编译期间来源被更新则不清除脏标记', () => {
    expect(canClearWikiDirty(100, 100)).toBe(true);
    expect(canClearWikiDirty(101, 100)).toBe(false);
  });

  it('水位取本次处理来源的最大 updated_at', () => {
    expect(computeWatermark([100, 300, 200])).toBe(300);
    expect(computeWatermark([])).toBe(0);
  });

  it('无历史基准时编译起点为 0', () => {
    expect(resolveWikiRangeStart(null)).toBe(0);
  });

  it('成功或跳过基准取 rangeEndAt 作为下次编译起点', () => {
    expect(
      resolveWikiRangeStart({ rangeEndAt: 1804875180000, watermarkAfter: 1799000000000 })
    ).toBe(1804875180000);
    expect(
      resolveWikiRangeStart({ rangeEndAt: 1811480000000, watermarkAfter: 1804875180000 })
    ).toBe(1811480000000);
  });

  it('旧记录 rangeEndAt 为 0 时回退 watermarkAfter', () => {
    expect(resolveWikiRangeStart({ rangeEndAt: 0, watermarkAfter: 1798360380000 })).toBe(
      1798360380000
    );
    expect(resolveWikiRangeStart({ rangeEndAt: 0, watermarkAfter: 0 })).toBe(0);
  });
});
