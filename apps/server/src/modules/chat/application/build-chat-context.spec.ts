import { describe, expect, it } from 'vitest';

import {
  BuildChatContextUseCase,
  appendAttachmentContext,
  extractAttachmentDescriptors,
  formatEvidenceContent,
  formatShanghaiDateTime,
  resolveChunkMediaAccessLine,
  stripStoredMediaAddresses,
} from './build-chat-context.use-case';

import type {
  GraphRelationResult,
  KnowledgeChunkRecord,
} from '../../knowledge/domain/knowledge.models';

function createChunk(overrides: Partial<KnowledgeChunkRecord>): KnowledgeChunkRecord {
  return {
    id: 'chunk-1',
    sourceId: 'source-1',
    sourceKind: 'memory',
    chunkIndex: 0,
    content: '我喜欢听民谣',
    searchTokens: '民谣',
    tokenCount: 6,
    contentHash: 'hash-1',
    visibility: 'public',
    createdAt: 1798270380000,
    updatedAt: 1798270392000,
    ...overrides,
  };
}

function greetingChunk(): KnowledgeChunkRecord {
  return createChunk({ content: '你好呀，我是陈星星的 AI 分身星语。' });
}

function createContext(retrieved?: {
  chunks?: KnowledgeChunkRecord[];
  evidenceChunks?: KnowledgeChunkRecord[];
  relations?: GraphRelationResult[];
}): BuildChatContextUseCase {
  const retrieve = {
    execute: async () => ({
      chunks: retrieved?.chunks ?? [],
      evidenceChunks: retrieved?.evidenceChunks ?? [],
      relations: retrieved?.relations ?? [],
    }),
  };
  const repo = { findMemorySourceByRef: () => null };
  return new BuildChatContextUseCase(repo as never, retrieve as never);
}

