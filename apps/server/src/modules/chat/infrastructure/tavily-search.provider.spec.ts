import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SearchProviderUnavailableError, SearchRequestError } from '../domain/web-search.models';

import { TavilySearchProvider } from './tavily-search.provider';

describe('Tavily Search API 提供方', () => {
  let savedKey: string | undefined;

  beforeEach(() => {
    savedKey = process.env.TAVILY_API_KEY;
    process.env.TAVILY_API_KEY = 'tvly-secret';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (savedKey === undefined) {
      delete process.env.TAVILY_API_KEY;
    } else {
      process.env.TAVILY_API_KEY = savedKey;
    }
  });

  it('按设计请求体调用 Tavily 并映射结果', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({
            results: [
              { title: '标题A', url: 'https://a.example.com', content: '摘要A' },
              { title: 123, url: 'https://b.example.com', content: null },
              { title: '无链接', url: '' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    vi.stubGlobal('fetch', fetchMock);
    const provider = new TavilySearchProvider();
    const results = await provider.search('上海天气', 3);
    expect(results).toEqual([
      { title: '标题A', url: 'https://a.example.com', snippet: '摘要A' },
      { title: '', url: 'https://b.example.com', snippet: '' },
    ]);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://api.tavily.com/search');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init?.body))).toEqual({
      api_key: 'tvly-secret',
      query: '上海天气',
      max_results: 3,
      search_depth: 'basic',
      include_answer: false,
      include_raw_content: false,
    });
  });

  it('缺少 TAVILY_API_KEY 时抛出不可用错误', async () => {
    delete process.env.TAVILY_API_KEY;
    const provider = new TavilySearchProvider();
    await expect(provider.search('天气', 5)).rejects.toBeInstanceOf(SearchProviderUnavailableError);
  });

  it('非 2xx 响应抛出带状态码错误，日志不输出密钥与查询词', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => new Response('boom', { status: 500 }))
    );
    const provider = new TavilySearchProvider();
    await expect(provider.search('敏感查询词', 5)).rejects.toBeInstanceOf(SearchRequestError);
    const logged = warn.mock.calls.flat().join(' ');
    expect(logged).toContain('500');
    expect(logged).not.toContain('tvly-secret');
    expect(logged).not.toContain('敏感查询词');
  });

  it('调用方取消时原样抛出取消错误且不记录失败日志', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => {
        throw new DOMException('Aborted', 'AbortError');
      })
    );
    const provider = new TavilySearchProvider();
    await expect(provider.search('天气', 5, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(warn).not.toHaveBeenCalled();
  });
});
