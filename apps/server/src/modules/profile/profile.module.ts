import { Module } from '@nestjs/common';

import { GetProfileUseCase } from './application/get-profile.use-case';
import { PROFILE_REPOSITORY } from './domain/profile.repository.token';
import { SqliteProfileRepository } from './infrastructure/sqlite-profile.repository';
import { ProfileController } from './interfaces/profile.controller';

/**
 * Profile 模块：按 DDD 四层组织
 * domain（实体 + 端口）→ application（用例）→ infrastructure（适配器）→ interfaces（Controller）
 */
@Module({
  controllers: [ProfileController],
  providers: [
    GetProfileUseCase,
    { provide: PROFILE_REPOSITORY, useClass: SqliteProfileRepository },
  ],
  exports: [GetProfileUseCase],
})
export class ProfileModule {}
