import axios, { AxiosError } from 'axios';

import type {
  AuthMeResponse,
  ConversationListResponse,
  ConversationMessagesResponse,
  LoginRequest,
  LoginResponse,
  MediaAssetView,
  MediaUploadResponse,
  WikiCompileRunView,
} from '@personal-profile/shared';

/** 统一 AI 接口错误：保留服务端 message 与 HTTP 状态码 */
export class AiApiError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'AiApiError';
    this.status = status;
  }
}

/**
 * AI 接口 base URL：开发环境走 Vite /api 代理，生产默认直连 api.skystarchen.cn，
 * 可通过 VITE_AI_API_BASE_URL 覆盖。
 */
export function resolveAiApiBaseUrl(): string {
  const override = import.meta.env.VITE_AI_API_BASE_URL?.trim();
  if (override) {
    return override.replace(/\/+$/, '');
  }
  return import.meta.env.DEV ? '/api' : 'https://api.skystarchen.cn/api';
}

/** 将服务端返回的媒体路径（/api/media/<id>）转换为可访问的完整地址 */
export function resolveMediaUrl(serverPath: string): string {
  const base = resolveAiApiBaseUrl();
  const normalized = serverPath.startsWith('/api/') ? serverPath.slice(4) : serverPath;
  return `${base}${normalized.startsWith('/') ? normalized : `/${normalized}`}`;
}

const aiHttp = axios.create({
  timeout: 15000,
  withCredentials: true,
});

aiHttp.interceptors.request.use((config) => {
  config.baseURL = resolveAiApiBaseUrl();
  config.headers.set('X-Requested-With', 'XMLHttpRequest');
  return config;
});

aiHttp.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ message?: string | string[] }>) => {
    const status = error.response?.status ?? null;
    const rawMessage = error.response?.data?.message;
    let message = Array.isArray(rawMessage) ? rawMessage.join('；') : rawMessage;
    if (!message) {
      if (error.code === 'ECONNABORTED') {
        message = '请求超时，请稍后重试';
      } else if (status === null) {
        message = '网络异常，请稍后重试';
      } else if (status >= 500) {
        message = '服务暂时不可用，请稍后重试';
      } else {
        message = '请求未能完成，请稍后重试';
      }
    }
    throw new AiApiError(message, status);
  }
);

export const aiApi = {
  async login(payload: LoginRequest): Promise<LoginResponse> {
    const { data } = await aiHttp.post<LoginResponse>('/auth/login', payload);
    return data;
  },

  async logout(): Promise<void> {
    await aiHttp.post('/auth/logout');
  },

  async me(): Promise<AuthMeResponse> {
    const { data } = await aiHttp.get<AuthMeResponse>('/auth/me');
    return data;
  },

  async listConversations(limit = 20, cursor?: string | null): Promise<ConversationListResponse> {
    const { data } = await aiHttp.get<ConversationListResponse>('/chat/conversations', {
      params: { limit, ...(cursor ? { cursor } : {}) },
    });
    return data;
  },

  async getConversationMessages(conversationId: string): Promise<ConversationMessagesResponse> {
    const { data } = await aiHttp.get<ConversationMessagesResponse>(
      `/chat/conversations/${encodeURIComponent(conversationId)}/messages`
    );
    return data;
  },

  async uploadMedia(
    file: File,
    onProgress?: (percent: number) => void,
    signal?: AbortSignal
  ): Promise<MediaUploadResponse> {
    const form = new FormData();
    form.append('file', file);
    const { data } = await aiHttp.post<MediaUploadResponse>('/media/upload', form, {
      timeout: 0,
      signal,
      onUploadProgress: (event) => {
        if (onProgress && event.total && event.total > 0) {
          onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        }
      },
    });
    return data;
  },

  async getMediaMeta(mediaId: string): Promise<MediaAssetView> {
    const { data } = await aiHttp.get<MediaAssetView>(`/media/${encodeURIComponent(mediaId)}/meta`);
    return data;
  },

  async compileWiki(): Promise<WikiCompileRunView> {
    const { data } = await aiHttp.post<WikiCompileRunView>('/knowledge/wiki/compile', null, {
      timeout: 30000,
    });
    return data;
  },
};
