import { Module } from '@nestjs/common';

import { SlidingWindowLimiter } from '../../common/rate-limit/limiters';
import { loadAiConfig, resolveWebSearchProviderKind } from '../../config/ai-config';
import { AuthModule } from '../auth/auth.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';

import { BuildChatContextUseCase } from './application/build-chat-context.use-case';
import { ChatQueryService } from './application/chat-query.service';
import { GUEST_RATE_LIMITER, OWNER_RATE_LIMITER } from './application/chat.tokens';
import { GuestChatUseCase } from './application/guest-chat.use-case';
import { MediaService } from './application/media.service';
import { MemoryToolsService } from './application/memory-tools.service';
import { OwnerChatUseCase } from './application/owner-chat.use-case';
import { WebSearchService } from './application/web-search.service';
import { WebToolsService } from './application/web-tools.service';
import { CHAT_REPOSITORY } from './domain/chat.models';
import { WEB_SEARCH_PROVIDER_TOKEN } from './domain/web-search.models';
import { BingHtmlSearchProvider } from './infrastructure/bing-html-search.provider';
import { SqliteChatRepository } from './infrastructure/sqlite-chat.repository';
import { TavilySearchProvider } from './infrastructure/tavily-search.provider';
import { ChatController } from './interfaces/chat.controller';
import { MediaController } from './interfaces/media.controller';

const TEN_MINUTES = 10 * 60 * 1000;

/** 对话模块：游客/本人对话、会话查询与媒体存取 */
@Module({
  imports: [AuthModule, KnowledgeModule],
  controllers: [ChatController, MediaController],
  providers: [
    { provide: CHAT_REPOSITORY, useClass: SqliteChatRepository },
    {
      provide: GUEST_RATE_LIMITER,
      useFactory: () => new SlidingWindowLimiter(20, TEN_MINUTES),
    },
    {
      provide: OWNER_RATE_LIMITER,
      useFactory: () => new SlidingWindowLimiter(120, TEN_MINUTES),
    },
    BuildChatContextUseCase,
    GuestChatUseCase,
    OwnerChatUseCase,
    ChatQueryService,
    MediaService,
    BingHtmlSearchProvider,
    TavilySearchProvider,
    {
      provide: WEB_SEARCH_PROVIDER_TOKEN,
      useFactory: (bing: BingHtmlSearchProvider, tavily: TavilySearchProvider) => {
        const kind = resolveWebSearchProviderKind(loadAiConfig());
        if (kind === 'tavily') {
          return tavily;
        }
        if (kind === 'bing') {
          return bing;
        }
        return null;
      },
      inject: [BingHtmlSearchProvider, TavilySearchProvider],
    },
    WebSearchService,
    WebToolsService,
    MemoryToolsService,
  ],
})
export class ChatModule {}
