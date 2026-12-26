import { describe, expect, it } from 'vitest';

import { chunkText } from './chunker';

describe('chunkText', () => {
  it('空文本返回空数组', () => {
    expect(chunkText('   \n  ')).toEqual([]);
  });

  it('短文本返回单块', () => {
    expect(chunkText('陈星星是一名前端开发工程师。')).toEqual(['陈星星是一名前端开发工程师。']);
  });

  it('长文本按句末边界切块并保持相邻重叠约 80 字符', () => {
    const sentence = '这是一段用于测试文本切块边界与重叠逻辑的中文句子。';
    let text = '';
    while (text.length < 1500) {
      text += sentence;
    }
    const chunks = chunkText(text, { minLength: 400, maxLength: 700, overlap: 80 });
    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((chunk, index) => {
      expect(chunk.length).toBeLessThanOrEqual(700);
      if (index < chunks.length - 1) {
        expect(chunk.length).toBeGreaterThanOrEqual(400);
      }
    });
    for (let i = 1; i < chunks.length; i += 1) {
      const previous = chunks[i - 1]!;
      const current = chunks[i]!;
      expect(current.startsWith(previous.slice(-80))).toBe(true);
    }
    expect(chunks[chunks.length - 1]!.endsWith('。')).toBe(true);
  });

  it('无标点超长文本硬切且不丢内容', () => {
    const text = '甲'.repeat(1500);
    const chunks = chunkText(text, { minLength: 400, maxLength: 700, overlap: 80 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 700)).toBe(true);
    expect(chunks.join('').length).toBeGreaterThanOrEqual(1500);
  });
});
