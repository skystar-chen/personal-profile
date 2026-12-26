import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import {
  CHAT_REPOSITORY,
  type ChatMessageRecord,
  type ChatRepository,
  type MediaAssetRecord,
} from '../domain/chat.models';
import { resolveRepliedAt, resolveSentAt } from '../domain/message-timing';

import { toMediaView } from './owner-chat.use-case';

import type {
  ChatMessageView,
  ConversationListResponse,
  ConversationMessagesResponse,
  MessageContentPart,
} from '@personal-profile/shared';

function encodeCursor(lastMessageAt: number, id: string): string {
  return Buffer.from(`${lastMessageAt}|${id}`, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): { lastMessageAt: number; id: string } {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const index = raw.indexOf('|');
    if (index <= 0) {
      throw new Error('bad cursor');
    }
    const lastMessageAt = Number(raw.slice(0, index));
    const id = raw.slice(index + 1);
    if (!Number.isFinite(lastMessageAt) || !id) {
      throw new Error('bad cursor');
    }
    return { lastMessageAt, id };
  } catch {
    throw new BadRequestException('无效的分页游标');
  }
}

function toMessageView(message: ChatMessageRecord, media: MediaAssetRecord[]): ChatMessageView {
  let parts: MessageContentPart[] = message.contentParts;
  if ((!parts || parts.length === 0) && message.contentText) {
    parts = [{ type: 'text', text: message.contentText }];
  }
  return {
    id: message.id,
    conversationId: message.conversationId,
    role: message.role,
    status: message.status,
    contentText: message.contentText,
    contentParts: parts,
    errorCode: message.errorCode,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
    sentAt: resolveSentAt(message),
    repliedAt: resolveRepliedAt(message),
    attachments: media.map(toMediaView),
  };
}

/** 本人会话与消息查询：倒序分页、消息升序、时间字段均为毫秒数字 */
@Injectable()
export class ChatQueryService {
  constructor(@Inject(CHAT_REPOSITORY) private readonly chat: ChatRepository) {}

  listConversations(
    ownerId: string,
    limitRaw?: string,
    cursorRaw?: string
  ): ConversationListResponse {
    let limit = 20;
    if (limitRaw !== undefined) {
      const parsed = Number(limitRaw);
      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new BadRequestException('limit 必须为正整数');
      }
      limit = Math.min(parsed, 50);
    }
    const cursor = cursorRaw ? decodeCursor(cursorRaw) : null;
    const { items, hasMore } = this.chat.listConversations(ownerId, limit, cursor);
    const last = items[items.length - 1];
    return {
      items: items.map((item) => ({
        id: item.id,
        title: item.title,
        lastMessageAt: item.lastMessageAt,
        messageCount: item.messageCount,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
      nextCursor: hasMore && last ? encodeCursor(last.lastMessageAt, last.id) : null,
    };
  }

  getMessages(ownerId: string, conversationId: string): ConversationMessagesResponse {
    const conversation = this.chat.findConversationById(conversationId);
    if (!conversation || conversation.ownerId !== ownerId) {
      throw new NotFoundException('会话不存在');
    }
    const messages = this.chat.listMessages(conversationId);
    const allMedia = this.chat.listMediaByMessageIds(messages.map((message) => message.id));
    const mediaByMessage = new Map<string, MediaAssetRecord[]>();
    for (const media of allMedia) {
      if (!media.messageId) {
        continue;
      }
      const list = mediaByMessage.get(media.messageId) ?? [];
      list.push(media);
      mediaByMessage.set(media.messageId, list);
    }
    return {
      conversationId: conversation.id,
      title: conversation.title,
      messages: messages.map((message) =>
        toMessageView(message, mediaByMessage.get(message.id) ?? [])
      ),
    };
  }
}
