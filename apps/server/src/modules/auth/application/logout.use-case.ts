import { Inject, Injectable } from '@nestjs/common';

import { hashSessionToken } from '../../../common/security/password-hasher';
import { AUTH_SESSION_REPOSITORY, type AuthSessionRepository } from '../domain/auth.models';

/** 退出登录：撤销当前会话（幂等，无会话时无操作） */
@Injectable()
export class LogoutUseCase {
  constructor(@Inject(AUTH_SESSION_REPOSITORY) private readonly sessions: AuthSessionRepository) {}

  async execute(token: string): Promise<void> {
    if (!token) {
      return;
    }
    const found = await this.sessions.findValidSessionWithAccount(
      hashSessionToken(token),
      Date.now()
    );
    if (!found) {
      return;
    }
    await this.sessions.revokeSession(
      found.session.id,
      Date.now(),
      found.account.id,
      found.account.displayName
    );
  }
}
