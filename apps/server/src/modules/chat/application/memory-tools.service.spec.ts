import { describe, expect, it, vi } from 'vitest';

import { MemoryToolsService } from './memory-tools.service';

import type {
  KnowledgeRepository,
  MemorySourceRecord,
} from '../../knowledge/domain/knowledge.models';
import type { AuditActor } from '@personal-profile/shared';

const ACTOR: AuditActor = { id: 'owner-1', name: '陈星星' };

function createSource(overrides: Partial<MemorySourceRecord> = {}): MemorySourceRecord {
  return {
    id: 'source-1',
    sourceType: 'text',
    sourceRefId: null,
    messageId: null,
    title: '我的头像照片',
    rawText: '我经常用的头像照片',
    extractedText: '',
    url: null,
    mimeType: null,
    visibility: 'owner',
    contentHash: 'hash',
    wikiDirty: 1,
    wikiCompiledAt: null,
    ingestStatus: 'ready',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function createService(overrides: Partial<KnowledgeRepository> = {}) {
  const search = vi.fn(() => [] as MemorySourceRecord[]);
  const publish = vi.fn((ids: string[]) => ({
    sourceIds: ids,
    chunkCount: 0,
    mediaIds: [] as string[],
    graphEdgeCount: 0,
    graphNodeCount: 0,
  }));
  const repo = {
    searchMemorySourcesByKeywords: search,
    publishMemorySources: publish,
    ...overrides,
  } as unknown as KnowledgeRepository;
  return { service: new MemoryToolsService(repo), search, publish };
}

describe('MemoryToolsService', () => {
  it('提供 publish_memory 工具定义、工具归属判断与进度说明', () => {
    const { service } = createService();
    const definitions = service.definitions();
    expect(definitions).toHaveLength(1);
    expect(definitions[0]?.function.name).toBe('publish_memory');
    expect(definitions[0]?.function.parameters?.required).toEqual(['query']);

    expect(service.handles('publish_memory')).toBe(true);
    expect(service.handles('web_search')).toBe(false);

    const longQuery = '头'.repeat(100);
    expect(service.describe(JSON.stringify({ query: longQuery }))).toBe(longQuery.slice(0, 80));
    expect(service.describe('not-json')).toBe('');
    expect(service.describe('{"query":123}')).toBe('');
  });

  it('参数非法时返回 invalid_arguments 且不查询、不写库', async () => {
    const cases = [
      'not-json',
      '{}',
      JSON.stringify({ query: '   ' }),
      JSON.stringify({ query: '头'.repeat(101) }),
      JSON.stringify({ query: '一 二 三 四 五 六' }),
      JSON.stringify({ query: `${'头'.repeat(31)} 照片` }),
    ];
    for (const raw of cases) {
      const { service, search, publish } = createService();
      const outcome = await service.execute(
        { id: 'call-1', name: 'publish_memory', arguments: raw },
        ACTOR
      );
      expect(outcome.ok).toBe(false);
      expect(JSON.parse(outcome.content)).toMatchObject({
        ok: false,
        error: { code: 'invalid_arguments' },
      });
      expect(search).not.toHaveBeenCalled();
      expect(publish).not.toHaveBeenCalled();
    }
  });

  it('没有匹配记录时返回 not_found 且不写库', async () => {
    const { service, publish } = createService();
    const outcome = await service.execute(
      { id: 'call-1', name: 'publish_memory', arguments: '{"query":"头 像"}' },
      ACTOR
    );
    expect(outcome.ok).toBe(false);
    expect(JSON.parse(outcome.content)).toEqual({
      ok: false,
      error: { code: 'not_found', message: expect.any(String) },
    });
    expect(publish).not.toHaveBeenCalled();
  });

  it('匹配超过 10 条时返回 too_many_matches 并带上匹配数量', async () => {
    const matches = Array.from({ length: 11 }, (_, index) =>
      createSource({ id: `source-${index}`, title: `头像照片 ${index}` })
    );
    const { service, publish } = createService({
      searchMemorySourcesByKeywords: vi.fn(() => matches),
    });
    const outcome = await service.execute(
      { id: 'call-1', name: 'publish_memory', arguments: '{"query":"头像 照片"}' },
      ACTOR
    );
    expect(outcome.ok).toBe(false);
    const parsed = JSON.parse(outcome.content) as {
      ok: boolean;
      error: { code: string; message: string };
    };
    expect(parsed.error.code).toBe('too_many_matches');
    expect(parsed.error.message).toContain('11');
    expect(publish).not.toHaveBeenCalled();
  });

  it('匹配成功时按空白拆分关键词并返回公开结果', async () => {
    const imageSource = createSource({
      id: 'source-image',
      sourceType: 'image',
      sourceRefId: 'media-9',
      title: '头像照片',
    });
    const textSource = createSource({
      id: 'source-text',
      sourceType: 'text',
      title: '头像说明',
    });
    const search = vi.fn(() => [imageSource, textSource]);
    const publish = vi.fn((ids: string[]) => ({
      sourceIds: ids,
      chunkCount: 3,
      mediaIds: ['media-9'],
      graphEdgeCount: 2,
      graphNodeCount: 2,
    }));
    const { service } = createService({
      searchMemorySourcesByKeywords: search,
      publishMemorySources: publish,
    });
    const outcome = await service.execute(
      { id: 'call-1', name: 'publish_memory', arguments: '{"query":"  头像   照片 "}' },
      ACTOR
    );
    expect(search).toHaveBeenCalledWith(['头像', '照片'], 11);
    expect(publish).toHaveBeenCalledWith(['source-image', 'source-text'], ACTOR);
    expect(outcome.ok).toBe(true);
    expect(JSON.parse(outcome.content)).toEqual({
      ok: true,
      data: {
        publishedCount: 2,
        mediaCount: 1,
        sources: [
          { title: '头像照片', sourceType: 'image', mediaPath: '/api/media/media-9' },
          { title: '头像说明', sourceType: 'text', mediaPath: null },
        ],
      },
    });
    expect(outcome.content.startsWith('【')).toBe(false);
  });

  it('写库异常时返回 update_failed', async () => {
    const { service } = createService({
      searchMemorySourcesByKeywords: vi.fn(() => [createSource()]),
      publishMemorySources: vi.fn(() => {
        throw new Error('db locked');
      }),
    });
    const outcome = await service.execute(
      { id: 'call-1', name: 'publish_memory', arguments: '{"query":"头像照片"}' },
      ACTOR
    );
    expect(outcome.ok).toBe(false);
    expect(JSON.parse(outcome.content)).toEqual({
      ok: false,
      error: { code: 'update_failed', message: expect.any(String) },
    });
  });
});
