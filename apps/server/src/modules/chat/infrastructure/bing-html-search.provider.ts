import { Injectable } from '@nestjs/common';
import * as cheerio from 'cheerio';

import {
  SearchRequestError,
  type WebSearchProvider,
  type WebSearchResult,
} from '../domain/web-search.models';

const BING_ENDPOINT = 'https://www.bing.com/search';
const TIMEOUT_MS = 9000;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** 还原 Bing 跳转链接（/ck/a 的 u=a1<base64url>）为真实地址 */
export function decodeBingRedirectLink(href: string): string {
  let parsed: URL;
  try {
    parsed = new URL(href, 'https://www.bing.com');
  } catch {
    return href;
  }
  if (parsed.hostname.endsWith('bing.com') && parsed.pathname === '/ck/a') {
    const encoded = parsed.searchParams.get('u');
    if (encoded && encoded.startsWith('a1')) {
      try {
        const decoded = Buffer.from(encoded.slice(2), 'base64url').toString('utf8');
        if (/^https?:\/\//i.test(decoded)) {
          return decoded;
        }
      } catch {
        // 解码失败时保留原始链接
      }
    }
  }
  return parsed.toString();
}

/** 解析 Bing 搜索结果页：提取 li.b_algo 的标题链接与摘要 */
export function parseBingResults(html: string): WebSearchResult[] {
  const $ = cheerio.load(html);
  const results: WebSearchResult[] = [];
  $('li.b_algo').each((_, element) => {
    const item = $(element);
    const anchor = item.find('h2 a').first();
    const href = anchor.attr('href')?.trim() ?? '';
    const title = anchor.text().replace(/\s+/g, ' ').trim();
    if (!href || !title) {
      return;
    }
    const snippet = item.find('.b_caption p').first().text().replace(/\s+/g, ' ').trim();
    results.push({ title, url: decodeBingRedirectLink(href), snippet });
  });
  return results;
}

/** 读取响应文本并限制最大字节数，超过时取消读取并抛出固定错误 */
async function readLimitedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new SearchRequestError('联网搜索响应过大');
    }
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new SearchRequestError('联网搜索响应过大');
      }
      text += decoder.decode(value, { stream: true });
    }
  }
  text += decoder.decode();
  return text;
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

/** Bing HTML 检索提供方：无需密钥，解析结果页 li.b_algo */
@Injectable()
export class BingHtmlSearchProvider implements WebSearchProvider {
  readonly name = 'bing' as const;

  async search(
    query: string,
    maxResults: number,
    signal?: AbortSignal
  ): Promise<WebSearchResult[]> {
    const url =
      `${BING_ENDPOINT}?q=${encodeURIComponent(query)}&setlang=zh-Hans` +
      `&mkt=zh-CN&cc=CN&count=${maxResults}`;
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const merged = signal ? AbortSignal.any([timeout, signal]) : timeout;
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          'Accept-Language': 'zh-CN,zh;q=0.9',
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: merged,
      });
    } catch (error) {
      throw mapFetchError(error, signal);
    }
    if (!response.ok) {
      throw new SearchRequestError(`联网搜索返回 HTTP ${response.status}`, response.status);
    }
    let html: string;
    try {
      html = await readLimitedText(response, MAX_RESPONSE_BYTES);
    } catch (error) {
      if (error instanceof SearchRequestError) {
        throw error;
      }
      throw mapFetchError(error, signal);
    }
    const limit = Math.max(0, Math.trunc(maxResults));
    const results = parseBingResults(html).slice(0, limit);
    if (results.length === 0) {
      throw new SearchRequestError('未检索到可用结果');
    }
    return results;
  }
}
