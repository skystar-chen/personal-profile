import { describe, expect, it, vi } from 'vitest';

import { SafeLinkFetcher } from '../../knowledge/infrastructure/safe-link-fetcher';
import { SearchRequestError, type WebSearchProvider } from '../domain/web-search.models';

import { WebSearchService } from './web-search.service';
import { WebToolsService, describeToolCall, formatToolResult } from './web-tools.service';

import type { LlmToolCall } from '../infrastructure/deepseek.client';

function createSearchService(searchImpl?: WebSearchProvider['search']): {
  service: WebSearchService;
  search: ReturnType<typeof vi.fn<WebSearchProvider['search']>>;
} {
  const search = vi.fn<WebSearchProvider['search']>(
    searchImpl ??
      (async (_query, maxResults) =>
        Array.from({ length: maxResults }, (_, index) => ({
          title: `t${index}`,
          url: `https://example.com/${index}`,
          snippet: 's',
        })))
  );
  const provider: WebSearchProvider = { name: 'bing', search };
  return { service: new WebSearchService(provider), search };
}

function createFakeFetcher(
  impl: (url: string) => Promise<{ finalUrl: string; title: string; text: string }>
): { fetcher: SafeLinkFetcher; fetchMock: ReturnType<typeof vi.fn> } {
  const fetchMock = vi.fn(impl);
  return {
    fetcher: { fetchPublicHtml: fetchMock } as unknown as SafeLinkFetcher,
    fetchMock,
  };
}

function makeCall(name: string, args: unknown): LlmToolCall {
  return { id: 'call_1', name, arguments: JSON.stringify(args) };
}

function parseOutcome(content: string): Record<string, unknown> {
  const lines = content.split('\n');
  return JSON.parse(lines[1] ?? '{}') as Record<string, unknown>;
}

const signal = new AbortController().signal;

describe('WebToolsService 工具定义', () => {
  it('联网启用时提供 web_search 与 fetch_url 两个工具', () => {
    const { service } = createSearchService();
    const { fetcher } = createFakeFetcher(async () => ({ finalUrl: '', title: '', text: '' }));
    const tools = new WebToolsService(service, fetcher);
    expect(tools.isEnabled()).toBe(true);
    const definitions = tools.definitions();
    expect(definitions.map((item) => item.function.name)).toEqual(['web_search', 'fetch_url']);
  });

  it('联网关闭时不提供任何工具', () => {
    const { fetcher } = createFakeFetcher(async () => ({ finalUrl: '', title: '', text: '' }));
    const tools = new WebToolsService(new WebSearchService(null), fetcher);
    expect(tools.isEnabled()).toBe(false);
    expect(tools.definitions()).toEqual([]);
  });
});

describe('WebToolsService web_search', () => {
  it('query 长度校验：为空或超过 200 字符返回 invalid_arguments 且不请求提供方', async () => {
    const { service, search } = createSearchService();
    const { fetcher } = createFakeFetcher(async () => ({ finalUrl: '', title: '', text: '' }));
    const tools = new WebToolsService(service, fetcher);

    const empty = await tools.execute(makeCall('web_search', { query: '   ' }), signal);
    expect(empty.ok).toBe(false);
    expect(parseOutcome(empty.content)).toMatchObject({
      ok: false,
      error: { code: 'invalid_arguments' },
    });

    const tooLong = await tools.execute(
      makeCall('web_search', { query: '甲'.repeat(201) }),
      signal
    );
    expect(tooLong.ok).toBe(false);
    expect(parseOutcome(tooLong.content)).toMatchObject({
      ok: false,
      error: { code: 'invalid_arguments' },
    });
    expect(search).not.toHaveBeenCalled();
  });

  it('max_results 越界收敛到 1 至 5', async () => {
    const { service, search } = createSearchService();
    const { fetcher } = createFakeFetcher(async () => ({ finalUrl: '', title: '', text: '' }));
    const tools = new WebToolsService(service, fetcher);

    const over = await tools.execute(
      makeCall('web_search', { query: '上海天气', max_results: 20 }),
      signal
    );
    expect(over.ok).toBe(true);
    expect(search).toHaveBeenLastCalledWith('上海天气', 5, signal);
    expect((parseOutcome(over.content).data as { results: unknown[] }).results).toHaveLength(5);

    await tools.execute(makeCall('web_search', { query: '上海天气', max_results: -2 }), signal);
    expect(search).toHaveBeenLastCalledWith('上海天气', 1, signal);
  });

  it('提供方失败返回结构化错误且不抛出异常', async () => {
    const { service } = createSearchService(async () => {
      throw new SearchRequestError('联网搜索超时');
    });
    const { fetcher } = createFakeFetcher(async () => ({ finalUrl: '', title: '', text: '' }));
    const tools = new WebToolsService(service, fetcher);
    const outcome = await tools.execute(makeCall('web_search', { query: '天气' }), signal);
    expect(outcome.ok).toBe(false);
    expect(parseOutcome(outcome.content)).toEqual({
      ok: false,
      error: { code: 'search_unavailable', message: '联网搜索超时' },
    });
  });

  it('工具结果带不可信外部数据标记的 JSON 文本', async () => {
    const { service } = createSearchService();
    const { fetcher } = createFakeFetcher(async () => ({ finalUrl: '', title: '', text: '' }));
    const tools = new WebToolsService(service, fetcher);
    const outcome = await tools.execute(makeCall('web_search', { query: '天气' }), signal);
    expect(outcome.content).toContain('不可信');
    expect(outcome.content.endsWith('【外部数据结束】')).toBe(true);
    expect(formatToolResult({ ok: true, data: {} })).toContain('不可信');
  });
});

