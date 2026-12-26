import { describe, expect, it } from 'vitest';

import { parseRangeHeader } from './range';

describe('parseRangeHeader', () => {
  it('无 Range 返回 null', () => {
    expect(parseRangeHeader(undefined, 1000)).toBeNull();
    expect(parseRangeHeader('items=0-10', 1000)).toBeNull();
  });

  it('解析 bytes=start-end 并截断到文件末尾', () => {
    expect(parseRangeHeader('bytes=0-1023', 1000)).toEqual({ start: 0, end: 999 });
    expect(parseRangeHeader('bytes=100-199', 1000)).toEqual({ start: 100, end: 199 });
  });

  it('解析 bytes=start- 与 bytes=-suffix', () => {
    expect(parseRangeHeader('bytes=500-', 1000)).toEqual({ start: 500, end: 999 });
    expect(parseRangeHeader('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
  });

  it('越界与倒置范围返回 invalid', () => {
    expect(parseRangeHeader('bytes=1000-', 1000)).toBe('invalid');
    expect(parseRangeHeader('bytes=200-100', 1000)).toBe('invalid');
    expect(parseRangeHeader('bytes=-0', 1000)).toBe('invalid');
    expect(parseRangeHeader('bytes=0-0', 0)).toBe('invalid');
  });
});
