import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  BingHtmlSearchProvider,
  decodeBingRedirectLink,
  parseBingResults,
} from './bing-html-search.provider';

const ENCODED_TARGET = Buffer.from('https://example.com/article?x=1').toString('base64url');

const BING_HTML = `
<html><body>
<ol id="b_results">
  <li class="b_algo">
    <h2><a href="https://www.bing.com/ck/a?!&&p=abc&u=a1${ENCODED_TARGET}&ntb=1">示例文章  标题</a></h2>
    <div class="b_caption"><p>这是第一段
      摘要</p></div>
  </li>
  <li class="b_algo">
    <h2><a href="https://docs.example.org/guide">官方文档</a></h2>
    <div class="b_caption"><p>第二段摘要</p></div>
  </li>
</ol>
</body></html>`;

describe('Bing HTML 检索提供方', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('解析 li.b_algo 的标题、跳转还原链接与摘要', () => {
    const results = parseBingResults(BING_HTML);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      title: '示例文章 标题',
      url: 'https://example.com/article?x=1',
      snippet: '这是第一段 摘要',
    });
    expect(results[1]).toEqual({
      title: '官方文档',
      url: 'https://docs.example.org/guide',
      snippet: '第二段摘要',
    });
  });

  it('还原 Bing /ck/a 跳转链接，普通链接保持不变', () => {
    const href = `https://www.bing.com/ck/a?!&&p=abc&u=a1${ENCODED_TARGET}&ntb=1`;
    expect(decodeBingRedirectLink(href)).toBe('https://example.com/article?x=1');
    expect(decodeBingRedirectLink('https://docs.example.org/guide')).toBe(
      'https://docs.example.org/guide'
    );
    expect(decodeBingRedirectLink('/search?q=abc')).toBe('https://www.bing.com/search?q=abc');
  });

  it('请求 Bing 搜索页并返回解析结果', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () => new Response(BING_HTML, { status: 200, headers: { 'Content-Type': 'text/html' } })
    );
    vi.stubGlobal('fetch', fetchMock);
    const provider = new BingHtmlSearchProvider();
    const results = await provider.search('今日 上海 天气', 3, new AbortController().signal);
    expect(results).toHaveLength(2);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(
      `https://www.bing.com/search?q=${encodeURIComponent('今日 上海 天气')}&setlang=zh-Hans&mkt=zh-CN&cc=CN&count=3`
    );
    expect(init?.method).toBe('GET');
    expect((init?.headers as Record<string, string>)['Accept-Language']).toBe('zh-CN,zh;q=0.9');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('零结果时抛出固定错误「未检索到可用结果」', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(
        async () => new Response('<html><body>no results</body></html>', { status: 200 })
      )
    );
    const provider = new BingHtmlSearchProvider();
    await expect(provider.search('不存在的内容', 5)).rejects.toThrow('未检索到可用结果');
  });

  it('非 2xx 响应抛出带状态码的固定错误', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => new Response('err', { status: 503 }))
    );
    const provider = new BingHtmlSearchProvider();
    await expect(provider.search('天气', 5)).rejects.toMatchObject({
      name: 'SearchRequestError',
      message: '联网搜索返回 HTTP 503',
      status: 503,
    });
  });
});
