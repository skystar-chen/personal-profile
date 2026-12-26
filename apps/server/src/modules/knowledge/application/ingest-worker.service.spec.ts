import { afterEach, describe, expect, it, vi } from 'vitest';

import { IngestWorkerService } from './ingest-worker.service';

import type { AiDbService } from '../../../database/ai/ai-db.service';
import type { DeepSeekClient } from '../../chat/infrastructure/deepseek.client';
import type {
  IngestJobRecord,
  KnowledgeChunkRecord,
  KnowledgeRepository,
  MemorySourceRecord,
} from '../domain/knowledge.models';
import type { OllamaEmbeddingClient } from '../infrastructure/ollama-embedding.client';
import type { SafeLinkFetcher } from '../infrastructure/safe-link-fetcher';
import type { TextExtractor } from '../infrastructure/text-extractor';
import type { TextTokenizer } from '../infrastructure/text-tokenizer';

vi.mock('../infrastructure/text-extractor', () => ({
  TextExtractor: class TextExtractor {},
}));

function createJob(): IngestJobRecord {
  return {
    id: 'job-1',
    targetType: 'memory',
    targetId: 'src-1',
    type: 'graph',
    status: 'running',
    attempts: 1,
    nextRunAt: null,
    errorMessage: null,
    createdAt: 1,
  };
}

function createSource(): MemorySourceRecord {
  return {
    id: 'src-1',
    sourceType: 'profile',
    sourceRefId: null,
    messageId: null,
    title: '陈星星个人简历',
    rawText: '简历正文',
    extractedText: '',
    url: null,
    mimeType: null,
    visibility: 'public',
    contentHash: 'hash-1',
    wikiDirty: 0,
    wikiCompiledAt: null,
    ingestStatus: 'embedded',
    createdAt: 1,
    updatedAt: 1,
  };
}

function createChunk(id: string, content: string): KnowledgeChunkRecord {
  return {
    id,
    sourceId: 'src-1',
    sourceKind: 'memory',
    chunkIndex: 0,
    content,
    searchTokens: '',
    tokenCount: 1,
    contentHash: `hash-${id}`,
    visibility: 'public',
    createdAt: 1,
    updatedAt: 1,
  };
}

interface WorkerMocks {
  service: IngestWorkerService;
  completeJson: ReturnType<typeof vi.fn>;
  completeJob: ReturnType<typeof vi.fn>;
  failJob: ReturnType<typeof vi.fn>;
  updateMemorySource: ReturnType<typeof vi.fn>;
}

function createWorker(chunks: KnowledgeChunkRecord[]): WorkerMocks {
  const completeJson = vi.fn();
  const completeJob = vi.fn();
  const failJob = vi.fn();
  const updateMemorySource = vi.fn();
  const repo = {
    claimJobs: vi.fn(() => [createJob()]),
    findMemorySourceById: vi.fn(() => createSource()),
    getChunksForSource: vi.fn(() => chunks),
    upsertGraphNode: vi.fn(),
    insertGraphEdge: vi.fn(),
    completeJob,
    failJob,
    updateMemorySource,
  } as unknown as KnowledgeRepository;
  const aiDb = {
    db: {
      prepare: vi.fn(() => ({ run: vi.fn() })),
    },
  } as unknown as AiDbService;
  const deepseek = {
    isConfigured: vi.fn(() => true),
    completeJson,
  } as unknown as DeepSeekClient;
  const service = new IngestWorkerService(
    repo,
    aiDb,
    {} as unknown as OllamaEmbeddingClient,
    deepseek,
    {} as unknown as SafeLinkFetcher,
    {} as unknown as TextExtractor,
    {} as unknown as TextTokenizer
  );
  return { service, completeJson, completeJob, failJob, updateMemorySource };
}

describe('IngestWorkerService 图谱抽取', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('图谱抽取传入 4000 预算与 90 秒超时，提示词约束实体与关系输出上限', async () => {
    const mocks = createWorker([createChunk('chunk-1', '切片正文')]);
    mocks.completeJson.mockResolvedValue({ entities: [], relations: [] });

    await mocks.service.runOnce();

    const calls = mocks.completeJson.mock.calls as Array<
      [string, string, { maxTokens: number; timeoutMs: number }]
    >;
    expect(calls).toHaveLength(1);
    const [systemPrompt, userPrompt, options] = calls[0]!;
    expect(systemPrompt).toContain('实体最多 10 个');
    expect(systemPrompt).toContain('关系最多 10 条');
    expect(systemPrompt).toContain('别名最多 2 个');
    expect(systemPrompt).toContain('不超过 40 字');
    expect(userPrompt).toBe('切片正文');
    expect(options).toEqual({ maxTokens: 4000, timeoutMs: 90000 });
    expect(mocks.completeJob).toHaveBeenCalledWith('job-1', expect.anything());
    expect(mocks.updateMemorySource).toHaveBeenCalledWith(
      'src-1',
      { ingestStatus: 'ready' },
      expect.anything()
    );
  });

  it('单个切片失败时继续处理剩余切片，任务成功且来源标记为 ready', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const mocks = createWorker([
      createChunk('chunk-1', '第一片'),
      createChunk('chunk-2', '第二片'),
    ]);
    mocks.completeJson
      .mockRejectedValueOnce(new Error('DeepSeek 输出被截断（finish_reason=length）'))
      .mockResolvedValueOnce({ entities: [], relations: [] });

    await mocks.service.runOnce();

    expect(mocks.completeJson).toHaveBeenCalledTimes(2);
    expect(mocks.completeJob).toHaveBeenCalledWith('job-1', expect.anything());
    expect(mocks.failJob).not.toHaveBeenCalled();
    expect(mocks.updateMemorySource).toHaveBeenCalledWith(
      'src-1',
      { ingestStatus: 'ready' },
      expect.anything()
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('切片 chunk-1 图谱抽取失败'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('图谱抽取部分完成'));
  });

  it('全部切片失败时任务按退避重试，且不将来源标记为 ready', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const mocks = createWorker([
      createChunk('chunk-1', '第一片'),
      createChunk('chunk-2', '第二片'),
    ]);
    mocks.completeJson.mockRejectedValue(new Error('DeepSeek 返回非法 JSON'));

    await mocks.service.runOnce();

    expect(mocks.completeJson).toHaveBeenCalledTimes(2);
    expect(mocks.completeJob).not.toHaveBeenCalled();
    expect(mocks.updateMemorySource).not.toHaveBeenCalled();
    expect(mocks.failJob).toHaveBeenCalledTimes(1);
    const [jobId, message, nextRunAt] = mocks.failJob.mock.calls[0] as [
      string,
      string,
      number | null,
      unknown,
    ];
    expect(jobId).toBe('job-1');
    expect(message).toContain('全部切片图谱抽取失败');
    expect(nextRunAt).toEqual(expect.any(Number));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('任务 graph 第 1 次执行失败'));
  });
});
