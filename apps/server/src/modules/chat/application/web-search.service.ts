import { Inject, Injectable } from '@nestjs/common';

import {
  SearchProviderUnavailableError,
  SearchRequestError,
  WEB_SEARCH_PROVIDER_TOKEN,
  type WebSearchProvider,
  type WebSearchResult,
} from '../domain/web-search.models';

export const MAX_WEB_SEARCH_RESULTS = 5;
const MAX_TITLE_CHARS = 200;
const MAX_SNIPPET_CHARS = 500;

function clampLimit(limit: number): number {
  const normalized = Number.isFinite(limit) ? Math.trunc(limit) : MAX_WEB_SEARCH_RESULTS;
  return Math.min(Math.max(normalized, 1), MAX_WEB_SEARCH_RESULTS);
}

/** 清洗搜索结果：仅保留 http/https 链接、按 URL 去重、截断标题与摘要并限制条数 */
export function sanitizeWebSearchResults(
  results: WebSearchResult[],
  limit: number = MAX_WEB_SEARCH_RESULTS
): WebSearchResult[] {
  const cap = clampLimit(limit);
  const seen = new Set<string>();
  const cleaned: WebSearchResult[] = [];
  for (const item of results) {
    if (cleaned.length >= cap) {
      break;
    }
    if (!item || typeof item.url !== 'string') {
      continue;
    }
    let parsed: URL;
    try {
      parsed = new URL(item.url.trim());
    } catch {
      continue;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      continue;
    }
    const href = parsed.toString();
    if (seen.has(href)) {
      continue;
    }
    seen.add(href);
    cleaned.push({
      title: String(item.title ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_TITLE_CHARS),
      url: href,
      snippet: String(item.snippet ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_SNIPPET_CHARS),
    });
  }
  return cleaned;
}

/** 联网搜索应用服务：持有已解析提供方，统一结果清洗与固定错误包装 */
@Injectable()
export class WebSearchService {
  constructor(
    @Inject(WEB_SEARCH_PROVIDER_TOKEN) private readonly provider: WebSearchProvider | null
  ) {}

  isEnabled(): boolean {
    return this.provider !== null;
  }

  get providerName(): string {
    return this.provider?.name ?? 'off';
  }

  async search(
    query: string,
    maxResults: number = MAX_WEB_SEARCH_RESULTS,
    signal?: AbortSignal
  ): Promise<WebSearchResult[]> {
    const provider = this.provider;
    if (!provider) {
      throw new SearchProviderUnavailableError();
    }
    const limit = clampLimit(maxResults);
    let raw: WebSearchResult[];
    try {
      raw = await provider.search(query, limit, signal);
    } catch (error) {
      if (error instanceof SearchProviderUnavailableError || error instanceof SearchRequestError) {
        throw error;
      }
      if (signal?.aborted) {
        throw error;
      }
      console.warn(`[web-search] 提供方 ${provider.name} 调用失败`);
      throw new SearchRequestError('联网搜索暂时不可用');
    }
    return sanitizeWebSearchResults(raw, limit);
  }
}
