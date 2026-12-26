import { Injectable } from '@nestjs/common';

import { hashPassword, verifyPassword } from '../../../common/security/password-hasher';

import type { PasswordHasher } from '../domain/auth.models';

/** 密码哈希适配器：委托给纯函数 scrypt 实现，便于单元测试 */
@Injectable()
export class ScryptPasswordHasher implements PasswordHasher {
  hash(password: string): string {
    return hashPassword(password);
  }

  verify(password: string, storedHash: string): boolean {
    return verifyPassword(password, storedHash);
  }
}
