import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { newId, nowMs } from '../../../common/audit';
import { LoginAttemptLimiter } from '../../../common/rate-limit/limiters';
import {
  createSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../../../common/security/password-hasher';
import {
  OWNER_ACCOUNT_REPOSITORY,
  AUTH_SESSION_REPOSITORY,
  type AuthSessionRepository,
  type OwnerAccountRepository,
} from '../domain/auth.models';
import { SESSION_TTL_MS } from '../interfaces/request.types';

import type { OwnerAccountView } from '@personal-profile/shared';

export interface LoginInput {
  username: string;
  password: string;
  ip: string;
  userAgent: string;
}

export interface LoginResult {
  account: OwnerAccountView;
  token: string;
  expiresAt: number;
}

/** 本人登录用例：限流 → 校验密码 → 写入会话（库中只存令牌哈希） */
@Injectable()
export class LoginUseCase {
  private readonly dummyHash = hashPassword('dummy-password-for-timing');

  constructor(
    @Inject(OWNER_ACCOUNT_REPOSITORY) private readonly accounts: OwnerAccountRepository,
    @Inject(AUTH_SESSION_REPOSITORY) private readonly sessions: AuthSessionRepository,
    private readonly limiter: LoginAttemptLimiter
  ) {}

  async execute(input: LoginInput): Promise<LoginResult> {
    const username = input.username.trim();
    const attempt = this.limiter.check(input.ip, username);
    if (!attempt.allowed) {
      throw new HttpException('登录尝试过于频繁，请稍后再试', HttpStatus.TOO_MANY_REQUESTS);
    }

    const account = await this.accounts.findByUsername(username);
    let valid = false;
    if (account) {
      valid = verifyPassword(input.password, account.passwordHash);
    } else {
      // 不存在的账号也执行一次同等成本的哈希校验，降低时序差异
      verifyPassword(input.password, this.dummyHash);
    }

    if (!account || account.status !== 'active' || !valid) {
      this.limiter.recordFailure(input.ip, username);
      throw new UnauthorizedException('账号或密码错误');
    }

    const now = nowMs();
    await this.accounts.updateLastLogin(account.id, now);
    const token = createSessionToken();
    const expiresAt = now + SESSION_TTL_MS;
    await this.sessions.createSession(
      {
        id: newId(),
        accountId: account.id,
        tokenHash: hashSessionToken(token),
        expiresAt,
        ip: input.ip,
        userAgent: input.userAgent.slice(0, 300),
      },
      account.id,
      account.displayName
    );
    this.limiter.recordSuccess(input.ip, username);

    return {
      account: { id: account.id, username: account.username, displayName: account.displayName },
      token,
      expiresAt,
    };
  }
}
