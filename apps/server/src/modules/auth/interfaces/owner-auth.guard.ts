import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';

import { GetCurrentOwnerUseCase } from '../application/get-current-owner.use-case';

import { readSessionToken, type RequestWithOwner } from './request.types';

/** 本人接口守卫：校验 pp_session 会话并把账号挂载到 request.owner */
@Injectable()
export class OwnerAuthGuard implements CanActivate {
  constructor(private readonly getCurrentOwner: GetCurrentOwnerUseCase) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithOwner>();
    const token = readSessionToken(request);
    const account = await this.getCurrentOwner.execute(token || undefined);
    if (!account) {
      throw new UnauthorizedException('未登录或登录已过期');
    }
    request.owner = account;
    return true;
  }
}
