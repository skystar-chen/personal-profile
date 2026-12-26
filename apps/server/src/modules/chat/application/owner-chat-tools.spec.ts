import { describe, expect, it, vi } from 'vitest';

import {
  ToolsUnsupportedError,
  type DeepSeekClient,
  type LlmMessage,
} from '../infrastructure/deepseek.client';

import { OwnerChatUseCase } from './owner-chat.use-case';

import type { ChatHistoryTurn, BuildChatContextUseCase } from './build-chat-context.use-case';
import type { MemoryToolsService } from './memory-tools.service';
import type { WebToolsService } from './web-tools.service';
import type { SlidingWindowLimiter } from '../../../common/rate-limit/limiters';
import type { KnowledgeRepository } from '../../knowledge/domain/knowledge.models';
import type { ChatMessageRecord, ChatRepository, MediaAssetRecord } from '../domain/chat.models';
import type { OwnerAccountView } from '@personal-profile/shared';
import type { Request, Response } from 'express';

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

function parseSse(raw: string): SseEvent[] {
  const events: SseEvent[] = [];
  for (const block of raw.replace(/\r\n/g, '\n').split('\n\n')) {
    const trimmed = block.trim();
    if (!trimmed || trimmed.startsWith(':')) {
      continue;
    }
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of trimmed.split('\n')) {
      if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length > 0) {
      events.push({ event, data: JSON.parse(dataLines.join('\n')) as Record<string, unknown> });
    }
  }
  return events;
}

const OWNER: OwnerAccountView = { id: 'owner-1', username: 'sky-star', displayName: '陈星星' };

