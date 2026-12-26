import { Injectable } from '@nestjs/common';

import { loadAiConfig } from '../../../config/ai-config';
import {
  SearchProviderUnavailableError,
  SearchRequestError,
  type WebSearchProvider,
  type WebSearchResult,
} from '../domain/web-search.models';

const TAVILY_ENDPOINT = 'https://api.tavily.com/search';
const TIMEOUT_MS = 10000;

interface TavilyResponse {
  results?: Array<{ title?: unknown; url?: unknown; content?: unknown }>;
}

function mapFetchError(error: unknown, callerSignal?: AbortSignal): unknown {
  if (callerSignal?.aborted) {
    return error;
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    return new SearchRequestError('联网搜索超时');
  }
  return new SearchRequestError('联网搜索请求失败');
}

/** Tavily Search API 提供方：需要 TAVILY_API_KEY；日志不输出密钥与查询词 */
@Injectable()
export class TavilySearchProvider implements WebSearchProvider {
  readonly name = 'tavily' as const;

  async search(
    query: string,
    maxResults: number,
    signal?: AbortSignal
  ): Promise<WebSearchResult[]> {
    const apiKey = loadAiConfig().tavilyApiKey;
    if (!apiKey) {
      throw new SearchProviderUnavailableError();
    }
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const merged = signal ? AbortSignal.any([timeout, signal]) : timeout;
    let response: Response;
    try {
      response = await fetch(TAVILY_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          max_results: maxResults,
          search_depth: 'basic',
          include_answer: false,
          include_raw_content: false,
        }),
        signal: merged,
      });
    } catch (error) {
      if (!signal?.aborted) {
        console.warn('[web-search] 提供方 tavily 请求失败');
      }
      throw mapFetchError(error, signal);
    }
    if (!response.ok) {
      console.warn(`[web-search] 提供方 tavily 返回 HTTP ${response.status}`);
      throw new SearchRequestError(`联网搜索返回 HTTP ${response.status}`, response.status);
    }
    let data: TavilyResponse;
    try {
      data = (await response.json()) as TavilyResponse;
    } catch (error) {
      throw mapFetchError(error, signal);
    }
    const results: WebSearchResult[] = [];
    if (Array.isArray(data.results)) {
      for (const item of data.results) {
        if (!item || typeof item.url !== 'string' || !item.url.trim()) {
          continue;
        }
        results.push({
          title: typeof item.title === 'string' ? item.title : '',
          url: item.url,
          snippet: typeof item.content === 'string' ? item.content : '',
        });
      }
    }
    return results;
  }
}