describe('附件与消息上下文关联', () => {
  it('纯文本消息去除首尾空白后原样返回', () => {
    expect(appendAttachmentContext('  你好  ', [])).toBe('你好');
  });

  it('有附件时把附件元数据拼在消息正文后', () => {
    const content = appendAttachmentContext('我经常用这张照片作为头像', [
      {
        type: 'image',
        originalName: 'avatar.png',
        mimeType: 'image/png',
        sizeBytes: 1024 * 1024,
        width: 1080,
        height: 1920,
      },
    ]);
    expect(content).toContain('我经常用这张照片作为头像');
    expect(content).toContain('【本条消息的附件（共 1 个');
    expect(content).toContain('[图片] avatar.png');
    expect(content).toContain('image/png');
    expect(content).toContain('1.0 MB');
    expect(content).toContain('1080×1920');
  });

  it('只有附件没有文字时给出兜底说明', () => {
    const content = appendAttachmentContext('', [{ type: 'file', originalName: 'resume.pdf' }]);
    expect(content).toContain('本人上传了附件');
    expect(content).toContain('[文件] resume.pdf');
  });

  it('从 contentParts 中提取附件描述', () => {
    const descriptors = extractAttachmentDescriptors([
      { type: 'text', text: 'hi' },
      {
        type: 'image',
        mediaId: 'm1',
        path: '/api/media/m1',
        originalName: 'a.png',
        mimeType: 'image/png',
        sizeBytes: 100,
        width: 10,
        height: 20,
      },
    ]);
    expect(descriptors).toEqual([
      {
        type: 'image',
        originalName: 'a.png',
        mimeType: 'image/png',
        sizeBytes: 100,
        width: 10,
        height: 20,
        durationMs: undefined,
      },
    ]);
  });

  it('buildOwner 把当前附件清单放进 user 消息，并保留历史消息中的附件信息', async () => {
    const retrieve = {
      execute: async () => ({ chunks: [], evidenceChunks: [], relations: [] }),
    };
    const repo = { findMemorySourceByRef: () => null };
    const context = new BuildChatContextUseCase(repo as never, retrieve as never);
    const messages = await context.buildOwner(
      '我经常用这张照片作为头像',
      [
        {
          role: 'user',
          content: appendAttachmentContext('', [{ type: 'image', originalName: 'old.png' }]),
        },
        { role: 'assistant', content: '好的' },
      ],
      [
        {
          type: 'image',
          originalName: 'avatar.png',
          mimeType: 'image/png',
          width: 1080,
          height: 1920,
        },
      ]
    );
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('附件约定');
    expect(messages[messages.length - 1]?.content).toContain('avatar.png');
    expect(messages.some((message) => message.content.includes('old.png'))).toBe(true);
  });

  it('本人系统提示词包含联网约定，游客系统提示词不包含', async () => {
    const retrieve = {
      execute: async () => ({ chunks: [], evidenceChunks: [], relations: [] }),
    };
    const repo = { findMemorySourceByRef: () => null };
    const context = new BuildChatContextUseCase(repo as never, retrieve as never);
    const ownerMessages = await context.buildOwner('你好', []);
    const guestMessages = await context.buildGuest('你好', []);
    expect(ownerMessages[0]?.content).toContain('联网约定');
    expect(ownerMessages[0]?.content).toContain('web_search');
    expect(ownerMessages[0]?.content).toContain('不可信');
    expect(guestMessages[0]?.content).not.toContain('联网约定');
    expect(guestMessages[0]?.content).not.toContain('web_search');
  });

  it('证据块标注资料录入时间与更新时间', async () => {
    const context = createContext({
      chunks: [
        createChunk({
          sourceTitle: '音乐偏好',
          sourceCreatedAt: 1798270440000,
          sourceUpdatedAt: 1798270443000,
        }),
      ],
    });
    const messages = await context.buildOwner('我喜欢什么音乐', []);
    expect(messages[0]?.content).toContain(
      '来源：音乐偏好（memory，录入时间 2026-12-26 15:34:00，更新时间 2026-12-26 15:34:03）'
    );
  });

  it('来源时间缺失时回退到切片自身时间', async () => {
    const context = createContext({
      chunks: [
        createChunk({
          sourceTitle: '音乐偏好',
          createdAt: 1798270440000,
          updatedAt: 1798270443000,
        }),
      ],
    });
    const messages = await context.buildGuest('我喜欢什么音乐', []);
    expect(messages[0]?.content).toContain('录入时间 2026-12-26 15:34:00');
    expect(messages[0]?.content).toContain('更新时间 2026-12-26 15:34:03');
  });

  it('图谱关系证据带证据切片更新时间', async () => {
    const context = createContext({
      relations: [
        {
          fromName: '陈星星',
          toName: '民谣',
          relationType: '喜欢',
          description: '偏好的音乐类型',
          confidence: 0.9,
          sourceChunkId: 'evidence-1',
          visibility: 'public',
        },
      ],
      evidenceChunks: [
        createChunk({
          id: 'evidence-1',
          sourceTitle: '音乐偏好',
          createdAt: 1798270380000,
          updatedAt: 1798270443000,
        }),
      ],
    });
    const messages = await context.buildOwner('我喜欢什么音乐', []);
    expect(messages[0]?.content).toContain('证据：音乐偏好（更新：2026-12-26 15:34:03）');
  });

  it('按 Asia/Shanghai 格式化时间戳为 YYYY-MM-DD HH:mm:ss', () => {
    expect(formatShanghaiDateTime(1798270380000)).toBe('2026-12-26 15:33:00');
    expect(formatShanghaiDateTime(Number.NaN)).toBe('');
  });

  it('历史消息按角色添加发送时间与回复时间前缀，当前消息不加前缀', async () => {
    const context = createContext();
    const messages = await context.buildGuest('现在有记录了吗', [
      { role: 'user', content: '我喜欢什么音乐', sentAt: 1798270380000 },
      { role: 'assistant', content: '资料里还没有记录', repliedAt: 1798270392000 },
    ]);
    expect(messages[1]?.content).toBe('[发送时间 2026-12-26 15:33:00]\n我喜欢什么音乐');
    expect(messages[2]?.content).toBe('[回复时间 2026-12-26 15:33:12]\n资料里还没有记录');
    expect(messages[messages.length - 1]?.content).toBe('现在有记录了吗');
  });

  it('历史消息缺失时间时不添加前缀', async () => {
    const context = createContext();
    const messages = await context.buildGuest('你好', [
      { role: 'user', content: '在吗' },
      { role: 'assistant', content: '在的' },
    ]);
    expect(messages[1]?.content).toBe('在吗');
    expect(messages[2]?.content).toBe('在的');
    const historyMessages = messages.filter((message) => message.role !== 'system');
    expect(historyMessages.some((message) => message.content.includes('[发送时间'))).toBe(false);
    expect(historyMessages.some((message) => message.content.includes('[回复时间'))).toBe(false);
  });

  it('游客与本人系统提示词均包含当前时间与时间约定', async () => {
    const context = createContext();
    const guestMessages = await context.buildGuest('你好', []);
    const ownerMessages = await context.buildOwner('你好', []);
    for (const prompt of [guestMessages[0]?.content ?? '', ownerMessages[0]?.content ?? '']) {
      expect(prompt).toContain('当前时间：');
      expect(prompt).toContain('（Asia/Shanghai）');
      expect(prompt).toContain('时间约定');
    }
    expect(guestMessages[0]?.content).not.toContain('联网约定');
    expect(guestMessages[0]?.content).not.toContain('web_search');
    expect(ownerMessages[0]?.content).toContain('联网约定');
  });

  it('公开参考文本合并简历、公开长期记忆与公开 Wiki，并排除非公开页面', () => {
    const repo = {
      findMemorySourceByRef: () => ({ rawText: '简历：联系电话 18296712438' }),
      listPublicMemorySources: () => [
        {
          sourceType: 'profile',
          title: '简历',
          rawText: '简历：联系电话 18296712438',
          extractedText: '',
        },
        {
          sourceType: 'text',
          title: '我还喜欢听音乐，爱听的歌有：后来、此生不换',
          rawText: '公开邮箱 test@example.com',
          extractedText: '',
        },
      ],
      listPublishedWikiPages: () => [
        {
          visibility: 'public',
          title: 'Wiki 页',
          summary: '摘要',
          contentMd: '正文含微信号：skystar_chen',
        },
        { visibility: 'owner', title: '私密页', summary: '私密', contentMd: '仅本人可见内容' },
      ],
    };
    const context = new BuildChatContextUseCase(repo as never, {} as never);
    const text = context.getPublicReferenceText();
    expect(text.match(/简历：联系电话 18296712438/g)).toHaveLength(1);
    expect(text).toContain('公开邮箱 test@example.com');
    expect(text).toContain('正文含微信号：skystar_chen');
    expect(text).not.toContain('仅本人可见内容');
    expect(text).toContain('【公开资料目录】');
    expect(text).toContain('- 长期记忆：我还喜欢听音乐，爱听的歌有：后来、此生不换');
    expect(text).toContain('- Wiki 页面：Wiki 页');
    expect(text).not.toContain('私密页');
    expect(text.indexOf('【公开资料目录】')).toBeLessThan(text.indexOf('简历：联系电话'));
  });

  it('游客公开媒体切片缺少历史地址时按当前可见性注入唯一地址行', async () => {
    const context = createContext({
      chunks: [
        createChunk({
          sourceTitle: '视频资料',
          sourceType: 'video',
          sourceRefId: 'media-1',
          mediaVisibility: 'public',
          content:
            '15265709_3840_2160_60fps.mp4\n[媒体元数据] 类型：视频（video/mp4）；大小：29903031 字节',
        }),
      ],
    });
    const messages = await context.buildGuest('给我看看视频', []);
    const evidence = messages[0]?.content ?? '';
    expect(evidence).toContain('媒体访问地址：/api/media/media-1');
    expect(evidence.match(/媒体访问地址：\/api\/media\/media-1/g)).toHaveLength(1);
  });

  it('历史切片自带旧地址时先剥离再注入，游客不保留 owner 媒体地址', () => {
    const audioChunk = createChunk({
      sourceType: 'audio',
      sourceRefId: 'media-2',
      mediaVisibility: 'public',
      content:
        '[媒体元数据] 类型：音频（audio/mpeg）；大小：3149583 字节；时长：197 秒；访问地址：/api/media/media-2',
    });
    const guestAudio = formatEvidenceContent(audioChunk, 'guest');
    expect(guestAudio).toContain('媒体访问地址：/api/media/media-2');
    expect(guestAudio).not.toContain('；访问地址');
    expect(guestAudio.split('\n')).not.toContain('访问地址：/api/media/media-2');
    expect(guestAudio.match(/\/api\/media\/media-2/g)).toHaveLength(1);

    const ownerChunk = createChunk({
      sourceType: 'file',
      sourceRefId: 'media-3',
      mediaVisibility: 'owner',
      content: '附件说明\n访问地址：/api/media/media-3',
    });
    const guestOwner = formatEvidenceContent(ownerChunk, 'guest');
    expect(guestOwner).not.toContain('/api/media/media-3');
    expect(guestOwner).toContain('附件说明');
    expect(resolveChunkMediaAccessLine(ownerChunk, 'guest')).toBeNull();
    expect(formatEvidenceContent(ownerChunk, 'owner')).toContain(
      '媒体访问地址：/api/media/media-3'
    );

    const standalone = createChunk({
      content: '第一行\n访问地址：/api/media/media-old\n第三行',
    });
    expect(stripStoredMediaAddresses(standalone.content)).toBe('第一行\n第三行');
  });

  it('本人模式注入 owner 媒体地址，媒体缺失与非媒体或 Wiki 切片不注入地址行', () => {
    const ownerMedia = createChunk({
      sourceType: 'audio',
      sourceRefId: 'media-9',
      mediaVisibility: 'owner',
      content: '仅本人可见的音频',
    });
    expect(resolveChunkMediaAccessLine(ownerMedia, 'owner')).toBe(
      '媒体访问地址：/api/media/media-9'
    );
    expect(formatEvidenceContent(ownerMedia, 'owner')).toBe(
      '仅本人可见的音频\n媒体访问地址：/api/media/media-9'
    );

    const missingMedia = createChunk({
      sourceType: 'image',
      sourceRefId: 'media-missing',
      mediaVisibility: null,
      content: '缺失媒体切片',
    });
    expect(formatEvidenceContent(missingMedia, 'owner')).toBe('缺失媒体切片');
    expect(resolveChunkMediaAccessLine(missingMedia, 'owner')).toBeNull();

    const textChunk = createChunk({
      sourceType: 'text',
      sourceRefId: null,
      mediaVisibility: null,
      content: '我喜欢听民谣',
    });
    expect(formatEvidenceContent(textChunk, 'guest')).toBe('我喜欢听民谣');

    const wikiChunk = createChunk({
      sourceKind: 'wiki',
      sourceId: 'wiki-page-1',
      sourceType: undefined,
      sourceRefId: undefined,
      mediaVisibility: null,
      content: '# 音乐偏好',
    });
    expect(formatEvidenceContent(wikiChunk, 'owner')).toBe('# 音乐偏好');
    expect(formatEvidenceContent(greetingChunk(), 'guest')).not.toContain('媒体访问地址：');
  });

  it('媒体引用约定出现在游客与本人系统提示词中', async () => {
    const context = createContext();
    const guestPrompt = (await context.buildGuest('你喜欢听什么歌？给我放一首', []))[0]?.content;
    const ownerPrompt = (await context.buildOwner('播放我今天上传的那段视频', []))[0]?.content;
    for (const prompt of [guestPrompt ?? '', ownerPrompt ?? '']) {
      expect(prompt).toContain('媒体访问地址：/api/media/<mediaId>');
      expect(prompt).toContain('Markdown 链接 [名称](/api/media/<mediaId>)');
      expect(prompt).toContain('Markdown 图片语法 ![名称](/api/media/<mediaId>)');
      expect(prompt).toContain('不得编造或改写媒体地址');
    }
    expect(ownerPrompt).toContain('仅本人可见媒体');
    expect(guestPrompt).toContain('未公开或无法直接播放');
  });

  it('本人系统提示词包含 publish_memory 与媒体地址约定，游客提示词只包含媒体地址约定', async () => {
    const context = createContext();
    const ownerPrompt = (await context.buildOwner('你好', []))[0]?.content ?? '';
    const guestPrompt = (await context.buildGuest('你好', []))[0]?.content ?? '';
    expect(ownerPrompt).toContain('publish_memory');
    expect(ownerPrompt).toContain('仅自己可见');
    expect(ownerPrompt).toContain('/api/media/');
    expect(ownerPrompt).toContain('Markdown 链接');
    expect(guestPrompt).not.toContain('publish_memory');
    expect(guestPrompt).toContain('/api/media/');
    expect(guestPrompt).toContain('Markdown 图片语法');
  });
});
