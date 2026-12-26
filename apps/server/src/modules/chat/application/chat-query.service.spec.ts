import { describe, expect, it } from 'vitest';

import { ChatQueryService } from './chat-query.service';

import type { ChatMessageRecord, ChatRepository } from '../domain/chat.models';

function createMessage(overrides: Partial<ChatMessageRecord>): ChatMessageRecord {
  return {
    id: 'msg-1',
    conversationId: 'conv-1',
    role: 'user',
    status: 'completed',
    contentText: '',
    contentParts: [],
    clientMessageId: null,
    model: null,
    tokenCount: null,
    latencyMs: null,
    errorCode: null,
    createdAt: 1798270380000,
    updatedAt: 1798270380000,
    ...overrides,
  };
}

describe('本人消息视图时间字段', () => {
  const messages: ChatMessageRecord[] = [
    createMessage({
      id: 'user-1',
      role: 'user',
      status: 'completed',
      contentText: '我想听什么歌',
      createdAt: 1798270380000,
      updatedAt: 1798270380000,
    }),
    createMessage({
      id: 'assistant-1',
      role: 'assistant',
      status: 'completed',
      contentText: '资料里还没有记录',
      createdAt: 1798270380001,
      updatedAt: 1798270392000,
    }),
    createMessage({
      id: 'assistant-2',
      role: 'assistant',
      status: 'streaming',
      contentText: '',
      createdAt: 1798270440000,
      updatedAt: 1798270440000,
    }),
  ];
  const repo = {
    findConversationById: () => ({
      id: 'conv-1',
      ownerId: 'owner-1',
      title: '音乐偏好',
      lastMessageAt: 1798270440000,
      messageCount: messages.length,
      createdAt: 1798270380000,
      updatedAt: 1798270440000,
    }),
    listMessages: () => messages,
    listMediaByMessageIds: () => [],
  } as unknown as ChatRepository;
  const service = new ChatQueryService(repo);

  it('用户消息视图 sentAt 取 createdAt 且 repliedAt 为 null', () => {
    const result = service.getMessages('owner-1', 'conv-1');
    expect(result.messages[0]).toMatchObject({
      id: 'user-1',
      role: 'user',
      createdAt: 1798270380000,
      sentAt: 1798270380000,
      repliedAt: null,
    });
  });

  it('已完成助手消息视图 repliedAt 取 updatedAt 且 sentAt 为 null', () => {
    const result = service.getMessages('owner-1', 'conv-1');
    expect(result.messages[1]).toMatchObject({
      id: 'assistant-1',
      role: 'assistant',
      status: 'completed',
      createdAt: 1798270380001,
      updatedAt: 1798270392000,
      sentAt: null,
      repliedAt: 1798270392000,
    });
  });

  it('流式生成中的助手消息视图 repliedAt 为 null', () => {
    const result = service.getMessages('owner-1', 'conv-1');
    expect(result.messages[2]).toMatchObject({
      id: 'assistant-2',
      role: 'assistant',
      status: 'streaming',
      sentAt: null,
      repliedAt: null,
    });
  });
});
