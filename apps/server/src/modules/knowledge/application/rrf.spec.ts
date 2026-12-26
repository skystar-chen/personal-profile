import { describe, expect, it } from 'vitest';

import { RRF_K, rrfFuse } from './rrf';

describe('rrfFuse', () => {
  it('单路命中按排名降序', () => {
    const result = rrfFuse([['a', 'b', 'c']]);
    expect(result.map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(result[0]!.score).toBeCloseTo(1 / (RRF_K + 1));
  });

  it('双路命中的切片分数累加并按总分排序', () => {
    const result = rrfFuse([
      ['a', 'b', 'c'],
      ['c', 'a', 'd'],
    ]);
    const scores = Object.fromEntries(result.map((item) => [item.id, item.score]));
    expect(scores.c).toBeCloseTo(1 / (RRF_K + 3) + 1 / (RRF_K + 1));
    expect(scores.a).toBeCloseTo(1 / (RRF_K + 1) + 1 / (RRF_K + 2));
    expect(result.map((item) => item.id)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('同分按 id 升序稳定排序', () => {
    const result = rrfFuse([['b'], ['a']]);
    expect(result.map((item) => item.id)).toEqual(['a', 'b']);
    expect(result[0]!.score).toBe(result[1]!.score);
  });

  it('固定 k=60 且输入重复 id 只计一次', () => {
    const result = rrfFuse([['a', 'a', 'b']], 60);
    expect(result.find((item) => item.id === 'a')!.score).toBeCloseTo(1 / 61);
    expect(result.find((item) => item.id === 'b')!.score).toBeCloseTo(1 / 62);
  });
});
