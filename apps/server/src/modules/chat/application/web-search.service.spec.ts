import { describe, expect, it, vi } from 'vitest';

import {
  SearchProviderUnavailableError,
  SearchRequestError,
  type WebSearchProvider,
  type WebSearchResult,
} from '../domain/web-search.models';

import { WebSearchService, sanitizeWebSearchResults } from './web-search.service';

function createProvider(
  name: WebSearchProvider['name'],
  search: WebSearchProvider['search']
): WebSearchProvider {
  return { name, search };
}

describe('搜索结果清洗', () => {
  it('过滤非 http/https 链接、按 URL 去重、截断标题与摘要并限制最多 5 条', () => {
    const longTitle = '标'.repeat(260);
    const longSnippet = '摘'.repeat(620);
    const raw: WebSearchResult[] = [
      { title: longTitle, url: 'https://a.example.com/x', snippet: longSnippet },
      { title: '非法协议', url: 'javascript:alert(1)', snippet: 'x' },
      { title: '重复链接', url: 'https://a.example.com/x', snippet: 'dup' },
      { title: 'B', url: 'http://b.example.com/', snippet: 'b' },
      { title: 'C', url: 'https://c.example.com/', snippet: 'c' },
      { title: 'D', url: 'https://d.example.com/', snippet: 'd' },
      { title: 'E', url: 'https://e.example.com/', snippet: 'e' },
      { title: 'F', url: 'https://f.example.com/', snippet: 'f' },
    ];
    const cleaned = sanitizeWebSearchResults(raw, 10);
    expect(cleaned).toHaveLength(5);
    expect(cleaned[0]?.title).toHaveLength(200);
    expect(cleaned[0]?.snippet).toHaveLength(500);
    expect(cleaned.some((item) => item.url.startsWith('javascript:'))).toBe(false);
    expect(cleaned.filter((item) => item.url === 'https://a.example.com/x')).toHaveLength(1);
    expect(cleaned[1]?.url).toBe('http://b.example.com/');
  });

  it('条数下限收敛为 1、上限收敛为 5', () => {
    const raw: WebSearchResult[] = Array.from({ length: 8 }, (_, index) => ({
      title: `t${index}`,
      url: `https://example.com/${index}`,
      snippet: 's',
    }));
    expect(sanitizeWebSearchResults(raw, 0)).toHaveLength(1);
    expect(sanitizeWebSearchResults(raw, -3)).toHaveLength(1);
    expect(sanitizeWebSearchResults(raw, 20)).toHaveLength(5);
  });
});

describe('WebSearchService', () => {
  it('未配置提供方时 isEnabled 为 false 且搜索抛出不可用错误', async () => {
    const service = new WebSearchService(null);
    expect(service.isEnabled()).toBe(false);
    expect(service.providerName).toBe('off');
    await expect(service.search('天气', 5)).rejects.toBeInstanceOf(SearchProviderUnavailableError);
  });

  it('按提供方名称暴露状态并把越界条数收敛后传给提供方', async () => {
    const search = vi.fn<WebSearchProvider['search']>(async (_query, maxResults) =>
      Array.from({ length: maxResults }, (_, index) => ({
        title: `t${index}`,
        url: `https://example.com/${index}`,
        snippet: 's',
      }))
    );
    const service = new WebSearchService(createProvider('tavily', search));
    expect(service.isEnabled()).toBe(true);
    expect(service.providerName).toBe('tavily');

    const results = await service.search('天气', 20);
    expect(search).toHaveBeenLastCalledWith('天气', 5, undefined);
    expect(results).toHaveLength(5);

    await service.search('天气', 0);
    expect(search).toHaveBeenLastCalledWith('天气', 1, undefined);
  });

  it('提供方抛出未知错误时包装为固定文案的 SearchRequestError', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const service = new WebSearchService(
      createProvider('bing', async () => {
        throw new Error('internal socket 10.0.0.1 failed');
      })
    );
    await expect(service.search('天气', 5)).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof SearchRequestError &&
        error.message === '联网搜索暂时不可用' &&
        !error.message.includes('10.0.0.1')
    );
    expect(warn.mock.calls.flat().join(' ')).not.toContain('天气');
    warn.mockRestore();
  });

  it('提供方抛出固定错误时原样透传', async () => {
    const service = new WebSearchService(
      createProvider('bing', async () => {
        throw new SearchRequestError('未检索到可用结果');
      })
    );
    await expect(service.search('天气', 5)).rejects.toThrow('未检索到可用结果');
  });
});
