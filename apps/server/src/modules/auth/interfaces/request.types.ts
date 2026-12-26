import type { OwnerAccountView } from '@personal-profile/shared';
import type { Request } from 'express';

export const SESSION_COOKIE = 'pp_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface RequestWithOwner extends Request {
  owner?: OwnerAccountView;
}

/** 从 cookie-parser 解析结果或原始 Cookie 头读取会话令牌 */
export function readSessionToken(request: RequestWithOwner): string {
  const fromParser = request.cookies?.[SESSION_COOKIE];
  if (typeof fromParser === 'string' && fromParser.length > 0) {
    return fromParser;
  }
  const header = request.headers.cookie;
  if (!header) {
    return '';
  }
  for (const part of header.split(';')) {
    const [rawName, ...rest] = part.trim().split('=');
    if (rawName === SESSION_COOKIE) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return '';
}
