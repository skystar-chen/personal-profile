import { Inject, Injectable, OnModuleInit } from '@nestjs/common';

import { newId, nowMs } from '../../../common/audit';
import { prehashLoginPassword } from '../../../common/security/password-hasher';
import { loadAiConfig } from '../../../config/ai-config';
import {
  OWNER_ACCOUNT_REPOSITORY,
  PASSWORD_HASHER,
  type OwnerAccountRepository,
  type PasswordHasher,
} from '../domain/auth.models';

const OWNER_ACCOUNT_ID = 'owner';

/** 启动时按环境变量初始化唯一本人账号（幂等；环境变量密码变化时同步更新哈希） */
@Injectable()
export class EnsureOwnerAccountUseCase implements OnModuleInit {
  constructor(
    @Inject(OWNER_ACCOUNT_REPOSITORY) private readonly accounts: OwnerAccountRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher
  ) {}

  async onModuleInit(): Promise<void> {
    await this.execute();
  }

  async execute(): Promise<void> {
    const config = loadAiConfig();
    if (!config.ownerUsername || !config.ownerPassword) {
      console.warn('[auth] 未设置 OWNER_USERNAME 或 OWNER_PASSWORD，跳过本人账号初始化');
      return;
    }
    const storedDigest = prehashLoginPassword(config.ownerPassword);
    const existing = await this.accounts.findByUsername(config.ownerUsername);
    if (existing) {
      if (!this.hasher.verify(storedDigest, existing.passwordHash)) {
        await this.accounts.updatePasswordHash(
          existing.id,
          this.hasher.hash(storedDigest),
          'system',
          '系统'
        );
        console.warn(`[auth] 已按环境变量更新本人账号 ${config.ownerUsername} 的密码`);
      }
      return;
    }
    const passwordHash = this.hasher.hash(storedDigest);
    await this.accounts.insertAccount(
      {
        id: OWNER_ACCOUNT_ID,
        username: config.ownerUsername,
        passwordHash,
        displayName: config.ownerDisplayName,
        status: 'active',
        lastLoginAt: null,
        createdAt: nowMs(),
      },
      'system',
      '系统'
    );
    console.warn(`[auth] 已初始化本人账号 ${config.ownerUsername}（id=${newId()} 仅用于日志追踪）`);
  }
}
