import fs from 'fs';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { SYSTEM_ACTOR } from '../../../common/audit';
import { AiDbService } from '../../../database/ai/ai-db.service';
import {
  AiNotConfiguredError,
  type DeepSeekClient,
} from '../../chat/infrastructure/deepseek.client';
import { SqliteKnowledgeRepository } from '../infrastructure/sqlite-knowledge.repository';
import { TextTokenizer } from '../infrastructure/text-tokenizer';

import { chunkText } from './chunker';
import { CompileWikiUseCase } from './compile-wiki.use-case';

import type Database from 'better-sqlite3';

interface MockLlmOptions {
  slugForBatch?: (batchIndex: number, sourceIds: string[]) => string;
  failWriteAtCall?: number;
  writerContent?: (slug: string, sourceIds: string[]) => string;
  onWrite?: (callIndex: number, slug: string, sourceIds: string[]) => void;
}

interface LatestRunRow {
  id: string;
  status: string;
  range_start_at: number;
  range_end_at: number;
  error_message: string | null;
  started_at: number;
  finished_at: number | null;
}

const HOUR = 60 * 60 * 1000;
const WEEK = 7 * 24 * HOUR;

function extractMatches(input: string, pattern: RegExp): string[] {
  const result: string[] = [];
  for (const match of input.matchAll(pattern)) {
    const value = match[1];
    if (value) {
      result.push(value);
    }
  }
  return result;
}

function createDeepSeekMock(): {
  client: DeepSeekClient;
  completeJson: Mock;
  isConfigured: Mock;
} {
  const completeJson = vi.fn();
  const isConfigured = vi.fn(() => true);
  return {
    client: { completeJson, isConfigured } as unknown as DeepSeekClient,
    completeJson,
    isConfigured,
  };
}

/** 安装规划与写作的默认模拟实现，返回每类调用计数 */
function installMockLlm(
  completeJson: Mock,
  options: MockLlmOptions = {}
): { getPlanCalls: () => number; getWriteCalls: () => number } {
  let planCalls = 0;
  let writeCalls = 0;
  completeJson.mockImplementation(
    async (systemPrompt: string, userPrompt: string): Promise<unknown> => {
      if (systemPrompt.includes('规划器')) {
        planCalls += 1;
        const ids = extractMatches(userPrompt, /^- id=([^｜\n]+)｜/gm);
        const slug = options.slugForBatch
          ? options.slugForBatch(planCalls, ids)
          : `page-${planCalls}`;
        return {
          pages: [
            { slug, title: `标题${planCalls}`, topic: 'other', sourceIds: ids, action: 'create' },
          ],
        };
      }
      writeCalls += 1;
      const slug = extractMatches(userPrompt, /页面 slug：(\S+)/g)[0] ?? '';
      const ids = extractMatches(userPrompt, /^\[来源:([^\]]+)\] 标题：/gm);
      if (options.failWriteAtCall && writeCalls === options.failWriteAtCall) {
        throw new Error('请求超时');
      }
      options.onWrite?.(writeCalls, slug, ids);
      const contentMd = options.writerContent
        ? options.writerContent(slug, ids)
        : `# ${slug}\n\n内容 [来源:${ids[0]}]`;
      return { summary: `${slug} 摘要`, contentMd };
    }
  );
  return {
    getPlanCalls: () => planCalls,
    getWriteCalls: () => writeCalls,
  };
}

function insertSource(
  db: Database.Database,
  input: { id: string; updatedAt: number; wikiDirty?: number; visibility?: 'public' | 'owner' }
): void {
  db.prepare(
    `INSERT INTO memory_source (
       id, source_type, source_ref_id, message_id, title, raw_text, extracted_text, url, mime_type,
       visibility, content_hash, wiki_dirty, wiki_compiled_at, ingest_status,
       created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
     ) VALUES (?, 'text', NULL, NULL, ?, ?, '', NULL, NULL, ?, ?, ?, NULL, 'ready',
       'system', '系统', ?, 'system', '系统', ?)`
  ).run(
    input.id,
    input.id,
    `${input.id} 的内容`,
    input.visibility ?? 'public',
    `hash-${input.id}`,
    input.wikiDirty ?? 1,
    input.updatedAt,
    input.updatedAt
  );
}

