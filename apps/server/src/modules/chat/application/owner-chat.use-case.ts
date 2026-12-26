import crypto from 'crypto';

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import {
  requestsPrivateVisibility,
  resolveContentVisibility,
} from '../../../common/personal-sensitive';
import { loadAiConfig } from '../../../config/ai-config';
import {
  type KnowledgeRepository,
  KNOWLEDGE_REPOSITORY,
} from '../../knowledge/domain/knowledge.models';
import {
  CHAT_REPOSITORY,
  type ChatMessageRecord,
  type ChatRepository,
  type MediaAssetRecord,
} from '../domain/chat.models';
import { resolveRepliedAt, resolveSentAt } from '../domain/message-timing';
import {
  DeepSeekClient,
  ToolsUnsupportedError,
  type LlmMessage,
} from '../infrastructure/deepseek.client';
import { SseStream } from '../infrastructure/sse-stream';

import {
  BuildChatContextUseCase,
  appendAttachmentContext,
  extractAttachmentDescriptors,
  type ChatHistoryTurn,
} from './build-chat-context.use-case';
import { OWNER_RATE_LIMITER } from './chat.tokens';
import { MemoryToolsService } from './memory-tools.service';
import { WebToolsService, describeToolCall } from './web-tools.service';

import type { SlidingWindowLimiter } from '../../../common/rate-limit/limiters';
import type {
  AuditActor,
  MediaAssetView,
  MessageContentPart,
  OwnerAccountView,
  Visibility,
} from '@personal-profile/shared';
import type { Request, Response } from 'express';

export interface OwnerChatInput {
  conversationId?: string;
  clientMessageId: string;
  text?: string;
  attachmentIds?: string[];
}

const MAX_OWNER_TEXT_CHARS = 20000;
const MAX_ATTACHMENTS = 5;
const MAX_TOOL_ROUNDS = 3;
const MAX_TOOL_CALLS_PER_ROUND = 4;

/** 规范化工具参数用于同轮去重：按 key 排序后序列化，非法 JSON 退化为原文 */
function normalizeToolArguments(raw: string): string {
  try {
    const parsed: unknown = JSON.parse(raw || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      return JSON.stringify(
        Object.keys(record)
          .sort()
          .map((key) => [key, record[key]])
      );
    }
  } catch {
    // 非法 JSON 按原文比较
  }
  return raw.trim();
}

/** 截取标题：按 code point 取前 30 个字符 */
export function truncateTitle(text: string): string {
  return Array.from(text.replace(/\s+/g, ' ').trim()).slice(0, 30).join('').trim();
}

/** 提取文本中出现的 http/https 链接（去重，保持出现顺序） */
export function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"'）)】]+/g) ?? [];
  const urls: string[] = [];
  for (const match of matches) {
    const cleaned = match.replace(/[.,;!?]+$/, '');
    const normalized = cleaned.replace(/[.,;!?]+$/, '');
    try {
      const url = new URL(normalized);
      if (
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        !urls.includes(url.toString())
      ) {
        urls.push(url.toString());
      }
    } catch {
      // 忽略不合法 URL
    }
  }
  return urls;
}

