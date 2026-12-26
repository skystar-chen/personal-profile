import { Global, Module } from '@nestjs/common';

import { AiDbService } from '../../database/ai/ai-db.service';
import { DeepSeekClient } from '../chat/infrastructure/deepseek.client';
import { OllamaEmbeddingClient } from '../knowledge/infrastructure/ollama-embedding.client';
import { SafeLinkFetcher } from '../knowledge/infrastructure/safe-link-fetcher';
import { TextExtractor } from '../knowledge/infrastructure/text-extractor';
import { TextTokenizer } from '../knowledge/infrastructure/text-tokenizer';

/** AI 公共基础设施：数据库连接、DeepSeek、Ollama、链接抓取、文件解析、分词 */
@Global()
@Module({
  providers: [
    AiDbService,
    DeepSeekClient,
    OllamaEmbeddingClient,
    SafeLinkFetcher,
    TextExtractor,
    TextTokenizer,
  ],
  exports: [
    AiDbService,
    DeepSeekClient,
    OllamaEmbeddingClient,
    SafeLinkFetcher,
    TextExtractor,
    TextTokenizer,
  ],
})
export class AiCoreModule {}