function getSourceRow(
  db: Database.Database,
  id: string
): { wiki_dirty: number; updated_at: number } {
  return db.prepare('SELECT wiki_dirty, updated_at FROM memory_source WHERE id = ?').get(id) as {
    wiki_dirty: number;
    updated_at: number;
  };
}

function latestRunRow(db: Database.Database): LatestRunRow {
  return db
    .prepare('SELECT * FROM wiki_compile_run ORDER BY started_at DESC, created_at DESC LIMIT 1')
    .get() as LatestRunRow;
}

function countRows(db: Database.Database, table: string): number {
  const row = db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get() as { total: number };
  return row.total;
}

describe('CompileWikiUseCase 时间范围补偿编译', () => {
  let tempDir: string;
  let dbService: AiDbService;
  let repo: SqliteKnowledgeRepository;
  let tokenizer: TextTokenizer;
  let mock: ReturnType<typeof createDeepSeekMock>;
  let useCase: CompileWikiUseCase;
  const originalDbPath = process.env.AI_DB_PATH;

  function setNow(ts: number): void {
    vi.setSystemTime(new Date(ts));
  }

  function seedRun(
    status: 'succeeded' | 'skipped' | 'failed',
    input: { startedAt: number; finishedAt: number; rangeStartAt: number; rangeEndAt: number }
  ): void {
    const run = repo.createWikiCompileRun({
      trigger: 'scheduled',
      status: 'running',
      changedSourceCount: 0,
      startedAt: input.startedAt,
      watermarkBefore: 0,
      rangeStartAt: input.rangeStartAt,
      rangeEndAt: input.rangeEndAt,
      actor: SYSTEM_ACTOR,
    });
    repo.finishWikiCompileRun(
      run.id,
      {
        status,
        finishedAt: input.finishedAt,
        watermarkAfter: status === 'failed' ? 0 : input.rangeEndAt,
        errorMessage: status === 'failed' ? '历史失败' : null,
      },
      SYSTEM_ACTOR
    );
  }

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-wiki-range-test-'));
    process.env.AI_DB_PATH = path.join(tempDir, 'ai.db');
    dbService = new AiDbService();
    repo = new SqliteKnowledgeRepository(dbService);
    tokenizer = new TextTokenizer();
    mock = createDeepSeekMock();
    useCase = new CompileWikiUseCase(repo, mock.client, tokenizer);
    vi.useFakeTimers({ toFake: ['Date'] });
    setNow(1800000000000);
  });

  afterEach(() => {
    vi.useRealTimers();
    dbService.onModuleDestroy();
    if (originalDbPath === undefined) {
      delete process.env.AI_DB_PATH;
    } else {
      process.env.AI_DB_PATH = originalDbPath;
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('成功编译记录范围并在下次运行接续上次终点', async () => {
    const previousEnd = 1804875180000;
    const previousStart = 1798270380000;
    seedRun('succeeded', {
      startedAt: previousEnd,
      finishedAt: previousEnd,
      rangeStartAt: previousStart,
      rangeEndAt: previousEnd,
    });
    insertSource(dbService.db, { id: 's1', updatedAt: previousEnd + 1000, wikiDirty: 1 });

    const firstTime = previousEnd + WEEK;
    setNow(firstTime);
    installMockLlm(mock.completeJson);

    const first = await useCase.execute('manual');
    expect(first.status).toBe('succeeded');
    expect(first.rangeStartAt).toBe(previousEnd);
    expect(first.rangeEndAt).toBe(firstTime);
    expect(first.changedSourceCount).toBe(1);
    expect(getSourceRow(dbService.db, 's1').wiki_dirty).toBe(0);
    expect(repo.listPublishedWikiPages()).toHaveLength(1);

    const secondTime = firstTime + WEEK;
    setNow(secondTime);
    mock.completeJson.mockClear();
    const second = await useCase.execute('scheduled');
    expect(second.status).toBe('skipped');
    expect(second.rangeStartAt).toBe(firstTime);
    expect(second.rangeEndAt).toBe(secondTime);
    expect(mock.completeJson).not.toHaveBeenCalled();
  });

  it.each([
    'DeepSeek HTTP 401',
    'DeepSeek HTTP 402',
    'DeepSeek HTTP 503',
    '请求超时',
    'Unexpected token < in JSON',
  ])('LLM 失败（%s）不推进范围且下次补偿包含失败期间来源', async (reason) => {
    const previousEnd = 1804875180000;
    seedRun('succeeded', {
      startedAt: previousEnd,
      finishedAt: previousEnd,
      rangeStartAt: 1798270380000,
      rangeEndAt: previousEnd,
    });
    const failedAt = 1811480000000;
    setNow(failedAt);
    const sourceUpdatedAt = failedAt - 1000;
    insertSource(dbService.db, { id: 's-failed-week', updatedAt: sourceUpdatedAt, wikiDirty: 1 });

    mock.completeJson.mockRejectedValue(new Error(reason));
    await expect(useCase.execute('manual')).rejects.toThrow(reason);

    const failedRun = latestRunRow(dbService.db);
    expect(failedRun.status).toBe('failed');
    expect(failedRun.range_start_at).toBe(previousEnd);
    expect(failedRun.range_end_at).toBe(failedAt);
    expect(failedRun.error_message).toContain(reason);
    expect(countRows(dbService.db, 'wiki_page')).toBe(0);
    expect(getSourceRow(dbService.db, 's-failed-week')).toEqual({
      wiki_dirty: 1,
      updated_at: sourceUpdatedAt,
    });
    expect(repo.findLatestWikiCompileBaseline()?.rangeEndAt).toBe(previousEnd);

    const recoveredAt = failedAt + WEEK;
    setNow(recoveredAt);
    mock.completeJson.mockReset();
    mock.isConfigured.mockReturnValue(true);
    installMockLlm(mock.completeJson);
    const recovered = await useCase.execute('scheduled');
    expect(recovered.status).toBe('succeeded');
    expect(recovered.rangeStartAt).toBe(previousEnd);
    expect(recovered.rangeEndAt).toBe(recoveredAt);
    expect(recovered.changedSourceCount).toBe(1);
    expect(repo.listPublishedWikiPages()).toHaveLength(1);
    expect(getSourceRow(dbService.db, 's-failed-week').wiki_dirty).toBe(0);
  });

  it('连续两周失败后第三次编译跨范围覆盖全部失败期间来源', async () => {
    const previousEnd = 1804875180000;
    seedRun('succeeded', {
      startedAt: previousEnd,
      finishedAt: previousEnd,
      rangeStartAt: 1798270380000,
      rangeEndAt: previousEnd,
    });
    const firstFailAt = previousEnd + WEEK;
    setNow(firstFailAt);
    insertSource(dbService.db, { id: 's-1', updatedAt: firstFailAt - 1000, wikiDirty: 1 });
    mock.completeJson.mockRejectedValue(new Error('DeepSeek HTTP 402'));
    await expect(useCase.execute('scheduled')).rejects.toThrow('DeepSeek HTTP 402');

    const secondFailAt = firstFailAt + WEEK;
    setNow(secondFailAt);
    insertSource(dbService.db, { id: 's-2', updatedAt: firstFailAt + 1000, wikiDirty: 1 });
    insertSource(dbService.db, { id: 's-3', updatedAt: secondFailAt - 1000, wikiDirty: 1 });
    mock.completeJson.mockRejectedValue(new Error('DeepSeek HTTP 503'));
    await expect(useCase.execute('scheduled')).rejects.toThrow('DeepSeek HTTP 503');

    const recoveredAt = secondFailAt + WEEK;
    setNow(recoveredAt);
    mock.completeJson.mockReset();
    mock.isConfigured.mockReturnValue(true);
    installMockLlm(mock.completeJson);
    const recovered = await useCase.execute('scheduled');
    expect(recovered.status).toBe('succeeded');
    expect(recovered.rangeStartAt).toBe(previousEnd);
    expect(recovered.rangeEndAt).toBe(recoveredAt);
    expect(recovered.changedSourceCount).toBe(3);
    const page = repo.listPublishedWikiPages()[0]!;
    expect(page.citations.slice().sort()).toEqual(['s-1', 's-2', 's-3']);
  });

  it('DeepSeek 未配置时失败并保留范围，AiNotConfiguredError 向调用方抛出', async () => {
    const previousEnd = 1804875180000;
    seedRun('succeeded', {
      startedAt: previousEnd,
      finishedAt: previousEnd,
      rangeStartAt: 1798270380000,
      rangeEndAt: previousEnd,
    });
    const failedAt = 1811480000000;
    setNow(failedAt);
    insertSource(dbService.db, { id: 's-unconfigured', updatedAt: failedAt - 1000, wikiDirty: 1 });
    mock.isConfigured.mockReturnValue(false);

    await expect(useCase.execute('manual')).rejects.toBeInstanceOf(AiNotConfiguredError);
    const run = latestRunRow(dbService.db);
    expect(run.status).toBe('failed');
    expect(run.error_message).toBe('AI 服务未配置');
    expect(run.range_start_at).toBe(previousEnd);
    expect(run.range_end_at).toBe(failedAt);
    expect(countRows(dbService.db, 'wiki_page')).toBe(0);
    expect(getSourceRow(dbService.db, 's-unconfigured').wiki_dirty).toBe(1);
  });

  it('错误信息超过 1000 字符时截断保存', async () => {
    const failedAt = 1811480000000;
    setNow(failedAt);
    insertSource(dbService.db, { id: 's-long', updatedAt: failedAt - 1000, wikiDirty: 1 });
    const longMessage = `DeepSeek HTTP 503 ${'错误'.repeat(800)}`;
    mock.completeJson.mockRejectedValue(new Error(longMessage));

    await expect(useCase.execute('manual')).rejects.toThrow();
    const run = latestRunRow(dbService.db);
    expect(run.status).toBe('failed');
    expect(run.error_message).toHaveLength(1000);
  });

  it('候选超过单批 30 条时循环覆盖全部来源且只发布一次', async () => {
    const now = 1811480000000;
    setNow(now);
    const ids: string[] = [];
    for (let index = 0; index < 65; index += 1) {
      const id = `source-${String(index + 1).padStart(2, '0')}`;
      ids.push(id);
      insertSource(dbService.db, {
        id,
        updatedAt: 1790000000000 + index * 1000,
        wikiDirty: 1,
      });
    }
    installMockLlm(mock.completeJson);
    const applySpy = vi.spyOn(repo, 'applyWikiCompile');

    const result = await useCase.execute('manual');
    expect(result.status).toBe('succeeded');
    expect(result.rangeStartAt).toBe(0);
    expect(result.rangeEndAt).toBe(now);
    expect(result.changedSourceCount).toBe(65);
    expect(applySpy).toHaveBeenCalledTimes(1);
    expect(mock.completeJson).toHaveBeenCalledTimes(6);

    const pages = repo.listPublishedWikiPages();
    expect(pages).toHaveLength(3);
    const cited = pages.flatMap((page) => page.citations).sort();
    expect(cited).toEqual(ids);
    expect(countRows(dbService.db, 'wiki_page')).toBe(3);
    const dirtyCount = dbService.db
      .prepare('SELECT COUNT(*) AS total FROM memory_source WHERE wiki_dirty = 1')
      .get() as { total: number };
    expect(dirtyCount.total).toBe(0);
  });

  it('第二片写作失败时整轮不发布、不清脏且范围不推进', async () => {
    const firstFailAt = 1811480000000;
    setNow(firstFailAt);
    const ids: string[] = [];
    for (let index = 0; index < 65; index += 1) {
      const id = `source-${String(index + 1).padStart(2, '0')}`;
      ids.push(id);
      insertSource(dbService.db, {
        id,
        updatedAt: 1790000000000 + index * 1000,
        wikiDirty: 1,
      });
    }
    installMockLlm(mock.completeJson, { failWriteAtCall: 2 });
    const applySpy = vi.spyOn(repo, 'applyWikiCompile');

    await expect(useCase.execute('manual')).rejects.toThrow('请求超时');
    expect(applySpy).not.toHaveBeenCalled();
    expect(countRows(dbService.db, 'wiki_page')).toBe(0);
    const run = latestRunRow(dbService.db);
    expect(run.status).toBe('failed');
    expect(run.range_start_at).toBe(0);
    expect(run.range_end_at).toBe(firstFailAt);
    expect(run.error_message).toContain('请求超时');
    expect(repo.findLatestWikiCompileBaseline()).toBeNull();
    const dirtyCount = dbService.db
      .prepare('SELECT COUNT(*) AS total FROM memory_source WHERE wiki_dirty = 1')
      .get() as { total: number };
    expect(dirtyCount.total).toBe(65);

    const retryAt = firstFailAt + WEEK;
    setNow(retryAt);
    mock.completeJson.mockReset();
    installMockLlm(mock.completeJson);
    const retried = await useCase.execute('manual');
    expect(retried.status).toBe('succeeded');
    expect(retried.rangeStartAt).toBe(0);
    expect(retried.rangeEndAt).toBe(retryAt);
    expect(retried.changedSourceCount).toBe(65);
  });

  it('无候选来源时写 skipped 推进范围且不调用 DeepSeek', async () => {
    const previousEnd = 1804875180000;
    seedRun('succeeded', {
      startedAt: previousEnd,
      finishedAt: previousEnd,
      rangeStartAt: 1798270380000,
      rangeEndAt: previousEnd,
    });
    const skippedAt = previousEnd + WEEK;
    setNow(skippedAt);
    insertSource(dbService.db, { id: 'old-clean', updatedAt: previousEnd, wikiDirty: 0 });

    const skipped = await useCase.execute('scheduled');
    expect(skipped.status).toBe('skipped');
    expect(skipped.rangeStartAt).toBe(previousEnd);
    expect(skipped.rangeEndAt).toBe(skippedAt);
    expect(skipped.changedSourceCount).toBe(0);
    expect(mock.completeJson).not.toHaveBeenCalled();
    expect(mock.isConfigured).not.toHaveBeenCalled();
    expect(countRows(dbService.db, 'wiki_page')).toBe(0);
    expect(repo.findLatestWikiCompileBaseline()?.rangeEndAt).toBe(skippedAt);

    insertSource(dbService.db, {
      id: 'after-skip',
      updatedAt: skippedAt + 1,
      wikiDirty: 0,
    });
    const nextAt = skippedAt + WEEK;
    setNow(nextAt);
    installMockLlm(mock.completeJson);
    const next = await useCase.execute('scheduled');
    expect(next.status).toBe('succeeded');
    expect(next.rangeStartAt).toBe(skippedAt);
    expect(next.rangeEndAt).toBe(nextAt);
    expect(next.changedSourceCount).toBe(1);
    expect(repo.listPublishedWikiPages()[0]?.citations).toEqual(['after-skip']);
  });

  it('同 slug 跨分片合并为单页面，正文与引用完整且切片按最终正文重建', async () => {
    const now = 1811480000000;
    setNow(now);
    for (let index = 0; index < 35; index += 1) {
      insertSource(dbService.db, {
        id: `source-${String(index + 1).padStart(2, '0')}`,
        updatedAt: 1790000000000 + index * 1000,
        wikiDirty: 1,
      });
    }
    installMockLlm(mock.completeJson, {
      slugForBatch: () => 'skills',
      writerContent: (_slug, sourceIds) => `# 技能\n\n内容 [来源:${sourceIds[0]}]`,
    });
    const applySpy = vi.spyOn(repo, 'applyWikiCompile');

    const result = await useCase.execute('manual');
    expect(result.status).toBe('succeeded');
    expect(result.changedSourceCount).toBe(35);
    expect(applySpy).toHaveBeenCalledTimes(1);

    const pages = repo.listPublishedWikiPages();
    expect(pages).toHaveLength(1);
    const page = pages[0]!;
    expect(page.slug).toBe('skills');
    expect(page.citations).toHaveLength(35);
    expect(page.citations).toContain('source-01');
    expect(page.citations).toContain('source-31');
    expect(page.citations).toContain('source-35');
    expect(page.contentMd).toContain('[来源:source-01]');
    expect(page.contentMd).toContain('[来源:source-31]');
    for (let index = 1; index <= 35; index += 1) {
      expect(page.contentMd).toContain(`[来源:source-${String(index).padStart(2, '0')}]`);
    }

    const chunks = repo.getChunksForSource(page.id, 'wiki');
    expect(chunks.map((chunk) => chunk.content)).toEqual(chunkText(page.contentMd));
  });

  it('编译期间来源被更新时不清除脏标记且下次仍纳入', async () => {
    const previousEnd = 1804875180000;
    seedRun('succeeded', {
      startedAt: previousEnd,
      finishedAt: previousEnd,
      rangeStartAt: 1798270380000,
      rangeEndAt: previousEnd,
    });
    const compileAt = previousEnd + WEEK;
    setNow(compileAt);
    insertSource(dbService.db, { id: 's-changing', updatedAt: compileAt - 1000, wikiDirty: 1 });
    const updatedDuringCompile = compileAt + 500000;
    installMockLlm(mock.completeJson, {
      onWrite: () => {
        dbService.db
          .prepare('UPDATE memory_source SET updated_at = ? WHERE id = ?')
          .run(updatedDuringCompile, 's-changing');
      },
    });

    const first = await useCase.execute('manual');
    expect(first.status).toBe('succeeded');
    expect(first.rangeStartAt).toBe(previousEnd);
    expect(first.rangeEndAt).toBe(compileAt);
    expect(getSourceRow(dbService.db, 's-changing')).toEqual({
      wiki_dirty: 1,
      updated_at: updatedDuringCompile,
    });

    const nextAt = compileAt + WEEK;
    setNow(nextAt);
    installMockLlm(mock.completeJson);
    const next = await useCase.execute('scheduled');
    expect(next.status).toBe('succeeded');
    expect(next.rangeStartAt).toBe(compileAt);
    expect(next.changedSourceCount).toBe(1);
    expect(getSourceRow(dbService.db, 's-changing').wiki_dirty).toBe(0);
  });

  it('运行中再次触发返回冲突，完成后释放互斥', async () => {
    const now = 1811480000000;
    setNow(now);
    insertSource(dbService.db, { id: 's-lock', updatedAt: now - 1000, wikiDirty: 1 });
    let releaseGate: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    let calls = 0;
    mock.completeJson.mockImplementation(async (systemPrompt: string): Promise<unknown> => {
      calls += 1;
      if (calls === 1) {
        await gate;
      }
      if (systemPrompt.includes('规划器')) {
        return {
          pages: [
            {
              slug: 'locked-page',
              title: '锁定页',
              topic: 'other',
              sourceIds: ['s-lock'],
              action: 'create',
            },
          ],
        };
      }
      return { summary: '摘要', contentMd: '内容 [来源:s-lock]' };
    });

    const first = useCase.execute('manual');
    await vi.waitFor(() => {
      expect(mock.completeJson).toHaveBeenCalled();
    });
    await expect(useCase.execute('scheduled')).rejects.toThrow('知识库编译正在进行中');
    expect(repo.getRunningWikiCompileRun()).not.toBeNull();
    releaseGate?.();
    const result = await first;
    expect(result.status).toBe('succeeded');
    expect(repo.getRunningWikiCompileRun()).toBeNull();
  });
});
