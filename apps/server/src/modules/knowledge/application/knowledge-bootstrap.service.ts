import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';

import { loadAiConfig } from '../../../config/ai-config';
import { DeepSeekClient } from '../../chat/infrastructure/deepseek.client';
import { KNOWLEDGE_REPOSITORY, type KnowledgeRepository } from '../domain/knowledge.models';

import { CompileWikiUseCase } from './compile-wiki.use-case';
import { InitializeProfileKnowledgeUseCase } from './initialize-profile-knowledge.use-case';

/** 启动初始化：简历知识入库；首次无 Wiki 且密钥可用时异步触发一次基础 Wiki 编译 */
@Injectable()
export class KnowledgeBootstrapService implements OnApplicationBootstrap {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY) private readonly repo: KnowledgeRepository,
    private readonly initProfile: InitializeProfileKnowledgeUseCase,
    private readonly compileWiki: CompileWikiUseCase,
    private readonly deepseek: DeepSeekClient
  ) {}

  onApplicationBootstrap(): void {
    void this.bootstrap().catch((error: unknown) => {
      console.error(
        `[knowledge-bootstrap] 初始化失败：${error instanceof Error ? error.message : 'unknown'}`
      );
    });
  }

  private async bootstrap(): Promise<void> {
    await this.initProfile.execute();
    const config = loadAiConfig();
    if (
      config.deepseekApiKey &&
      this.deepseek.isConfigured() &&
      this.repo.listPublishedWikiPages().length === 0
    ) {
      void this.compileWiki.execute('scheduled').catch((error: unknown) => {
        console.warn(
          `[knowledge-bootstrap] 初始 Wiki 编译未完成：${error instanceof Error ? error.message : 'unknown'}`
        );
      });
    }
  }
}
