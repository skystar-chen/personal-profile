import { ForbiddenException, type CanActivate, type ExecutionContext } from '@nestjs/common';

import type { Request } from 'express';

/** 写操作来源校验：要求 X-Requested-With: XMLHttpRequest */
export class RequestedWithGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (request.headers['x-requested-with'] !== 'XMLHttpRequest') {
      throw new ForbiddenException('请求来源校验失败');
    }
    return true;
  }
}
