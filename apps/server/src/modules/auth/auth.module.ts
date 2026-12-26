import { Module } from '@nestjs/common';

import { LoginAttemptLimiter } from '../../common/rate-limit/limiters';

import { EnsureOwnerAccountUseCase } from './application/ensure-owner-account.use-case';
import { GetCurrentOwnerUseCase } from './application/get-current-owner.use-case';
import { LoginUseCase } from './application/login.use-case';
import { LogoutUseCase } from './application/logout.use-case';
import {
  AUTH_SESSION_REPOSITORY,
  OWNER_ACCOUNT_REPOSITORY,
  PASSWORD_HASHER,
} from './domain/auth.models';
import { ScryptPasswordHasher } from './infrastructure/scrypt-password-hasher';
import { SqliteAuthRepository } from './infrastructure/sqlite-auth.repository';
import { AuthController } from './interfaces/auth.controller';
import { OptionalOwnerAuthGuard } from './interfaces/optional-owner-auth.guard';
import { OwnerAuthGuard } from './interfaces/owner-auth.guard';

/** 本人认证模块：账号种子、登录、退出、会话校验与守卫 */
@Module({
  controllers: [AuthController],
  providers: [
    SqliteAuthRepository,
    { provide: OWNER_ACCOUNT_REPOSITORY, useExisting: SqliteAuthRepository },
    { provide: AUTH_SESSION_REPOSITORY, useExisting: SqliteAuthRepository },
    { provide: PASSWORD_HASHER, useClass: ScryptPasswordHasher },
    {
      provide: LoginAttemptLimiter,
      useFactory: () => new LoginAttemptLimiter(),
    },
    EnsureOwnerAccountUseCase,
    LoginUseCase,
    LogoutUseCase,
    GetCurrentOwnerUseCase,
    OwnerAuthGuard,
    OptionalOwnerAuthGuard,
  ],
  exports: [GetCurrentOwnerUseCase, OwnerAuthGuard, OptionalOwnerAuthGuard, LoginAttemptLimiter],
})
export class AuthModule {}
