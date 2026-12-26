import { Inject, Injectable } from '@nestjs/common';

import { hashSessionToken } from '../../../common/security/password-hasher';
import { AUTH_SESSION_REPOSITORY, type AuthSessionRepository } from '../domain/auth.models';

import type { OwnerAccountView } from '@personal-profile/shared';

/** 解析当前会话对应的本人账号；无效、过期、已撤销返回 null */
@Injectable()
export class GetCurrentOwnerUseCase {
  constructor(@Inject(AUTH_SESSION_REPOSITORY) private readonly sessions: AuthSessionRepository) {}

  async execute(token: string | undefined): Promise<OwnerAccountView | null> {
    if (!token) {
      return null;
    }
    const found = await this.sessions.findValidSessionWithAccount(
      hashSessionToken(token),
      Date.now()
    );
    if (!found) {
      return null;
    }
    return {
      id: found.account.id,
      username: found.account.username,
      displayName: found.account.displayName,
    };
  }
}
