import { Controller, HttpCode, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';

import { RequestedWithGuard } from '../../../common/guards/requested-with.guard';
import { OwnerAuthGuard } from '../../auth/interfaces/owner-auth.guard';
import { DeepSeekClient } from '../../chat/infrastructure/deepseek.client';
import { CompileWikiUseCase } from '../application/compile-wiki.use-case';

import type { WikiCompileRunView } from '@personal-profile/shared';

/** 知识库运维接口：本人手动触发 Wiki 增量编译 */
@Controller('api/knowledge')
export class KnowledgeController {
  constructor(
    private readonly compileWiki: CompileWikiUseCase,
    private readonly deepseek: DeepSeekClient
  ) {}

  @Post('wiki/compile')
  @HttpCode(200)
  @UseGuards(RequestedWithGuard, OwnerAuthGuard)
  async compileWikiManual(): Promise<WikiCompileRunView> {
    if (!this.deepseek.isConfigured()) {
      throw new ServiceUnavailableException('AI 服务未配置');
    }
    return this.compileWiki.execute('manual');
  }
}
