interface SlidingWindowEntry {
  timestamps: number[];
}

/** 内存滑动窗口限流器：单实例部署足够，重启后计数清零 */
export class SlidingWindowLimiter {
  private readonly entries = new Map<string, SlidingWindowEntry>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly clock: () => number = Date.now
  ) {}

  /** 尝试消费一次配额：返回 true 表示放行，false 表示超限 */
  consume(key: string): boolean {
    const now = this.clock();
    const cutoff = now - this.windowMs;
    const entry = this.entries.get(key) ?? { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);
    if (entry.timestamps.length >= this.maxRequests) {
      this.entries.set(key, entry);
      return false;
    }
    entry.timestamps.push(now);
    this.entries.set(key, entry);
    return true;
  }

  /** 清理全部过期记录，避免 Map 无限增长 */
  prune(): void {
    const now = this.clock();
    const cutoff = now - this.windowMs;
    for (const [key, entry] of this.entries) {
      entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);
      if (entry.timestamps.length === 0) {
        this.entries.delete(key);
      }
    }
  }

  reset(): void {
    this.entries.clear();
  }
}

interface LoginFailureEntry {
  failures: number;
  windowStart: number;
  lockedUntil: number;
}

export interface LoginAttemptResult {
  allowed: boolean;
  retryAfterMs: number;
}

/** 登录失败限流：同一 IP + 用户名 15 分钟内失败 5 次后锁定 15 分钟 */
export class LoginAttemptLimiter {
  private readonly entries = new Map<string, LoginFailureEntry>();

  constructor(
    private readonly maxFailures = 5,
    private readonly windowMs = 15 * 60 * 1000,
    private readonly lockMs = 15 * 60 * 1000,
    private readonly clock: () => number = Date.now
  ) {}

  check(ip: string, username: string): LoginAttemptResult {
    const now = this.clock();
    const key = this.key(ip, username);
    const entry = this.entries.get(key);
    if (!entry) {
      return { allowed: true, retryAfterMs: 0 };
    }
    if (entry.lockedUntil > now) {
      return { allowed: false, retryAfterMs: entry.lockedUntil - now };
    }
    if (now - entry.windowStart > this.windowMs) {
      this.entries.delete(key);
      return { allowed: true, retryAfterMs: 0 };
    }
    return { allowed: true, retryAfterMs: 0 };
  }

  recordFailure(ip: string, username: string): void {
    const now = this.clock();
    const key = this.key(ip, username);
    const existing = this.entries.get(key);
    const entry: LoginFailureEntry =
      existing && now - existing.windowStart <= this.windowMs && existing.lockedUntil <= now
        ? existing
        : { failures: 0, windowStart: now, lockedUntil: 0 };
    entry.failures += 1;
    if (entry.failures >= this.maxFailures) {
      entry.lockedUntil = now + this.lockMs;
    }
    this.entries.set(key, entry);
  }

  recordSuccess(ip: string, username: string): void {
    this.entries.delete(this.key(ip, username));
  }

  reset(): void {
    this.entries.clear();
  }

  private key(ip: string, username: string): string {
    return `${ip}:${username.toLowerCase()}`;
  }
}