function hashText(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function toMediaView(media: MediaAssetRecord): MediaAssetView {
  return {
    id: media.id,
    kind: media.kind,
    originalName: media.originalName,
    mimeType: media.mimeType,
    sizeBytes: media.sizeBytes,
    width: media.width,
    height: media.height,
    durationMs: media.durationMs,
    path: `/api/media/${media.id}`,
    createdAt: media.createdAt,
  };
}

function toAttachmentPart(media: MediaAssetRecord): MessageContentPart {
  return {
    type: media.kind,
    mediaId: media.id,
    path: `/api/media/${media.id}`,
    originalName: media.originalName,
    mimeType: media.mimeType,
    sizeBytes: media.sizeBytes,
    width: media.width,
    height: media.height,
    durationMs: media.durationMs,
  };
}

/** 本人对话：会话与消息先落库、长期记忆来源与入库任务同事务写入、SSE 流式、结束激活入库任务 */
@Injectable()
export class OwnerChatUseCase {
  constructor(
    @Inject(CHAT_REPOSITORY) private readonly chat: ChatRepository,
    @Inject(KNOWLEDGE_REPOSITORY) private readonly knowledge: KnowledgeRepository,
    @Inject(OWNER_RATE_LIMITER) private readonly limiter: SlidingWindowLimiter,
    private readonly deepseek: DeepSeekClient,
    private readonly context: BuildChatContextUseCase,
    private readonly webTools: WebToolsService,
    private readonly memoryTools: MemoryToolsService
  ) {}

  async execute(
    owner: OwnerAccountView,
    input: OwnerChatInput,
    req: Request,
    res: Response
  ): Promise<void> {
    if (!this.limiter.consume(`owner:${owner.id}`)) {
      throw new HttpException('对话太频繁，请稍后再试', HttpStatus.TOO_MANY_REQUESTS);
    }

    const text = typeof input.text === 'string' ? input.text.trim() : '';
    const attachmentIds = Array.isArray(input.attachmentIds)
      ? [
          ...new Set(
            input.attachmentIds.filter(
              (id): id is string => typeof id === 'string' && id.length > 0
            )
          ),
        ]
      : [];
    const clientMessageId =
      typeof input.clientMessageId === 'string' ? input.clientMessageId.trim() : '';

    if (!clientMessageId) {
      throw new BadRequestException('缺少消息标识 clientMessageId');
    }
    if (text.length > MAX_OWNER_TEXT_CHARS) {
      throw new BadRequestException('单条消息不能超过 20000 字符');
    }
    if (attachmentIds.length > MAX_ATTACHMENTS) {
      throw new BadRequestException('单条消息最多关联 5 个附件');
    }
    if (!text && attachmentIds.length === 0) {
      throw new BadRequestException('消息内容不能为空');
    }

    const existingUserMessage = this.chat.findMessageByClientMessageId(clientMessageId);
    if (existingUserMessage) {
      await this.replayExistingTurn(owner, existingUserMessage, req, res);
      return;
    }

    const mediaById = new Map(
      this.chat.findMediaByIds(attachmentIds).map((media) => [media.id, media])
    );
    const attachments: MediaAssetRecord[] = [];
    for (const id of attachmentIds) {
      const media = mediaById.get(id);
      if (!media || media.ownerId !== owner.id || media.messageId !== null) {
        throw new BadRequestException('附件不存在或已被使用');
      }
      attachments.push(media);
    }

    let existingConversation = null;
    if (input.conversationId) {
      existingConversation = this.chat.findConversationById(input.conversationId);
      if (!existingConversation || existingConversation.ownerId !== owner.id) {
        throw new NotFoundException('会话不存在');
      }
    }
    if (!this.deepseek.isConfigured()) {
      throw new ServiceUnavailableException('AI 服务未配置');
    }

    const config = loadAiConfig();
    const actor: AuditActor = { id: owner.id, name: owner.displayName };
    const title =
      (text ? truncateTitle(text) : truncateTitle(attachments[0]?.originalName ?? '')) || '新对话';
    const urls = extractUrls(text);
    const userParts: MessageContentPart[] = [];
    if (text) {
      userParts.push({ type: 'text', text });
    }
    for (const url of urls) {
      try {
        userParts.push({ type: 'link', url, title: url, domain: new URL(url).hostname });
      } catch {
        // 已在 extractUrls 校验，忽略异常
      }
    }
    for (const media of attachments) {
      userParts.push(toAttachmentPart(media));
    }

    const now = Date.now();
    const messagePrivate = requestsPrivateVisibility(text);
    const attachmentVisibilities = new Map<string, Visibility>();
    for (const media of attachments) {
      attachmentVisibilities.set(
        media.id,
        messagePrivate ? 'owner' : resolveContentVisibility({ text, fileName: media.originalName })
      );
    }
    const turn = this.chat.transaction(() => {
      const conversation =
        existingConversation ?? this.chat.createConversation({ ownerId: owner.id, title, actor });

      const userMessage = this.chat.createMessage({
        conversationId: conversation.id,
        role: 'user',
        status: 'completed',
        contentText: text,
        contentParts: userParts,
        clientMessageId,
        model: null,
        actor,
      });
      const assistantMessage = this.chat.createMessage({
        conversationId: conversation.id,
        role: 'assistant',
        status: 'streaming',
        contentText: '',
        contentParts: [],
        clientMessageId: null,
        model: config.deepseekChatModel,
        actor,
      });
      this.chat.linkMediaToMessage(attachmentIds, userMessage.id, actor);
      this.chat.updateConversationAfterMessage(
        conversation.id,
        { lastMessageAt: now, messageCountDelta: 2 },
        actor
      );

      const createSource = (source: {
        sourceType: string;
        sourceRefId: string;
        title: string;
        rawText: string;
        extractedText: string;
        url: string | null;
        mimeType: string | null;
        contentHash: string;
        visibility: Visibility;
      }): void => {
        const created = this.knowledge.createMemorySource({
          ...source,
          messageId: userMessage.id,
          actor,
        });
        this.knowledge.createIngestJob(
          { targetType: 'memory', targetId: created.id, type: 'chunk', nextRunAt: null },
          actor
        );
      };

      if (text) {
        createSource({
          sourceType: 'text',
          sourceRefId: userMessage.id,
          title: truncateTitle(text) || '本人文本记录',
          rawText: text,
          extractedText: '',
          url: null,
          mimeType: null,
          contentHash: hashText(text),
          visibility: messagePrivate ? 'owner' : resolveContentVisibility({ text }),
        });
      }
      urls.forEach((url, index) => {
        createSource({
          sourceType: 'link',
          sourceRefId: `${userMessage.id}:link:${index}`,
          title: url,
          rawText: url,
          extractedText: '',
          url,
          mimeType: null,
          contentHash: hashText(url),
          visibility: messagePrivate ? 'owner' : resolveContentVisibility({ text: url }),
        });
      });
      for (const media of attachments) {
        const visibility = attachmentVisibilities.get(media.id) ?? 'public';
        this.chat.updateMediaVisibility(media.id, visibility, actor);
        createSource({
          sourceType: media.kind === 'file' ? 'file' : media.kind,
          sourceRefId: media.id,
          title: media.originalName,
          rawText: text,
          extractedText: '',
          url: null,
          mimeType: media.mimeType,
          contentHash: hashText(`${media.id}:${text}`),
          visibility,
        });
      }

      return {
        conversation: existingConversation ?? conversation,
        userMessage,
        assistantMessage,
      };
    });

    const { conversation, userMessage, assistantMessage } = turn;
    const sse = new SseStream(res, req);
    const startedAt = Date.now();
    let accumulated = '';

    try {
      sse.send('meta', {
        conversationId: conversation.id,
        userMessageId: userMessage.id,
        assistantMessageId: assistantMessage.id,
        title: conversation.title,
        createdAt: userMessage.createdAt,
        refused: false,
      });

      const history: ChatHistoryTurn[] = this.chat
        .listMessages(conversation.id)
        .filter((message) => {
          if (
            message.id === userMessage.id ||
            message.id === assistantMessage.id ||
            message.status !== 'completed'
          ) {
            return false;
          }
          return (
            message.contentText.trim().length > 0 ||
            extractAttachmentDescriptors(message.contentParts).length > 0
          );
        })
        .slice(-20)
        .map((message) => {
          const sentAt = resolveSentAt(message);
          const repliedAt = resolveRepliedAt(message);
          const turn: ChatHistoryTurn = {
            role: message.role,
            content: appendAttachmentContext(
              message.contentText,
              extractAttachmentDescriptors(message.contentParts)
            ),
          };
          if (sentAt !== null) {
            turn.sentAt = sentAt;
          }
          if (repliedAt !== null) {
            turn.repliedAt = repliedAt;
          }
          return turn;
        });

      const currentAttachments = attachments.map((media) => ({
        type: media.kind,
        originalName: media.originalName,
        mimeType: media.mimeType,
        sizeBytes: media.sizeBytes,
        width: media.width,
        height: media.height,
        durationMs: media.durationMs,
      }));
      const messages = await this.context.buildOwner(text, history, currentAttachments);
      await this.generateAnswer(messages, sse, actor, (delta) => {
        accumulated += delta;
        sse.send('delta', { text: delta });
      });

      this.chat.updateMessage(
        assistantMessage.id,
        {
          status: 'completed',
          contentText: accumulated,
          contentParts: [{ type: 'text', text: accumulated }],
          tokenCount: Math.ceil(accumulated.length / 2),
          latencyMs: Date.now() - startedAt,
        },
        actor
      );
      sse.send('done', {
        messageId: assistantMessage.id,
        finishedAt: Date.now(),
      });
    } catch (error) {
      const aborted = sse.signal.aborted || (error instanceof Error && error.name === 'AbortError');
      const parts: MessageContentPart[] = accumulated ? [{ type: 'text', text: accumulated }] : [];
      if (aborted) {
        this.chat.updateMessage(
          assistantMessage.id,
          {
            status: 'aborted',
            contentText: accumulated,
            contentParts: parts,
            latencyMs: Date.now() - startedAt,
          },
          actor
        );
      } else {
        console.warn(
          `[chat] 本人对话上游失败：${error instanceof Error ? error.message : 'unknown'}`
        );
        this.chat.updateMessage(
          assistantMessage.id,
          {
            status: 'failed',
            contentText: accumulated,
            contentParts: parts,
            errorCode: 'upstream_error',
            latencyMs: Date.now() - startedAt,
          },
          actor
        );
        sse.send('error', {
          code: 'UPSTREAM_ERROR',
          message: 'AI 回复暂时不可用，请稍后重试',
        });
      }
    } finally {
      try {
        this.knowledge.activateJobsForMessage(userMessage.id, Date.now());
      } catch (error) {
        console.warn(
          `[chat] 激活入库任务失败：${error instanceof Error ? error.message : 'unknown'}`
        );
      }
      sse.close();
    }
  }

  /**
   * 生成回答：工具调用循环（最多 3 轮、每轮最多 4 次、同轮重复复用），
   * 工具结果只存在于当轮内存消息列表，不写入数据库；模型不支持工具时降级为普通流式回答。
   */
  private async generateAnswer(
    messages: LlmMessage[],
    sse: SseStream,
    actor: AuditActor,
    onDelta: (delta: string) => void
  ): Promise<void> {
    const definitions = [...this.webTools.definitions(), ...this.memoryTools.definitions()];
    if (definitions.length === 0) {
      await this.deepseek.streamChat(messages, sse.signal, onDelta);
      return;
    }
    let emitted = false;
    const emit = (delta: string): void => {
      emitted = true;
      onDelta(delta);
    };
    try {
      let current: LlmMessage[] = messages;
      const cache = new Map<string, string>();
      for (let round = 1; round <= MAX_TOOL_ROUNDS; round += 1) {
        const result = await this.deepseek.streamChatWithTools(
          current,
          definitions,
          sse.signal,
          emit
        );
        if (result.toolCalls.length === 0) {
          return;
        }
        const calls = result.toolCalls.slice(0, MAX_TOOL_CALLS_PER_ROUND);
        current = [...current, { role: 'assistant', content: result.content, tool_calls: calls }];
        for (const call of calls) {
          const cacheKey = `${call.name}\u0000${normalizeToolArguments(call.arguments)}`;
          const cached = cache.get(cacheKey);
          if (cached !== undefined) {
            current = [...current, { role: 'tool', tool_call_id: call.id, content: cached }];
            continue;
          }
          const isMemoryTool = this.memoryTools.handles(call.name);
          const detail = isMemoryTool
            ? this.memoryTools.describe(call.arguments)
            : describeToolCall(call.name, call.arguments);
          sse.send('tool', { name: call.name, status: 'start', detail });
          const outcome = isMemoryTool
            ? await this.memoryTools.execute(call, actor)
            : await this.webTools.execute(call, sse.signal);
          cache.set(cacheKey, outcome.content);
          sse.send('tool', {
            name: call.name,
            status: outcome.ok ? 'done' : 'error',
            detail,
          });
          current = [...current, { role: 'tool', tool_call_id: call.id, content: outcome.content }];
        }
      }
      // 达到轮次上限后不再允许调用工具，强制文本收尾
      await this.deepseek.streamChatWithTools(current, definitions, sse.signal, emit, {
        toolChoice: 'none',
      });
    } catch (error) {
      if (error instanceof ToolsUnsupportedError && !emitted) {
        console.warn('[chat] 当前模型不支持工具调用，降级为普通流式回答');
        await this.deepseek.streamChat(messages, sse.signal, onDelta);
        return;
      }
      throw error;
    }
  }

  /** 相同 clientMessageId 重放：不新建消息，返回已存在标识与内容 */
  private async replayExistingTurn(
    owner: OwnerAccountView,
    userMessage: ChatMessageRecord,
    req: Request,
    res: Response
  ): Promise<void> {
    const conversation = this.chat.findConversationById(userMessage.conversationId);
    if (!conversation || conversation.ownerId !== owner.id) {
      throw new BadRequestException('消息标识已存在');
    }
    const messages = this.chat.listMessages(conversation.id);
    const assistantMessage =
      messages.find(
        (message) =>
          message.role === 'assistant' &&
          message.id !== userMessage.id &&
          message.createdAt >= userMessage.createdAt
      ) ?? null;

    const sse = new SseStream(res, req);
    try {
      sse.send('meta', {
        conversationId: conversation.id,
        userMessageId: userMessage.id,
        assistantMessageId: assistantMessage?.id,
        title: conversation.title,
        createdAt: userMessage.createdAt,
        refused: false,
      });
      if (assistantMessage?.contentText) {
        sse.send('delta', { text: assistantMessage.contentText });
      }
      sse.send('done', {
        messageId: assistantMessage?.id,
        finishedAt: Date.now(),
      });
    } finally {
      sse.close();
    }
  }
}

export { toMediaView };
