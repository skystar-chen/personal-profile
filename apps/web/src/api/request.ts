import axios, { AxiosError } from 'axios';

/**
 * 前端统一 HTTP 出口（common-web-http-client）：
 * - baseURL /api，vite dev proxy 转发到 NestJS server（localhost:3001）
 * - 生产环境由部署层反代 /api 到 server
 * 业务代码不得自行实例化 axios，统一从本文件导入 request 使用。
 */

/** 统一错误类型：供错误态页面区分图标 / 标题等视觉表现 */
export type RequestErrorKind = 'not-found' | 'client' | 'server' | 'timeout' | 'network';

/** 统一错误对象：拦截器将 HTTP 层错误转换为此结构抛出 */
export interface RequestError {
  status: number | null;
  kind: RequestErrorKind;
  message: string;
  /** 原始 axios 错误，供调试 */
  raw?: unknown;
}

/** 统一提示文案 */
const DEFAULT_ERROR_MESSAGE = '网络请求失败，请稍后重试';

const request = axios.create({
  baseURL: '/api',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

/** 响应拦截器：非 2xx 统一转换为 RequestError 抛出 */
request.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const status = error.response?.status ?? null;
    const kind: RequestErrorKind =
      status === 404
        ? 'not-found'
        : status !== null && status >= 500
          ? 'server'
          : status !== null
            ? 'client'
            : error.code === 'ECONNABORTED'
              ? 'timeout'
              : 'network';
    const message =
      kind === 'not-found'
        ? '资源不存在'
        : kind === 'server'
          ? '服务暂时不可用，请稍后重试'
          : kind === 'timeout'
            ? '请求超时，请检查网络后重试'
            : DEFAULT_ERROR_MESSAGE;

    return Promise.reject({
      status,
      kind,
      message,
      raw: error,
    } satisfies RequestError);
  }
);

export default request;
