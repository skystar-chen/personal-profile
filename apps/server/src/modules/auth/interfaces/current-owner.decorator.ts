import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import type { RequestWithOwner } from './request.types';
import type { OwnerAccountView } from '@personal-profile/shared';

/** 读取 OwnerAuthGuard 挂载的当前本人账号 */
export const CurrentOwner = createParamDecorator(
  (_data: unknown, context: ExecutionContext): OwnerAccountView => {
    const request = context.switchToHttp().getRequest<RequestWithOwner>();
    return request.owner as OwnerAccountView;
  }
);
