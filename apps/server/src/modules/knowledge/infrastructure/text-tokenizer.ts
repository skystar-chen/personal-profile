import { Jieba } from '@node-rs/jieba';
import { dict } from '@node-rs/jieba/dict';

/**
 * 中文分词器：FTS5 索引与查询共用同一分词结果（cutForSearch），
 * 查询时逐 token 用双引号包裹以规避 FTS5 语法字符。
 */
export class TextTokenizer {
  private readonly jieba = Jieba.withDict(dict);

  tokenize(text: string): string {
    return this.rawTokens(text).join(' ');
  }

  /** 转为安全的 FTS5 MATCH 表达式；无 token 返回空字符串 */
  buildMatchQuery(text: string): string {
    const tokens = this.rawTokens(text);
    if (tokens.length === 0) {
      return '';
    }
    return tokens.map((token) => `"${token.replace(/"/g, '""')}"`).join(' OR ');
  }

  private rawTokens(text: string): string[] {
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (!cleaned) {
      return [];
    }
    const tokens = this.jieba.cutForSearch(cleaned, true);
    const seen = new Set<string>();
    const result: string[] = [];
    for (const token of tokens) {
      const value = token.trim();
      if (!value) {
        continue;
      }
      if (!seen.has(value)) {
        seen.add(value);
        result.push(value);
      }
    }
    return result;
  }
}
