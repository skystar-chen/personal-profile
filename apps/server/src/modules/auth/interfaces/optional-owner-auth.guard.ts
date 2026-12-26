import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';

import { GetCurrentOwnerUseCase } from '../application/get-current-owner.use-case';

import { readSessionToken, type RequestWithOwner } from './request.types';

/** 可选本人鉴权守卫：会话有效时挂载 request.owner，无效或未登录按游客放行 */
@Injectable()
export class OptionalOwnerAuthGuard implements CanActivate {
  constructor(private readonly getCurrentOwner: GetCurrentOwnerUseCase) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithOwner>();
    const token = readSessionToken(request);
    const account = await this.getCurrentOwner.execute(token || undefined);
    if (account) {
      request.owner = account;
    }
    return true;
  }
}
