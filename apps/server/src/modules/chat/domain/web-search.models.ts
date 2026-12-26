/** 联网搜索领域模型：提供方接口、结果结构与固定错误类型（零框架依赖） */

export type WebSearchProviderKind = 'bing' | 'tavily';

/** 单条搜索结果（清洗前的原始形态） */
export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

/** 搜索提供方接口：Bing HTML 检索与 Tavily Search API 均实现此接口 */
export interface WebSearchProvider {
  readonly name: WebSearchProviderKind;
  search(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchResult[]>;
}

/** 搜索提供方注入令牌：值为 WebSearchProvider 或 null（联网关闭） */
export const WEB_SEARCH_PROVIDER_TOKEN = Symbol('WEB_SEARCH_PROVIDER');

/** 外部搜索请求失败（超时、非 2xx、响应异常、零结果等），message 为固定安全文案 */
export class SearchRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message);
    this.name = 'SearchRequestError';
  }
}

/** 搜索能力不可用（未配置提供方或缺少密钥） */
export class SearchProviderUnavailableError extends Error {
  constructor() {
    super('联网搜索当前不可用');
    this.name = 'SearchProviderUnavailableError';
  }
}