describe('WebToolsService fetch_url 与参数校验', () => {
  it('未知工具名不执行外部请求并回传错误', async () => {
    const { fetcher, fetchMock } = createFakeFetcher(async () => ({
      finalUrl: '',
      title: '',
      text: '',
    }));
    const { service } = createSearchService();
    const tools = new WebToolsService(service, fetcher);
    const outcome = await tools.execute(
      { id: 'c1', name: 'unknown_tool', arguments: '{}' },
      signal
    );
    expect(outcome.ok).toBe(false);
    expect(parseOutcome(outcome.content)).toMatchObject({
      ok: false,
      error: { code: 'unknown_tool' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('无法解析的 JSON 参数返回 invalid_arguments', async () => {
    const { fetcher } = createFakeFetcher(async () => ({ finalUrl: '', title: '', text: '' }));
    const { service } = createSearchService();
    const tools = new WebToolsService(service, fetcher);
    const outcome = await tools.execute(
      { id: 'c1', name: 'web_search', arguments: '{not-json' },
      signal
    );
    expect(outcome.ok).toBe(false);
    expect(parseOutcome(outcome.content)).toMatchObject({
      ok: false,
      error: { code: 'invalid_arguments' },
    });
  });

  it('非法协议、超长地址与格式错误被拒绝且不抓取', async () => {
    const { fetcher, fetchMock } = createFakeFetcher(async () => ({
      finalUrl: '',
      title: '',
      text: '',
    }));
    const { service } = createSearchService();
    const tools = new WebToolsService(service, fetcher);

    const js = await tools.execute(makeCall('fetch_url', { url: 'javascript:alert(1)' }), signal);
    expect(parseOutcome(js.content)).toMatchObject({
      error: { code: 'forbidden_url' },
    });

    const tooLong = await tools.execute(
      makeCall('fetch_url', { url: `https://example.com/${'a'.repeat(2048)}` }),
      signal
    );
    expect(parseOutcome(tooLong.content)).toMatchObject({
      error: { code: 'invalid_arguments' },
    });

    const malformed = await tools.execute(makeCall('fetch_url', { url: 'not a url' }), signal);
    expect(parseOutcome(malformed.content)).toMatchObject({
      error: { code: 'invalid_arguments' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('拒绝内网地址且不发起请求', async () => {
    const realFetcher = new SafeLinkFetcher();
    const { service } = createSearchService();
    const tools = new WebToolsService(service, realFetcher);
    const outcome = await tools.execute(
      makeCall('fetch_url', { url: 'http://127.0.0.1:3001/api/health' }),
      signal
    );
    expect(outcome.ok).toBe(false);
    expect(parseOutcome(outcome.content)).toMatchObject({
      ok: false,
      error: { code: 'forbidden_url', message: '禁止访问内网或回环地址' },
    });
  });

  it('正文超过 6000 字符时截断并标记 truncated', async () => {
    const { fetcher } = createFakeFetcher(async () => ({
      finalUrl: 'https://example.com/final',
      title: '标题',
      text: '正'.repeat(50000),
    }));
    const { service } = createSearchService();
    const tools = new WebToolsService(service, fetcher);
    const outcome = await tools.execute(
      makeCall('fetch_url', { url: 'https://example.com' }),
      signal
    );
    expect(outcome.ok).toBe(true);
    const data = parseOutcome(outcome.content).data as {
      url: string;
      title: string;
      content: string;
      truncated: boolean;
    };
    expect(data.url).toBe('https://example.com/final');
    expect(data.title).toBe('标题');
    expect(data.content).toHaveLength(6000);
    expect(data.truncated).toBe(true);
  });

  it('抓取失败返回固定错误且不泄露原始异常信息', async () => {
    const { fetcher } = createFakeFetcher(async () => {
      throw new Error('connect ECONNREFUSED 10.0.0.8:443');
    });
    const { service } = createSearchService();
    const tools = new WebToolsService(service, fetcher);
    const outcome = await tools.execute(
      makeCall('fetch_url', { url: 'https://example.com' }),
      signal
    );
    expect(outcome.ok).toBe(false);
    const parsed = parseOutcome(outcome.content);
    expect(parsed).toMatchObject({ ok: false, error: { code: 'fetch_failed' } });
    expect(outcome.content).not.toContain('10.0.0.8');
    expect(outcome.content).not.toContain('ECONNREFUSED');
  });
});

describe('describeToolCall 进度摘要', () => {
  it('web_search 取查询词前 80 字符，fetch_url 取主机名', () => {
    expect(describeToolCall('web_search', JSON.stringify({ query: '查'.repeat(100) }))).toBe(
      '查'.repeat(80)
    );
    expect(
      describeToolCall('fetch_url', JSON.stringify({ url: 'https://docs.example.com/a/b?c=1' }))
    ).toBe('docs.example.com');
  });

  it('非法参数或未知工具返回空字符串', () => {
    expect(describeToolCall('web_search', '{bad')).toBe('');
    expect(describeToolCall('fetch_url', JSON.stringify({ url: 'not a url' }))).toBe('');
    expect(describeToolCall('unknown', '{}')).toBe('');
  });
});
