import { describe, expect, it } from 'vitest';

import { LoginAttemptLimiter, SlidingWindowLimiter } from './limiters';

describe('LoginAttemptLimiter', () => {
  it('15 分钟内失败 5 次后锁定并允许第 6 次前拦截', () => {
    let now = 1_000_000;
    const limiter = new LoginAttemptLimiter(5, 15 * 60 * 1000, 15 * 60 * 1000, () => now);
    for (let i = 0; i < 5; i += 1) {
      expect(limiter.check('1.2.3.4', 'sky-star').allowed).toBe(true);
      limiter.recordFailure('1.2.3.4', 'sky-star');
      now += 1000;
    }
    const blocked = limiter.check('1.2.3.4', 'sky-star');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
    now += 15 * 60 * 1000 + 1;
    expect(limiter.check('1.2.3.4', 'sky-star').allowed).toBe(true);
  });

  it('登录成功清除失败计数', () => {
    let now = 1_000_000;
    const limiter = new LoginAttemptLimiter(5, 15 * 60 * 1000, 15 * 60 * 1000, () => now);
    for (let i = 0; i < 4; i += 1) {
      limiter.recordFailure('1.2.3.4', 'sky-star');
      now += 1000;
    }
    limiter.recordSuccess('1.2.3.4', 'sky-star');
    for (let i = 0; i < 4; i += 1) {
      limiter.recordFailure('1.2.3.4', 'sky-star');
      now += 1000;
    }
    expect(limiter.check('1.2.3.4', 'sky-star').allowed).toBe(true);
  });
});

describe('SlidingWindowLimiter', () => {
  it('10 分钟窗口内第 21 次游客请求被拒绝', () => {
    let now = 5_000_000;
    const limiter = new SlidingWindowLimiter(20, 10 * 60 * 1000, () => now);
    for (let i = 0; i < 20; i += 1) {
      expect(limiter.consume('guest:1.1.1.1')).toBe(true);
      now += 1000;
    }
    expect(limiter.consume('guest:1.1.1.1')).toBe(false);
    expect(limiter.consume('guest:2.2.2.2')).toBe(true);
    now += 10 * 60 * 1000 + 1;
    expect(limiter.consume('guest:1.1.1.1')).toBe(true);
  });
});
