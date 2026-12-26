import dns from 'dns';
import http from 'http';
import https from 'https';
import net from 'net';

import { Injectable } from '@nestjs/common';
import * as cheerio from 'cheerio';

const MAX_REDIRECTS = 3;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10000;
const MAX_TEXT_CHARS = 200000;

/** 从响应头 Content-Type 或页面 meta 声明中识别字符集，默认 utf-8 */
export function detectCharset(buffer: Buffer, contentType: string): string {
  const fromHeader = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  if (fromHeader) {
    return fromHeader.toLowerCase();
  }
  const head = buffer.subarray(0, 4096).toString('latin1');
  const metaCharset = /<meta[^>]+charset=["']?\s*([\w-]+)/i.exec(head)?.[1];
  return metaCharset ? metaCharset.toLowerCase() : 'utf-8';
}

/** 按识别出的字符集解码 HTML；GB2312/GBK 统一按超集 GB18030 解码，未知字符集回退 utf-8 */
export function decodeHtmlBuffer(buffer: Buffer, contentType: string): string {
  const raw = detectCharset(buffer, contentType);
  const charset = raw === 'gb2312' || raw === 'gbk' ? 'gb18030' : raw;
  if (charset === 'utf-8' || charset === 'utf8') {
    return buffer.toString('utf8');
  }
  try {
    return new TextDecoder(charset).decode(buffer);
  } catch {
    return buffer.toString('utf8');
  }
}

/** 判断 IP 是否属于必须拒绝的回环、私网、链路本地与未指定地址 */
export function isPrivateAddress(address: string): boolean {
  let ip = address.trim().toLowerCase();
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)) {
      return true;
    }
    const [a, b] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (version === 6) {
    if (ip === '::1' || ip === '::') return true;
    const firstGroup = ip.split(':')[0] ?? '';
    const numeric = parseInt(firstGroup, 16);
    if (Number.isNaN(numeric)) return true;
    if ((numeric & 0xfe00) === 0xfc00) return true;
    if ((numeric & 0xffc0) === 0xfe80) return true;
    if ((numeric & 0xff00) === 0xff00) return true;
    return false;
  }
  return true;
}

/** DNS 解析结果校验与排序：含内网地址或为空返回 null，否则按 IPv4 优先排序返回副本 */
export function selectPublicAddresses(addresses: dns.LookupAddress[]): dns.LookupAddress[] | null {
  if (addresses.length === 0) {
    return null;
  }
  if (addresses.some((item) => isPrivateAddress(item.address))) {
    return null;
  }
  return [...addresses].sort((a, b) => Number(a.family === 6) - Number(b.family === 6));
}

export interface FetchedLink {
  finalUrl: string;
  title: string;
  text: string;
}

interface RawResponse {
  statusCode: number;
  location: string | null;
  contentType: string;
  body: Buffer;
}

/**
 * 网文链接抓取：仅 http/https、DNS 解析后拒绝内网地址、最多 3 次重定向、响应体 2MB 上限。
 */
@Injectable()
export class SafeLinkFetcher {
  async fetchPublicHtml(rawUrl: string): Promise<FetchedLink> {
    let currentUrl = rawUrl.trim();
    for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
      const parsed = new URL(currentUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('仅支持 http 与 https 链接');
      }
      const literalHost = parsed.hostname.replace(/^\[|\]$/g, '');
      if (net.isIP(literalHost) && isPrivateAddress(literalHost)) {
        throw new Error('禁止访问内网或回环地址');
      }
      const response = await this.requestOnce(parsed);
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        if (!response.location) {
          throw new Error('重定向响应缺少 Location');
        }
        if (redirect === MAX_REDIRECTS) {
          throw new Error('重定向次数超过 3 次');
        }
        currentUrl = new URL(response.location, parsed).toString();
        continue;
      }
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw new Error(`链接抓取返回 HTTP ${response.statusCode}`);
      }
      const html = decodeHtmlBuffer(response.body, response.contentType);
      return this.extract(html, currentUrl);
    }
    throw new Error('链接抓取失败');
  }

  private extract(html: string, finalUrl: string): FetchedLink {
    const $ = cheerio.load(html);
    $('script, style, nav, footer, header, aside, noscript, iframe').remove();
    const title = ($('title').first().text() || $('h1').first().text() || '').trim();
    const main = $('article').first().text() || $('main').first().text() || $('body').text() || '';
    const text = main.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_CHARS);
    if (!text) {
      throw new Error('链接正文为空');
    }
    return { finalUrl, title: title.slice(0, 200), text };
  }

  private requestOnce(url: URL): Promise<RawResponse> {
    return new Promise((resolve, reject) => {
      const transport = url.protocol === 'https:' ? https : http;
      const lookup = (
        hostname: string,
        options: dns.LookupOptions,
        callback: (
          err: NodeJS.ErrnoException | null,
          address: string | dns.LookupAddress[],
          family?: number
        ) => void
      ): void => {
        dns.lookup(hostname, { all: true, family: options?.family }, (error, addresses) => {
          if (error) {
            callback(error, '', 4);
            return;
          }
          const list = Array.isArray(addresses) ? addresses : [addresses];
          // 同域多地址时优先 IPv4：不少服务器无可用出网 IPv6，直接用 IPv6 会连接超时
          const selected = selectPublicAddresses(list);
          if (!selected) {
            const message = list.length === 0 ? 'DNS 解析结果为空' : '禁止访问内网或回环地址';
            callback(new Error(message), '', 4);
            return;
          }
          // Node 24 默认开启 autoSelectFamily，会以 all=true 调用 lookup 并期望收到地址数组；
          // 非 all 调用则返回单地址，按 Node 文档同时传 address 与 family
          if (options?.all) {
            callback(null, selected);
            return;
          }
          const preferred = selected[0]!;
          callback(null, preferred.address, preferred.family);
        });
      };

      const request = transport.request(
        url,
        {
          method: 'GET',
          timeout: TIMEOUT_MS,
          headers: {
            'User-Agent': 'PersonalProfileBot/1.0',
            'Accept-Language': 'zh-CN,zh;q=0.9',
            Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          },
          lookup: lookup as unknown as http.RequestOptions['lookup'],
        },
        (response) => {
          const statusCode = response.statusCode ?? 0;
          if ([301, 302, 303, 307, 308].includes(statusCode)) {
            response.resume();
            resolve({
              statusCode,
              location:
                typeof response.headers.location === 'string' ? response.headers.location : null,
              contentType: '',
              body: Buffer.alloc(0),
            });
            return;
          }
          const chunks: Buffer[] = [];
          let total = 0;
          response.on('data', (chunk: Buffer) => {
            total += chunk.length;
            if (total > MAX_BODY_BYTES) {
              request.destroy(new Error('响应体超过 2MB 上限'));
              return;
            }
            chunks.push(chunk);
          });
          response.on('end', () => {
            resolve({
              statusCode,
              location: null,
              contentType: String(response.headers['content-type'] ?? ''),
              body: Buffer.concat(chunks),
            });
          });
          response.on('error', reject);
        }
      );

      request.on('timeout', () => {
        request.destroy(new Error('链接抓取超时'));
      });
      request.on('error', reject);
      request.end();
    });
  }
}