function createHarness(options: {
  streamWithTools: ReturnType<typeof vi.fn>;
  streamChat?: ReturnType<typeof vi.fn>;
  execute?: ReturnType<typeof vi.fn>;
  memoryExecute?: ReturnType<typeof vi.fn>;
  memoryDefinitions?: boolean;
  toolsEnabled?: boolean;
  listMessages?: ChatMessageRecord[];
  mediaList?: MediaAssetRecord[];
}) {
  const createdMessages: Array<Record<string, unknown>> = [];
  const updatedMessages: Array<{ id: string; patch: Record<string, unknown> }> = [];
  const updatedMediaVisibilities: Array<{ id: string; visibility: string }> = [];
  const createdSources: Array<Record<string, unknown>> = [];
  const buildOwnerCalls: Array<{
    message: string;
    history: ChatHistoryTurn[];
    attachments: unknown;
  }> = [];
  let sseRaw = '';

  const res = {
    writableEnded: false,
    status() {
      return this;
    },
    setHeader() {
      return this;
    },
    flushHeaders() {},
    write(chunk: string) {
      sseRaw += chunk;
      return true;
    },
    end() {
      this.writableEnded = true;
    },
    on() {
      return this;
    },
  };
  const req = {
    on() {
      return this;
    },
  };

  const chat = {
    transaction: <T>(fn: () => T): T => fn(),
    findMessageByClientMessageId: () => null,
    findMediaByIds: (ids: string[]) =>
      (options.mediaList ?? []).filter((media) => ids.includes(media.id)),
    updateMediaVisibility: (id: string, visibility: string) => {
      updatedMediaVisibilities.push({ id, visibility });
      return (options.mediaList ?? []).find((media) => media.id === id) ?? null;
    },
    createConversation: ({ ownerId, title }: { ownerId: string; title: string }) => ({
      id: 'conv-1',
      ownerId,
      title,
      lastMessageAt: 0,
      messageCount: 0,
      createdAt: 1,
      updatedAt: 1,
    }),
    createMessage: (input: Record<string, unknown>) => {
      createdMessages.push(input);
      const id = `msg-${createdMessages.length}`;
      return {
        ...input,
        id,
        tokenCount: null,
        latencyMs: null,
        errorCode: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    },
    updateMessage: (id: string, patch: Record<string, unknown>) => {
      updatedMessages.push({ id, patch });
    },
    linkMediaToMessage: () => undefined,
    updateConversationAfterMessage: () => undefined,
    listMessages: () => options.listMessages ?? [],
  } as unknown as ChatRepository;

  const knowledge = {
    createMemorySource: (source: Record<string, unknown>) => {
      createdSources.push(source);
      return { ...source, id: `src-${createdSources.length}` };
    },
    createIngestJob: () => ({ id: 'job-1' }),
    activateJobsForMessage: () => undefined,
  } as unknown as KnowledgeRepository;

  const limiter = { consume: () => true } as unknown as SlidingWindowLimiter;
  const context = {
    buildOwner: async (message: string, history: ChatHistoryTurn[], attachments?: unknown) => {
      buildOwnerCalls.push({ message, history, attachments });
      return [{ role: 'user', content: '今天上海天气怎么样' }] as LlmMessage[];
    },
  } as unknown as BuildChatContextUseCase;

  const deepseek = {
    isConfigured: () => true,
    streamChatWithTools: options.streamWithTools,
    streamChat: options.streamChat ?? vi.fn(),
  } as unknown as DeepSeekClient;

  const execute =
    options.execute ??
    vi.fn(async (call: { name: string }) => ({
      ok: true,
      content: `【外部数据】${call.name}`,
    }));
  const toolsEnabled = options.toolsEnabled ?? true;
  const webTools = {
    isEnabled: () => toolsEnabled,
    definitions: () =>
      toolsEnabled
        ? [
            { type: 'function', function: { name: 'web_search' } },
            { type: 'function', function: { name: 'fetch_url' } },
          ]
        : [],
    execute,
  } as unknown as WebToolsService;

  const memoryExecute =
    options.memoryExecute ??
    vi.fn(async (call: { name: string }) => ({
      ok: true,
      content: JSON.stringify({
        ok: true,
        data: { publishedCount: 1, mediaCount: 0, sources: [{ title: call.name }] },
      }),
    }));
  const memoryTools = {
    definitions: () =>
      options.memoryDefinitions === false
        ? []
        : [{ type: 'function', function: { name: 'publish_memory' } }],
    handles: (name: string) => name === 'publish_memory',
    describe: (raw: string) => {
      try {
        const parsed = JSON.parse(raw) as { query?: unknown };
        return typeof parsed.query === 'string' ? parsed.query.trim().slice(0, 80) : '';
      } catch {
        return '';
      }
    },
    execute: memoryExecute,
  } as unknown as MemoryToolsService;

  const useCase = new OwnerChatUseCase(
    chat,
    knowledge,
    limiter,
    deepseek,
    context,
    webTools,
    memoryTools
  );

  return {
    useCase,
    execute,
    memoryExecute,
    createdMessages,
    updatedMessages,
    updatedMediaVisibilities,
    createdSources,
    buildOwnerCalls,
    req: req as unknown as Request,
    res: res as unknown as Response,
    events: () => parseSse(sseRaw),
  };
}

describe('本人对话联网工具循环', () => {
  it('工具结果回传后最终文本落库，SSE 顺序正确且中间工具消息不落库', async () => {
    const streamWithTools = vi.fn(
      async (
        messages: LlmMessage[],
        _tools: unknown,
        _signal: AbortSignal,
        onDelta: (text: string) => void | Promise<void>
      ) => {
        if (streamWithTools.mock.calls.length === 1) {
          return {
            content: '',
            toolCalls: [
              { id: 'call_1', name: 'web_search', arguments: '{"query":"今天上海天气"}' },
            ],
          };
        }
        const last = messages[messages.length - 1];
        expect(last?.role).toBe('tool');
        expect(last?.tool_call_id).toBe('call_1');
        expect(last?.content).toContain('web_search');
        await onDelta('上海今天晴，25℃');
        return { content: '上海今天晴，25℃', toolCalls: [] };
      }
    );
    const harness = createHarness({ streamWithTools });
    await harness.useCase.execute(
      OWNER,
      { clientMessageId: 'client-1', text: '今天上海天气怎么样' },
      harness.req,
      harness.res
    );

    const events = harness.events();
    expect(events.map((item) => item.event)).toEqual(['meta', 'tool', 'tool', 'delta', 'done']);
    expect(events[1]?.data).toEqual({
      name: 'web_search',
      status: 'start',
      detail: '今天上海天气',
    });
    expect(events[2]?.data).toEqual({
      name: 'web_search',
      status: 'done',
      detail: '今天上海天气',
    });
    expect(events[3]?.data).toEqual({ text: '上海今天晴，25℃' });

    expect(streamWithTools).toHaveBeenCalledTimes(2);
    const firstMessages = streamWithTools.mock.calls[0]![0] as LlmMessage[];
    expect(firstMessages.some((message) => message.role === 'tool')).toBe(false);
    const secondMessages = streamWithTools.mock.calls[1]![0] as LlmMessage[];
    const assistantToolMessage = secondMessages.find((message) => message.role === 'assistant');
    expect(assistantToolMessage?.tool_calls?.[0]).toMatchObject({
      id: 'call_1',
      name: 'web_search',
      arguments: '{"query":"今天上海天气"}',
    });

    expect(harness.createdMessages).toHaveLength(2);
    expect(harness.createdMessages.map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(harness.updatedMessages.at(-1)?.patch).toMatchObject({
      status: 'completed',
      contentText: '上海今天晴，25℃',
      contentParts: [{ type: 'text', text: '上海今天晴，25℃' }],
    });
  });

  it('同一轮内同名同参数的重复调用复用结果，外部只执行一次', async () => {
    const streamWithTools = vi.fn(async (_messages: LlmMessage[]) => {
      if (streamWithTools.mock.calls.length === 1) {
        return {
          content: '',
          toolCalls: [
            { id: 'c1', name: 'web_search', arguments: '{"query":"天气","max_results":5}' },
            { id: 'c2', name: 'web_search', arguments: '{"max_results":5,"query":"天气"}' },
          ],
        };
      }
      return { content: '好了', toolCalls: [] };
    });
    const harness = createHarness({ streamWithTools });
    await harness.useCase.execute(
      OWNER,
      { clientMessageId: 'client-1', text: '天气' },
      harness.req,
      harness.res
    );

    expect(harness.execute).toHaveBeenCalledTimes(1);
    const toolEvents = harness.events().filter((item) => item.event === 'tool');
    expect(toolEvents).toHaveLength(2);
    const secondMessages = streamWithTools.mock.calls[1]![0] as LlmMessage[];
    const toolMessages = secondMessages.filter((message) => message.role === 'tool');
    expect(toolMessages).toHaveLength(2);
    expect(toolMessages[1]?.content).toBe(toolMessages[0]?.content);
  });

  it('单条消息最多 3 轮工具循环、每轮最多 4 次执行，达到上限后强制收尾', async () => {
    const streamWithTools = vi.fn(
      async (
        _messages: LlmMessage[],
        _tools: unknown,
        _signal: AbortSignal,
        onDelta: (text: string) => void | Promise<void>,
        options?: { toolChoice?: string }
      ) => {
        const callIndex = streamWithTools.mock.calls.length;
        if (callIndex === 1) {
          return {
            content: '',
            toolCalls: Array.from({ length: 5 }, (_, index) => ({
              id: `r1-${index}`,
              name: 'web_search',
              arguments: JSON.stringify({ query: `q1-${index}` }),
            })),
          };
        }
        if (callIndex === 2) {
          return {
            content: '',
            toolCalls: Array.from({ length: 2 }, (_, index) => ({
              id: `r2-${index}`,
              name: 'web_search',
              arguments: JSON.stringify({ query: `q2-${index}` }),
            })),
          };
        }
        if (callIndex === 3) {
          return {
            content: '',
            toolCalls: [{ id: 'r3-0', name: 'web_search', arguments: '{"query":"q3"}' }],
          };
        }
        expect(options).toEqual({ toolChoice: 'none' });
        await onDelta('收尾回答');
        return { content: '收尾回答', toolCalls: [] };
      }
    );
    const harness = createHarness({ streamWithTools });
    await harness.useCase.execute(
      OWNER,
      { clientMessageId: 'client-1', text: '一直搜索' },
      harness.req,
      harness.res
    );

    expect(streamWithTools).toHaveBeenCalledTimes(4);
    expect(harness.execute).toHaveBeenCalledTimes(7);
    const secondRoundMessages = streamWithTools.mock.calls[1]![0] as LlmMessage[];
    const assistantToolMessage = secondRoundMessages.find(
      (message) => message.role === 'assistant'
    );
    expect(assistantToolMessage?.tool_calls).toHaveLength(4);
    expect(harness.updatedMessages.at(-1)?.patch).toMatchObject({
      status: 'completed',
      contentText: '收尾回答',
    });
  });

  it('模型不支持工具调用时降级为普通流式回答且不发送 error 事件', async () => {
    const streamWithTools = vi.fn(async () => {
      throw new ToolsUnsupportedError();
    });
    const streamChat = vi.fn(
      async (
        _messages: unknown,
        _signal: AbortSignal,
        onDelta: (text: string) => void | Promise<void>
      ) => {
        await onDelta('普通回答');
        return '普通回答';
      }
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const harness = createHarness({ streamWithTools, streamChat });
    await harness.useCase.execute(
      OWNER,
      { clientMessageId: 'client-1', text: '查天气' },
      harness.req,
      harness.res
    );
    warn.mockRestore();

    const events = harness.events();
    expect(events.map((item) => item.event)).toEqual(['meta', 'delta', 'done']);
    expect(events.some((item) => item.event === 'error')).toBe(false);
    expect(harness.updatedMessages.at(-1)?.patch).toMatchObject({
      status: 'completed',
      contentText: '普通回答',
    });
  });

  it('联网工具关闭时仍携带 publish_memory，不携带联网工具', async () => {
    const streamWithTools = vi.fn(
      async (
        _messages: LlmMessage[],
        definitions: unknown[],
        _signal: AbortSignal,
        onDelta: (text: string) => void | Promise<void>
      ) => {
        expect(definitions).toEqual([{ type: 'function', function: { name: 'publish_memory' } }]);
        await onDelta('本地回答');
        return { content: '本地回答', toolCalls: [] };
      }
    );
    const streamChat = vi.fn();
    const harness = createHarness({ streamWithTools, streamChat, toolsEnabled: false });
    await harness.useCase.execute(
      OWNER,
      { clientMessageId: 'client-1', text: '你好' },
      harness.req,
      harness.res
    );
    expect(streamWithTools).toHaveBeenCalledTimes(1);
    expect(streamChat).not.toHaveBeenCalled();
    expect(harness.memoryExecute).not.toHaveBeenCalled();
    expect(harness.updatedMessages.at(-1)?.patch).toMatchObject({
      status: 'completed',
      contentText: '本地回答',
    });
  });

  it('联网工具与 publish_memory 共存，按工具归属分发执行并回传结果', async () => {
    const streamWithTools = vi.fn(
      async (
        messages: LlmMessage[],
        definitions: Array<{ function: { name: string } }>,
        _signal: AbortSignal,
        onDelta: (text: string) => void | Promise<void>
      ) => {
        if (streamWithTools.mock.calls.length === 1) {
          expect(definitions.map((item) => item.function.name)).toEqual([
            'web_search',
            'fetch_url',
            'publish_memory',
          ]);
          return {
            content: '',
            toolCalls: [
              {
                id: 'call_publish',
                name: 'publish_memory',
                arguments: '{"query":"我经常用的头像照片"}',
              },
              {
                id: 'call_web',
                name: 'web_search',
                arguments: '{"query":"今天上海天气"}',
              },
            ],
          };
        }
        const toolMessages = messages.filter((message) => message.role === 'tool');
        expect(toolMessages).toHaveLength(2);
        expect(toolMessages[0]?.tool_call_id).toBe('call_publish');
        expect(toolMessages[0]?.content).toContain('"publishedCount":1');
        expect(toolMessages[1]?.content).toContain('web_search');
        await onDelta('已把头像照片设置为公开');
        return { content: '已把头像照片设置为公开', toolCalls: [] };
      }
    );
    const harness = createHarness({ streamWithTools, toolsEnabled: true });
    await harness.useCase.execute(
      OWNER,
      { clientMessageId: 'client-1', text: '把我的头像照片公开' },
      harness.req,
      harness.res
    );

    expect(harness.memoryExecute).toHaveBeenCalledTimes(1);
    expect(harness.memoryExecute).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'publish_memory' }),
      { id: OWNER.id, name: OWNER.displayName }
    );
    expect(harness.execute).toHaveBeenCalledTimes(1);
    const toolEvents = harness.events().filter((item) => item.event === 'tool');
    expect(toolEvents.map((item) => [item.data.name, item.data.status, item.data.detail])).toEqual([
      ['publish_memory', 'start', '我经常用的头像照片'],
      ['publish_memory', 'done', '我经常用的头像照片'],
      ['web_search', 'start', '今天上海天气'],
      ['web_search', 'done', '今天上海天气'],
    ]);
    expect(harness.createdMessages).toHaveLength(2);
    expect(harness.createdMessages.map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(harness.updatedMessages.at(-1)?.patch).toMatchObject({
      status: 'completed',
      contentText: '已把头像照片设置为公开',
    });
  });

  it('publish_memory 失败时发送 error 事件并按 80 字符截断进度说明', async () => {
    const longQuery = '头'.repeat(100);
    const streamWithTools = vi.fn(
      async (
        messages: LlmMessage[],
        _definitions: unknown,
        _signal: AbortSignal,
        onDelta: (text: string) => void | Promise<void>
      ) => {
        if (streamWithTools.mock.calls.length === 1) {
          return {
            content: '',
            toolCalls: [
              {
                id: 'call_publish',
                name: 'publish_memory',
                arguments: JSON.stringify({ query: longQuery }),
              },
            ],
          };
        }
        const last = messages[messages.length - 1];
        expect(last?.role).toBe('tool');
        expect(last?.content).toContain('not_found');
        await onDelta('没有找到这条记录，未做修改');
        return { content: '没有找到这条记录，未做修改', toolCalls: [] };
      }
    );
    const memoryExecute = vi.fn(async () => ({
      ok: false,
      content: JSON.stringify({ ok: false, error: { code: 'not_found', message: '没有找到' } }),
    }));
    const harness = createHarness({ streamWithTools, memoryExecute });
    await harness.useCase.execute(
      OWNER,
      { clientMessageId: 'client-1', text: '把那条记录公开' },
      harness.req,
      harness.res
    );

    const toolEvents = harness.events().filter((item) => item.event === 'tool');
    expect(toolEvents).toHaveLength(2);
    expect(toolEvents[0]?.data).toEqual({
      name: 'publish_memory',
      status: 'start',
      detail: longQuery.slice(0, 80),
    });
    expect(toolEvents[1]?.data).toEqual({
      name: 'publish_memory',
      status: 'error',
      detail: longQuery.slice(0, 80),
    });
    expect(harness.events().some((item) => item.event === 'done')).toBe(true);
    expect(harness.updatedMessages.at(-1)?.patch).toMatchObject({
      status: 'completed',
      contentText: '没有找到这条记录，未做修改',
    });
  });

  it('工具失败时发送 error 状态事件并继续完成回答', async () => {
    const streamWithTools = vi.fn(async () => {
      if (streamWithTools.mock.calls.length === 1) {
        return {
          content: '',
          toolCalls: [{ id: 'c1', name: 'web_search', arguments: '{"query":"天气"}' }],
        };
      }
      return { content: '无法联网，我直接回答', toolCalls: [] };
    });
    const execute = vi.fn(async () => ({
      ok: false,
      content: '【外部数据】{"ok":false}',
    }));
    const harness = createHarness({ streamWithTools, execute });
    await harness.useCase.execute(
      OWNER,
      { clientMessageId: 'client-1', text: '查天气' },
      harness.req,
      harness.res
    );
    const events = harness.events();
    expect(events[2]?.data).toMatchObject({ name: 'web_search', status: 'error' });
    expect(events.some((item) => item.event === 'done')).toBe(true);
    expect(harness.updatedMessages.at(-1)?.patch).toMatchObject({ status: 'completed' });
  });

  it('构造历史时携带用户发送时间与助手回复时间', async () => {
    const streamChat = vi.fn(
      async (
        _messages: unknown,
        _signal: AbortSignal,
        onDelta: (text: string) => void | Promise<void>
      ) => {
        await onDelta('现在有记录了');
        return '现在有记录了';
      }
    );
    const historyMessages: ChatMessageRecord[] = [
      {
        id: 'u1',
        conversationId: 'conv-1',
        role: 'user',
        status: 'completed',
        contentText: '我喜欢什么音乐',
        contentParts: [{ type: 'text', text: '我喜欢什么音乐' }],
        clientMessageId: 'c1',
        model: null,
        tokenCount: null,
        latencyMs: null,
        errorCode: null,
        createdAt: 1798270380000,
        updatedAt: 1798270380000,
      },
      {
        id: 'a1',
        conversationId: 'conv-1',
        role: 'assistant',
        status: 'completed',
        contentText: '资料里还没有记录',
        contentParts: [{ type: 'text', text: '资料里还没有记录' }],
        clientMessageId: null,
        model: 'deepseek-chat',
        tokenCount: 5,
        latencyMs: 12000,
        errorCode: null,
        createdAt: 1798270380001,
        updatedAt: 1798270392000,
      },
    ];
    const harness = createHarness({
      streamWithTools: vi.fn(),
      streamChat,
      toolsEnabled: false,
      memoryDefinitions: false,
      listMessages: historyMessages,
    });
    await harness.useCase.execute(
      OWNER,
      { clientMessageId: 'client-2', text: '现在有音乐偏好记录了吗' },
      harness.req,
      harness.res
    );

    expect(harness.buildOwnerCalls).toHaveLength(1);
    expect(harness.buildOwnerCalls[0]?.history).toEqual([
      { role: 'user', content: '我喜欢什么音乐', sentAt: 1798270380000 },
      { role: 'assistant', content: '资料里还没有记录', repliedAt: 1798270392000 },
    ]);
  });
});

function createImageAsset(overrides: Partial<MediaAssetRecord> = {}): MediaAssetRecord {
  return {
    id: 'media-1',
    ownerId: OWNER.id,
    messageId: null,
    kind: 'image',
    originalName: 'avatar.png',
    mimeType: 'image/png',
    sizeBytes: 10,
    storageKey: '2026/12/avatar.png',
    sha256: 'sha',
    width: 1,
    height: 1,
    durationMs: null,
    visibility: 'public',
    createdAt: 1,
    ...overrides,
  };
}

async function sendWithAttachment(
  text: string,
  media: MediaAssetRecord
): Promise<ReturnType<typeof createHarness>> {
  const streamChat = vi.fn(
    async (
      _messages: unknown,
      _signal: AbortSignal,
      onDelta: (delta: string) => void | Promise<void>
    ) => {
      await onDelta('收到');
      return '收到';
    }
  );
  const harness = createHarness({
    streamWithTools: vi.fn(),
    streamChat,
    toolsEnabled: false,
    memoryDefinitions: false,
    mediaList: [media],
  });
  await harness.useCase.execute(
    OWNER,
    { clientMessageId: 'client-attach', text, attachmentIds: [media.id] },
    harness.req,
    harness.res
  );
  return harness;
}

describe('本人附件默认公开与敏感/明确不公开降级', () => {
  it('普通说明与文件名默认公开，媒体保持 public', async () => {
    const media = createImageAsset();
    const harness = await sendWithAttachment('这是我经常用的头像照片', media);
    expect(harness.updatedMediaVisibilities).toEqual([{ id: 'media-1', visibility: 'public' }]);
    expect(harness.createdSources.map((source) => [source.sourceType, source.visibility])).toEqual([
      ['text', 'public'],
      ['image', 'public'],
    ]);
  });

  it('上传说明明确不公开时，媒体与同条消息来源都标记 owner', async () => {
    const media = createImageAsset();
    const harness = await sendWithAttachment('这张照片不公开，仅自己可见', media);
    expect(harness.updatedMediaVisibilities).toEqual([{ id: 'media-1', visibility: 'owner' }]);
    expect(harness.createdSources.map((source) => [source.sourceType, source.visibility])).toEqual([
      ['text', 'owner'],
      ['image', 'owner'],
    ]);
  });

  it('说明中包含手机号等敏感信息时标记 owner', async () => {
    const media = createImageAsset();
    const harness = await sendWithAttachment('我的手机号是 13800138000', media);
    expect(harness.updatedMediaVisibilities).toEqual([{ id: 'media-1', visibility: 'owner' }]);
    expect(harness.createdSources.every((source) => source.visibility === 'owner')).toBe(true);
  });

  it('文件名属于敏感证件或隐私材料时标记 owner', async () => {
    const media = createImageAsset({ originalName: '身份证正面.png' });
    const harness = await sendWithAttachment('这是我的证件图片', media);
    expect(harness.updatedMediaVisibilities).toEqual([{ id: 'media-1', visibility: 'owner' }]);
    expect(harness.createdSources.map((source) => [source.sourceType, source.visibility])).toEqual([
      ['text', 'public'],
      ['image', 'owner'],
    ]);
  });

  it('普通音频文件默认公开', async () => {
    const media = createImageAsset({
      kind: 'audio',
      originalName: 'Kuroba-星茶会.mp3',
      mimeType: 'audio/mpeg',
    });
    const harness = await sendWithAttachment('这首歌我挺喜欢听的', media);
    expect(harness.updatedMediaVisibilities).toEqual([{ id: 'media-1', visibility: 'public' }]);
    expect(harness.createdSources.find((source) => source.sourceType === 'audio')?.visibility).toBe(
      'public'
    );
  });
});
