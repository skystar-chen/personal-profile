import { describe, expect, it } from 'vitest';

import {
  createSessionToken,
  hashPassword,
  hashSessionToken,
  prehashLoginPassword,
  verifyPassword,
} from './password-hasher';

describe('password-hasher', () => {
  it('哈希后可正确校验原密码', () => {
    const stored = hashPassword('St@r-test-password');
    expect(stored.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(stored).not.toContain('St@r-test-password');
    expect(verifyPassword('St@r-test-password', stored)).toBe(true);
  });

  it('错误密码校验失败', () => {
    const stored = hashPassword('correct-password');
    expect(verifyPassword('wrong-password', stored)).toBe(false);
  });

  it('同一密码两次哈希使用不同盐', () => {
    const first = hashPassword('same-password');
    const second = hashPassword('same-password');
    expect(first).not.toBe(second);
    expect(verifyPassword('same-password', first)).toBe(true);
    expect(verifyPassword('same-password', second)).toBe(true);
  });

  it('登录预哈希结果稳定且与客户端 noble scrypt 一致', () => {
    const digest = prehashLoginPassword('St@r10250434');
    expect(digest).toBe(
      'adTA9ovaF4eIQWMndS7CNlmlZZnwOk6scVklaK01nPrvBIJk9D1dGN9TnhvT5WsPTHYjp2IjXg887sTCqMgGIg'
    );
    expect(digest).toHaveLength(86);
    expect(digest).not.toContain('St@r10250434');
    const stored = hashPassword(digest);
    expect(verifyPassword(prehashLoginPassword('St@r10250434'), stored)).toBe(true);
    expect(verifyPassword(prehashLoginPassword('wrong-password'), stored)).toBe(false);
  });

  it('畸形哈希返回 false 而不是抛错', () => {
    expect(verifyPassword('any', '')).toBe(false);
    expect(verifyPassword('any', 'scrypt$bad')).toBe(false);
    expect(verifyPassword('any', 'scrypt$16384$8$1$c2FsdA$c2hvcnQ')).toBe(false);
  });

  it('会话令牌随机且哈希稳定', () => {
    const token = createSessionToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(createSessionToken()).not.toBe(token);
    expect(hashSessionToken(token)).toHaveLength(64);
    expect(hashSessionToken(token)).toBe(hashSessionToken(token));
  });
});
