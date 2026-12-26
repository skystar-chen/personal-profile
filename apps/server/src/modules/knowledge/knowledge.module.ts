import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { ProfileModule } from '../profile/profile.module';

import { CompileWikiUseCase } from './application/compile-wiki.use-case';
import { IngestWorkerService } from './application/ingest-worker.service';
import { InitializeProfileKnowledgeUseCase } from './application/initialize-profile-knowledge.use-case';
import { KnowledgeBootstrapService } from './application/knowledge-bootstrap.service';
import { RetrieveKnowledgeUseCase } from './application/retrieve-knowledge.use-case';
import { WikiSchedulerService } from './application/wiki-scheduler.service';
import { KNOWLEDGE_REPOSITORY } from './domain/knowledge.models';
import { SqliteKnowledgeRepository } from './infrastructure/sqlite-knowledge.repository';
import { KnowledgeController } from './interfaces/knowledge.controller';

/** 知识库模块：RAG + 轻量 GraphRAG + LLM Wiki + 入库队列 */
@Module({
  imports: [ProfileModule, AuthModule],
  controllers: [KnowledgeController],
  providers: [
    { provide: KNOWLEDGE_REPOSITORY, useClass: SqliteKnowledgeRepository },
    RetrieveKnowledgeUseCase,
    InitializeProfileKnowledgeUseCase,
    CompileWikiUseCase,
    IngestWorkerService,
    WikiSchedulerService,
    KnowledgeBootstrapService,
  ],
  exports: [KNOWLEDGE_REPOSITORY, RetrieveKnowledgeUseCase, CompileWikiUseCase],
})
export class KnowledgeModule {}
