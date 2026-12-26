import { Inject, Injectable } from '@nestjs/common';

import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
  type MemorySourceRecord,
} from '../../knowledge/domain/knowledge.models';

import type { ToolExecutionOutcome } from './web-tools.service';
import type { LlmToolCall, LlmToolDefinition } from '../infrastructure/deepseek.client';
import type { AuditActor } from '@personal-profile/shared';

const MAX_QUERY_CHARS = 100;
const MAX_KEYWORDS = 5;
const MAX_KEYWORD_CHARS = 30;
const MAX_MATCHES = 10;
const MAX_DETAIL_CHARS = 80;
const MEDIA_SOURCE_TYPES = new Set(['image', 'audio', 'video', 'file']);

const PUBLISH_MEMORY_DEFINITION: LlmToolDefinition = {
  type: 'function',
  function: {
    name: 'publish_memory',
    description:
      '把已录入的长期记忆（含关联的媒体文件）设置为公开，使游客可以检索并访问。仅在本人明确要求将某条记录公开时调用。',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: '用于匹配记忆的 1 至 5 个关键词，用空格分隔，每个关键词 1 至 30 字符',
        },
      },
      required: ['query'],
    },
  },
};

interface ParsedQuery {
  query: string;
  keywords: string[];
}

function parseArguments(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // 非法 JSON 视为参数无效
  }
  return null;
}

function parseQuery(raw: string): ParsedQuery | null {
  const args = parseArguments(raw);
  if (!args || typeof args.query !== 'string') {
    return null;
  }
  const query = args.query.trim();
  if (query.length < 1 || query.length > MAX_QUERY_CHARS) {
    return null;
  }
  const keywords = query.split(/\s+/).filter((keyword) => keyword.length > 0);
  if (keywords.length < 1 || keywords.length > MAX_KEYWORDS) {
    return null;
  }
  if (keywords.some((keyword) => keyword.length > MAX_KEYWORD_CHARS)) {
    return null;
  }
  return { query, keywords };
}

/** 本人对话的长期记忆可见性工具：把匹配到的记录（含媒体文件）标记为公开 */
@Injectable()
export class MemoryToolsService {
  constructor(@Inject(KNOWLEDGE_REPOSITORY) private readonly repo: KnowledgeRepository) {}

  definitions(): LlmToolDefinition[] {
    return [PUBLISH_MEMORY_DEFINITION];
  }

  handles(name: string): boolean {
    return name === 'publish_memory';
  }

  describe(rawArguments: string): string {
    const args = parseArguments(rawArguments);
    if (!args || typeof args.query !== 'string') {
      return '';
    }
    return args.query.trim().slice(0, MAX_DETAIL_CHARS);
  }

  async execute(call: LlmToolCall, actor: AuditActor): Promise<ToolExecutionOutcome> {
    const failure = (code: string, message: string): ToolExecutionOutcome => ({
      ok: false,
      content: JSON.stringify({ ok: false, error: { code, message } }),
    });
    if (!this.handles(call.name)) {
      return failure('unknown_tool', '未知工具，无法执行');
    }
    const parsed = parseQuery(call.arguments);
    if (!parsed) {
      return failure('invalid_arguments', '参数格式不正确');
    }
    const matches = this.repo.searchMemorySourcesByKeywords(parsed.keywords, MAX_MATCHES + 1);
    if (matches.length === 0) {
      return failure('not_found', '没有找到匹配的长期记忆，请换一组关键词');
    }
    if (matches.length > MAX_MATCHES) {
      return failure(
        'too_many_matches',
        `匹配到 ${matches.length} 条记录，超过单次公开上限 ${MAX_MATCHES} 条，请收窄关键词`
      );
    }
    try {
      const published = this.repo.publishMemorySources(
        matches.map((source) => source.id),
        actor
      );
      const publishedIdSet = new Set(published.sourceIds);
      const sources = matches
        .filter((source) => publishedIdSet.has(source.id))
        .map((source) => ({
          title: source.title,
          sourceType: source.sourceType,
          mediaPath: this.resolveMediaPath(source),
        }));
      return {
        ok: true,
        content: JSON.stringify({
          ok: true,
          data: {
            publishedCount: sources.length,
            mediaCount: published.mediaIds.length,
            sources,
          },
        }),
      };
    } catch {
      return failure('update_failed', '更新公开状态失败，请稍后重试');
    }
  }

  private resolveMediaPath(source: MemorySourceRecord): string | null {
    if (!source.sourceRefId || !MEDIA_SOURCE_TYPES.has(source.sourceType)) {
      return null;
    }
    return `/api/media/${source.sourceRefId}`;
  }
}
