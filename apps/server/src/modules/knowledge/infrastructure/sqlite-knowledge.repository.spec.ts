import fs from 'fs';
import os from 'os';
import path from 'path';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SYSTEM_ACTOR } from '../../../common/audit';
import { openAiDatabase } from '../../../database/ai/ai-connection';
import { AiDbService } from '../../../database/ai/ai-db.service';
import { applyAiSchema, BUSINESS_TABLES } from '../../../database/ai/ai-schema';
import { TextTokenizer } from '../infrastructure/text-tokenizer';

import { SqliteKnowledgeRepository } from './sqlite-knowledge.repository';

const AUDIT_COLUMNS = [
  'id',
  'created_by_id',
  'created_by_name',
  'created_at',
  'updated_by_id',
  'updated_by_name',
  'updated_at',
];

function insertSourceRow(
  db: Database.Database,
  input: {
    id: string;
    updatedAt: number;
    visibility?: 'public' | 'owner';
    wikiDirty?: number;
  }
): void {
  db.prepare(
    `INSERT INTO memory_source (
       id, source_type, source_ref_id, message_id, title, raw_text, extracted_text, url, mime_type,
       visibility, content_hash, wiki_dirty, wiki_compiled_at, ingest_status,
       created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
     ) VALUES (?, 'text', NULL, NULL, ?, '', '', NULL, NULL, ?, ?, ?, NULL, 'ready',
       'system', '系统', ?, 'system', '系统', ?)`
  ).run(
    input.id,
    input.id,
    input.visibility ?? 'public',
    `hash-${input.id}`,
    input.wikiDirty ?? 1,
    input.updatedAt,
    input.updatedAt
  );
}

function insertWikiRunRow(
  db: Database.Database,
  input: {
    id: string;
    status: 'running' | 'succeeded' | 'failed' | 'skipped';
    startedAt: number;
    finishedAt?: number | null;
    rangeStartAt?: number;
    rangeEndAt?: number;
    watermarkAfter?: number;
  }
): void {
  db.prepare(
    `INSERT INTO wiki_compile_run (
       id, trigger, status, watermark_before, watermark_after, range_start_at, range_end_at,
       changed_source_count, pages_created, pages_updated, llm_tokens, started_at, finished_at,
       error_message, lock_key,
       created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
     ) VALUES (?, 'manual', ?, 0, ?, ?, ?, 0, 0, 0, 0, ?, ?, NULL, ?, 'system', '系统', ?, 'system', '系统', ?)`
  ).run(
    input.id,
    input.status,
    input.watermarkAfter ?? 0,
    input.rangeStartAt ?? 0,
    input.rangeEndAt ?? 0,
    input.startedAt,
    input.finishedAt ?? null,
    `lock-${input.id}`,
    input.startedAt,
    input.finishedAt ?? input.startedAt
  );
}

function insertMemorySourceRow(
  db: Database.Database,
  input: {
    id: string;
    sourceType?: string;
    sourceRefId?: string | null;
    title: string;
    rawText?: string;
    extractedText?: string;
    visibility?: 'public' | 'owner';
    updatedAt: number;
    wikiDirty?: number;
  }
): void {
  db.prepare(
    `INSERT INTO memory_source (
       id, source_type, source_ref_id, message_id, title, raw_text, extracted_text, url, mime_type,
       visibility, content_hash, wiki_dirty, wiki_compiled_at, ingest_status,
       created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
     ) VALUES (?, ?, ?, NULL, ?, ?, ?, NULL, NULL, ?, ?, ?, NULL, 'ready',
       'system', '系统', ?, 'system', '系统', ?)`
  ).run(
    input.id,
    input.sourceType ?? 'text',
    input.sourceRefId ?? null,
    input.title,
    input.rawText ?? '',
    input.extractedText ?? '',
    input.visibility ?? 'public',
    `hash-${input.id}`,
    input.wikiDirty ?? 1,
    input.updatedAt,
    input.updatedAt
  );
}

function insertMediaAssetRow(
  db: Database.Database,
  input: { id: string; originalName: string; visibility?: 'public' | 'owner' }
): void {
  db.prepare(
    `INSERT INTO media_asset (
       id, owner_id, message_id, kind, original_name, mime_type, size_bytes, storage_key, sha256,
       width, height, duration_ms, visibility,
       created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
     ) VALUES (?, 'owner-1', NULL, 'image', ?, 'image/png', 10, ?, 'sha', 10, 10, NULL, ?,
       'system', '系统', 1, 'system', '系统', 1)`
  ).run(input.id, input.originalName, `2026/12/${input.id}.png`, input.visibility ?? 'owner');
}

describe('AI 数据库 schema 与知识库仓储', () => {
  let tempDir: string;
  let dbService: AiDbService;
  let repo: SqliteKnowledgeRepository;
  const tokenizer = new TextTokenizer();
  const originalDbPath = process.env.AI_DB_PATH;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-ai-test-'));
    process.env.AI_DB_PATH = path.join(tempDir, 'ai.db');
    dbService = new AiDbService();
    repo = new SqliteKnowledgeRepository(dbService);
  });

  afterEach(() => {
    dbService.onModuleDestroy();
    if (originalDbPath === undefined) {
      delete process.env.AI_DB_PATH;
    } else {
      process.env.AI_DB_PATH = originalDbPath;
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('全部业务表均包含 7 个通用字段且时间为 INTEGER', () => {
    for (const table of BUSINESS_TABLES) {
      const columns = dbService.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
        name: string;
        type: string;
      }>;
      const names = columns.map((column) => column.name);
      for (const required of AUDIT_COLUMNS) {
        expect(names, `${table} 缺少 ${required}`).toContain(required);
      }
      expect(columns.find((column) => column.name === 'created_at')?.type).toBe('INTEGER');
      expect(columns.find((column) => column.name === 'updated_at')?.type).toBe('INTEGER');
    }
  });

  it('切块写入 FTS5 与向量分区，按可见性过滤', () => {
    const publicContent = '陈星星在货拉拉负责前端开发工作。';
    const ownerContent = '这是仅本人可见的私密记录。';
    repo.replaceChunks(
      'source-public',
      'memory',
      [
        {
          content: publicContent,
          searchTokens: tokenizer.tokenize(publicContent),
          tokenCount: 10,
          contentHash: 'h1',
          visibility: 'public',
        },
      ],
      SYSTEM_ACTOR
    );
    repo.replaceChunks(
      'source-owner',
      'memory',
      [
        {
          content: ownerContent,
          searchTokens: tokenizer.tokenize(ownerContent),
          tokenCount: 10,
          contentHash: 'h2',
          visibility: 'owner',
        },
      ],
      SYSTEM_ACTOR
    );

    const publicFts = repo.ftsSearch(tokenizer.buildMatchQuery('前端开发'), ['public'], 10);
    expect(publicFts.some((chunk) => chunk.content === publicContent)).toBe(true);
    const ownerFts = repo.ftsSearch(tokenizer.buildMatchQuery('私密记录'), ['public'], 10);
    expect(ownerFts.some((chunk) => chunk.content === ownerContent)).toBe(false);

    const chunks = repo.getChunksForSource('source-public', 'memory');
    const vector = Array.from({ length: 1024 }, (_, index) => (index === 0 ? 1 : 0));
    repo.upsertVecChunk(chunks[0]!.id, vector, 'public');
    const hits = repo.vectorSearch(vector, ['public'], 5);
    expect(hits.some((hit) => hit.chunk.id === chunks[0]!.id)).toBe(true);
    expect(
      repo.vectorSearch(vector, ['owner'], 5).some((hit) => hit.chunk.id === chunks[0]!.id)
    ).toBe(false);

    repo.replaceChunks(
      'source-public',
      'memory',
      [
        {
          content: '更新后的内容：陈星星擅长 React。',
          searchTokens: tokenizer.tokenize('更新后的内容：陈星星擅长 React。'),
          tokenCount: 10,
          contentHash: 'h3',
          visibility: 'public',
        },
      ],
      SYSTEM_ACTOR
    );
    expect(repo.getChunksForSource('source-public', 'memory')).toHaveLength(1);
    expect(repo.ftsSearch(tokenizer.buildMatchQuery('货拉拉'), ['public'], 10)).toHaveLength(0);
    expect(
      repo
        .ftsSearch(tokenizer.buildMatchQuery('React'), ['public'], 10)
        .some((chunk) => chunk.content.includes('React'))
    ).toBe(true);

    repo.rebuildFtsIndex();
    expect(
      repo
        .ftsSearch(tokenizer.buildMatchQuery('React'), ['public'], 10)
        .some((chunk) => chunk.content.includes('React'))
    ).toBe(true);
  });

  it('图谱节点合并与两跳扩展按可见性过滤', () => {
    const person = repo.upsertGraphNode(
      {
        name: '陈星星',
        normalizedName: '陈星星',
        nodeType: 'person',
        aliases: [],
        summary: '前端开发工程师',
        visibility: 'public',
      },
      SYSTEM_ACTOR
    );
    const company = repo.upsertGraphNode(
      {
        name: '货拉拉',
        normalizedName: '货拉拉',
        nodeType: 'company',
        aliases: ['Huolala'],
        summary: '任职公司',
        visibility: 'public',
      },
      SYSTEM_ACTOR
    );
    const project = repo.upsertGraphNode(
      {
        name: '依时系统',
        normalizedName: '依时系统',
        nodeType: 'project',
        aliases: [],
        summary: '项目',
        visibility: 'public',
      },
      SYSTEM_ACTOR
    );
    const secret = repo.upsertGraphNode(
      {
        name: '私密节点',
        normalizedName: '私密节点',
        nodeType: 'event',
        aliases: [],
        summary: '',
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );
    repo.insertGraphEdge(
      {
        fromNodeId: person.id,
        toNodeId: company.id,
        relationType: '任职于',
        description: '前端开发',
        confidence: 0.9,
        sourceChunkId: 'c1',
        visibility: 'public',
      },
      SYSTEM_ACTOR
    );
    repo.insertGraphEdge(
      {
        fromNodeId: company.id,
        toNodeId: project.id,
        relationType: '负责',
        description: '依时系统',
        confidence: 0.9,
        sourceChunkId: 'c2',
        visibility: 'public',
      },
      SYSTEM_ACTOR
    );
    repo.insertGraphEdge(
      {
        fromNodeId: person.id,
        toNodeId: secret.id,
        relationType: '私密关系',
        description: '',
        confidence: 0.9,
        sourceChunkId: 'c3',
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );

    const merged = repo.upsertGraphNode(
      {
        name: '陈星星',
        normalizedName: '陈星星',
        nodeType: 'person',
        aliases: ['星星'],
        summary: '',
        visibility: 'public',
      },
      SYSTEM_ACTOR
    );
    expect(merged.id).toBe(person.id);
    expect(merged.aliases).toContain('星星');

    const publicRelations = repo.expandGraph([person.id], ['public'], 2);
    expect(publicRelations.some((relation) => relation.toName === '依时系统')).toBe(true);
    expect(publicRelations.some((relation) => relation.toName === '私密节点')).toBe(false);
  });

  it('切片查询返回来源资料的创建与更新时间，来源缺失时为 undefined', () => {
    const musicContent = '我最近喜欢听民谣';
    const source = repo.createMemorySource({
      sourceType: 'text',
      sourceRefId: null,
      messageId: null,
      title: '音乐偏好',
      rawText: musicContent,
      extractedText: '',
      url: null,
      mimeType: null,
      visibility: 'public',
      contentHash: 'hash-music',
      actor: SYSTEM_ACTOR,
    });
    repo.replaceChunks(
      source.id,
      'memory',
      [
        {
          content: musicContent,
          searchTokens: tokenizer.tokenize(musicContent),
          tokenCount: 8,
          contentHash: 'c-music',
          visibility: 'public',
        },
      ],
      SYSTEM_ACTOR
    );
    const bySource = repo.getChunksForSource(source.id, 'memory');
    expect(bySource).toHaveLength(1);
    expect(bySource[0]?.sourceCreatedAt).toBe(source.createdAt);
    expect(bySource[0]?.sourceUpdatedAt).toBe(source.updatedAt);
    const ftsHit = repo
      .ftsSearch(tokenizer.buildMatchQuery('民谣'), ['public'], 5)
      .find((chunk) => chunk.sourceId === source.id);
    expect(ftsHit?.sourceCreatedAt).toBe(source.createdAt);
    expect(ftsHit?.sourceUpdatedAt).toBe(source.updatedAt);

    const wikiCreatedAt = 1798200000000;
    const wikiUpdatedAt = 1798260000000;
    dbService.db
      .prepare(
        `INSERT INTO wiki_page (
           id, slug, title, summary, content_md, topic, status, version, compiled_at,
           source_watermark, citations, visibility,
           created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'wiki-1',
        'music-pref',
        '音乐偏好 Wiki',
        '',
        '# 音乐偏好',
        'general',
        'published',
        1,
        wikiUpdatedAt,
        0,
        '[]',
        'public',
        'system',
        '系统',
        wikiCreatedAt,
        'system',
        '系统',
        wikiUpdatedAt
      );
    const wikiContent = '音乐偏好：喜欢民谣';
    repo.replaceChunks(
      'wiki-1',
      'wiki',
      [
        {
          content: wikiContent,
          searchTokens: tokenizer.tokenize(wikiContent),
          tokenCount: 8,
          contentHash: 'c-wiki',
          visibility: 'public',
        },
      ],
      SYSTEM_ACTOR
    );
    const wikiChunks = repo.getChunksForSource('wiki-1', 'wiki');
    expect(wikiChunks[0]?.sourceCreatedAt).toBe(wikiCreatedAt);
    expect(wikiChunks[0]?.sourceUpdatedAt).toBe(wikiUpdatedAt);

    repo.replaceChunks(
      'missing-source',
      'memory',
      [
        {
          content: '没有来源行的孤儿切片',
          searchTokens: tokenizer.tokenize('孤儿切片'),
          tokenCount: 4,
          contentHash: 'c-orphan',
          visibility: 'public',
        },
      ],
      SYSTEM_ACTOR
    );
    const orphan = repo.getChunksForSource('missing-source', 'memory');
    expect(orphan).toHaveLength(1);
    expect(orphan[0]?.sourceCreatedAt).toBeUndefined();
    expect(orphan[0]?.sourceUpdatedAt).toBeUndefined();
  });

  it('旧库自动补齐编译范围列且重复执行幂等', () => {
    const legacyPath = path.join(tempDir, 'legacy.db');
    const legacyDb = new Database(legacyPath);
    legacyDb.exec(`
      CREATE TABLE wiki_compile_run (
        id TEXT PRIMARY KEY,
        trigger TEXT NOT NULL,
        status TEXT NOT NULL,
        watermark_before INTEGER NOT NULL DEFAULT 0,
        watermark_after INTEGER NOT NULL DEFAULT 0,
        changed_source_count INTEGER NOT NULL DEFAULT 0,
        pages_created INTEGER NOT NULL DEFAULT 0,
        pages_updated INTEGER NOT NULL DEFAULT 0,
        llm_tokens INTEGER NOT NULL DEFAULT 0,
        started_at INTEGER NOT NULL,
        finished_at INTEGER,
        error_message TEXT,
        lock_key TEXT NOT NULL DEFAULT 'wiki_compile',
        created_by_id TEXT NOT NULL,
        created_by_name TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_by_id TEXT NOT NULL,
        updated_by_name TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      INSERT INTO wiki_compile_run (
        id, trigger, status, watermark_before, watermark_after, changed_source_count,
        pages_created, pages_updated, llm_tokens, started_at, finished_at, error_message, lock_key,
        created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
      ) VALUES (
        'legacy-run', 'scheduled', 'succeeded', 1, 1798360380000, 3,
        1, 2, 0, 1798000000000, 1798100000000, NULL, 'lock-legacy',
        'system', '系统', 1798000000000, 'system', '系统', 1798100000000
      );
    `);
    legacyDb.close();

    const migrated = openAiDatabase(legacyPath);
    try {
      const columns = migrated.prepare('PRAGMA table_info(wiki_compile_run)').all() as Array<{
        name: string;
        type: string;
        notnull: number;
        dflt_value: string | number | null;
      }>;
      const names = columns.map((column) => column.name);
      expect(names).toContain('range_start_at');
      expect(names).toContain('range_end_at');
      const startColumn = columns.find((column) => column.name === 'range_start_at');
      const endColumn = columns.find((column) => column.name === 'range_end_at');
      expect(startColumn?.type).toBe('INTEGER');
      expect(startColumn?.notnull).toBe(1);
      expect(startColumn?.dflt_value).toBe('0');
      expect(endColumn?.type).toBe('INTEGER');
      expect(endColumn?.notnull).toBe(1);
      expect(endColumn?.dflt_value).toBe('0');

      const row = migrated
        .prepare("SELECT * FROM wiki_compile_run WHERE id = 'legacy-run'")
        .get() as Record<string, unknown>;
      expect(row['range_start_at']).toBe(0);
      expect(row['range_end_at']).toBe(0);
      expect(row['status']).toBe('succeeded');
      expect(row['watermark_after']).toBe(1798360380000);
      expect(row['pages_created']).toBe(1);
      expect(row['pages_updated']).toBe(2);

      const columnCount = names.length;
      applyAiSchema(migrated);
      const afterNames = (
        migrated.prepare('PRAGMA table_info(wiki_compile_run)').all() as Array<{ name: string }>
      ).map((column) => column.name);
      expect(afterNames).toEqual(names);
      expect(afterNames).toHaveLength(columnCount);
    } finally {
      migrated.close();
    }
  });

  it('公开来源列表只返回 public 来源并按创建时间与 id 升序', () => {
    const db = dbService.db;
    insertSourceRow(db, { id: 'public-b', updatedAt: 200, visibility: 'public' });
    insertSourceRow(db, { id: 'owner-secret', updatedAt: 300, visibility: 'owner' });
    insertSourceRow(db, { id: 'public-a', updatedAt: 200, visibility: 'public' });

    const ids = repo.listPublicMemorySources().map((source) => source.id);
    expect(ids).toEqual(['public-a', 'public-b']);
  });

  it('范围候选包含脏旧来源与区间内已清脏来源并排除其他来源', () => {
    const db = dbService.db;
    insertSourceRow(db, { id: 'dirty-old', updatedAt: 500, wikiDirty: 1 });
    insertSourceRow(db, { id: 'in-clean', updatedAt: 1500, wikiDirty: 0 });
    insertSourceRow(db, { id: 'before-clean', updatedAt: 999, wikiDirty: 0 });
    insertSourceRow(db, { id: 'after-range', updatedAt: 2001, wikiDirty: 0 });
    insertSourceRow(db, { id: 'owner-dirty', updatedAt: 1500, wikiDirty: 1, visibility: 'owner' });

    const ids = repo.listPublicSourcesForWikiCompile(1000, 2000).map((source) => source.id);
    expect(ids).toEqual(['dirty-old', 'in-clean']);
  });

  it('范围候选按左开右闭判定 updated_at 边界', () => {
    const db = dbService.db;
    insertSourceRow(db, { id: 'at-start', updatedAt: 1000, wikiDirty: 0 });
    insertSourceRow(db, { id: 'after-start', updatedAt: 1001, wikiDirty: 0 });
    insertSourceRow(db, { id: 'at-end', updatedAt: 2000, wikiDirty: 0 });
    insertSourceRow(db, { id: 'after-end', updatedAt: 2001, wikiDirty: 0 });

    const ids = repo.listPublicSourcesForWikiCompile(1000, 2000).map((source) => source.id);
    expect(ids).toEqual(['after-start', 'at-end']);
  });

  it('范围候选按 updated_at 升序与 id 升序稳定排序', () => {
    const db = dbService.db;
    insertSourceRow(db, { id: 'source-b', updatedAt: 1800000000000, wikiDirty: 0 });
    insertSourceRow(db, { id: 'source-a', updatedAt: 1800000000000, wikiDirty: 0 });
    insertSourceRow(db, { id: 'source-c', updatedAt: 1799000000000, wikiDirty: 0 });

    const ids = repo.listPublicSourcesForWikiCompile(0, 1810000000000).map((source) => source.id);
    expect(ids).toEqual(['source-c', 'source-a', 'source-b']);
  });

  it('基准查询只取最近成功或跳过记录并忽略失败与运行中', () => {
    const db = dbService.db;
    insertWikiRunRow(db, {
      id: 'run-succeeded',
      status: 'succeeded',
      startedAt: 100,
      finishedAt: 500,
      rangeStartAt: 0,
      rangeEndAt: 111,
    });
    insertWikiRunRow(db, {
      id: 'run-skipped',
      status: 'skipped',
      startedAt: 200,
      finishedAt: 200,
      rangeStartAt: 111,
      rangeEndAt: 222,
    });
    insertWikiRunRow(db, {
      id: 'run-failed',
      status: 'failed',
      startedAt: 300,
      finishedAt: 300,
      rangeStartAt: 222,
      rangeEndAt: 333,
    });
    insertWikiRunRow(db, {
      id: 'run-running',
      status: 'running',
      startedAt: 400,
      finishedAt: null,
      rangeStartAt: 222,
      rangeEndAt: 444,
    });

    const baseline = repo.findLatestWikiCompileBaseline();
    expect(baseline?.id).toBe('run-succeeded');
    expect(baseline?.rangeStartAt).toBe(0);
    expect(baseline?.rangeEndAt).toBe(111);

    insertWikiRunRow(db, {
      id: 'run-skipped-later',
      status: 'skipped',
      startedAt: 600,
      finishedAt: 600,
      rangeStartAt: 111,
      rangeEndAt: 222,
    });
    const updated = repo.findLatestWikiCompileBaseline();
    expect(updated?.id).toBe('run-skipped-later');
    expect(updated?.rangeStartAt).toBe(111);
    expect(updated?.rangeEndAt).toBe(222);
  });

  it('运行记录读写并透传编译范围字段', () => {
    const created = repo.createWikiCompileRun({
      trigger: 'manual',
      status: 'running',
      changedSourceCount: 4,
      startedAt: 5000,
      watermarkBefore: 1200,
      rangeStartAt: 1000,
      rangeEndAt: 5000,
      actor: SYSTEM_ACTOR,
    });
    expect(created.status).toBe('running');
    expect(created.rangeStartAt).toBe(1000);
    expect(created.rangeEndAt).toBe(5000);
    expect(created.changedSourceCount).toBe(4);
    expect(repo.getRunningWikiCompileRun()?.id).toBe(created.id);

    const finished = repo.finishWikiCompileRun(
      created.id,
      { status: 'skipped', finishedAt: 6000, watermarkAfter: 1200 },
      SYSTEM_ACTOR
    );
    expect(finished.status).toBe('skipped');
    expect(finished.rangeStartAt).toBe(1000);
    expect(finished.rangeEndAt).toBe(5000);
    expect(finished.finishedAt).toBe(6000);
    expect(repo.getWikiCompileRun(created.id)?.rangeEndAt).toBe(5000);
    expect(repo.getRunningWikiCompileRun()).toBeNull();
  });

  it('关键词匹配要求全部关键词命中标题、文本、抽取文本或媒体文件名并排除简历来源', () => {
    const db = dbService.db;
    insertMemorySourceRow(db, {
      id: 'match-both',
      title: '头像照片',
      rawText: '常用头像',
      extractedText: '照片说明',
      updatedAt: 100,
    });
    insertMemorySourceRow(db, {
      id: 'only-one',
      title: '头像',
      rawText: '没有另一个词',
      updatedAt: 200,
    });
    insertMemorySourceRow(db, {
      id: 'extracted-hit',
      title: '说明',
      extractedText: '头像照片记录',
      updatedAt: 300,
    });
    insertMemorySourceRow(db, {
      id: 'profile-excluded',
      sourceType: 'profile',
      title: '头像照片',
      rawText: '头像照片',
      updatedAt: 400,
    });
    insertMediaAssetRow(db, { id: 'media-avatar', originalName: '我的头像照片.png' });
    insertMemorySourceRow(db, {
      id: 'media-filename-hit',
      sourceType: 'image',
      sourceRefId: 'media-avatar',
      title: '上传文件',
      rawText: '文字说明',
      updatedAt: 50,
    });

    const ids = repo.searchMemorySourcesByKeywords(['头像', '照片'], 11).map((source) => source.id);
    expect(ids).toEqual(['extracted-hit', 'match-both', 'media-filename-hit']);
    expect(ids).not.toContain('only-one');
    expect(ids).not.toContain('profile-excluded');
    expect(
      repo.searchMemorySourcesByKeywords(['头像', '照片'], 2).map((source) => source.id)
    ).toEqual(['extracted-hit', 'match-both']);
  });

  it('关键词匹配转义 LIKE 通配符', () => {
    const db = dbService.db;
    insertMemorySourceRow(db, {
      id: 'literal-percent',
      title: '完成率 100% 的记录',
      updatedAt: 100,
    });
    insertMemorySourceRow(db, {
      id: 'wildcard-percent',
      title: '完成率 1000 的记录',
      updatedAt: 200,
    });
    insertMemorySourceRow(db, { id: 'literal-underscore', title: 'a_b 文件', updatedAt: 100 });
    insertMemorySourceRow(db, { id: 'wildcard-underscore', title: 'axb 文件', updatedAt: 200 });
    insertMemorySourceRow(db, { id: 'literal-backslash', title: 'C:\\data 目录', updatedAt: 100 });

    expect(repo.searchMemorySourcesByKeywords(['100%'], 10).map((source) => source.id)).toEqual([
      'literal-percent',
    ]);
    expect(repo.searchMemorySourcesByKeywords(['a_b'], 10).map((source) => source.id)).toEqual([
      'literal-underscore',
    ]);
    expect(repo.searchMemorySourcesByKeywords(['C:\\data'], 10).map((source) => source.id)).toEqual(
      ['literal-backslash']
    );
  });

  it('关键词匹配遵守查询数量上限', () => {
    const db = dbService.db;
    for (let index = 0; index < 12; index += 1) {
      insertMemorySourceRow(db, {
        id: `match-${String(index).padStart(2, '0')}`,
        title: `头像照片 ${index}`,
        updatedAt: 1000 + index,
      });
    }
    expect(repo.searchMemorySourcesByKeywords(['头像'], 11)).toHaveLength(11);
  });

  it('公开来源时级联更新来源、切片、向量、图谱、媒体与入库任务', () => {
    const db = dbService.db;
    insertMemorySourceRow(db, {
      id: 'owner-source',
      sourceType: 'image',
      sourceRefId: 'media-1',
      title: '头像照片',
      rawText: '头像',
      visibility: 'owner',
      updatedAt: 100,
      wikiDirty: 0,
    });
    insertMediaAssetRow(db, { id: 'media-1', originalName: 'avatar.png', visibility: 'owner' });
    const chunks = repo.replaceChunks(
      'owner-source',
      'memory',
      [
        {
          content: '第一段',
          searchTokens: '第一段',
          tokenCount: 3,
          contentHash: 'c1',
          visibility: 'owner',
        },
        {
          content: '第二段',
          searchTokens: '第二段',
          tokenCount: 3,
          contentHash: 'c2',
          visibility: 'owner',
        },
      ],
      SYSTEM_ACTOR
    );
    const vector = Array.from({ length: 1024 }, (_, index) => (index === 0 ? 1 : 0));
    repo.upsertVecChunk(chunks[0]!.id, vector, 'owner');
    repo.upsertVecChunk(chunks[1]!.id, vector, 'owner');
    const nodeA = repo.upsertGraphNode(
      {
        name: '节点A',
        normalizedName: '节点a',
        nodeType: 'other',
        aliases: [],
        summary: '',
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );
    const nodeB = repo.upsertGraphNode(
      {
        name: '节点B',
        normalizedName: '节点b',
        nodeType: 'other',
        aliases: [],
        summary: '',
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );
    repo.insertGraphEdge(
      {
        fromNodeId: nodeA.id,
        toNodeId: nodeB.id,
        relationType: '关联',
        description: '',
        confidence: 0.9,
        sourceChunkId: chunks[0]!.id,
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );
    const actor = { id: 'owner-1', name: '陈星星' };

    const published = repo.publishMemorySources(['owner-source'], actor);
    expect(published).toEqual({
      sourceIds: ['owner-source'],
      chunkCount: 2,
      mediaIds: ['media-1'],
      graphEdgeCount: 1,
      graphNodeCount: 2,
    });

    expect(
      db
        .prepare(
          'SELECT visibility, wiki_dirty, updated_by_id, updated_by_name FROM memory_source WHERE id = ?'
        )
        .get('owner-source')
    ).toEqual({
      visibility: 'public',
      wiki_dirty: 1,
      updated_by_id: 'owner-1',
      updated_by_name: '陈星星',
    });
    expect(
      db
        .prepare(
          'SELECT visibility FROM knowledge_chunk WHERE source_id = ? ORDER BY chunk_index ASC'
        )
        .all('owner-source')
    ).toEqual([{ visibility: 'public' }, { visibility: 'public' }]);
    expect(db.prepare('SELECT COUNT(*) AS count FROM vec_chunks').get()).toEqual({ count: 0 });
    const jobs = db
      .prepare(
        `SELECT target_type, target_id, type, status, next_run_at FROM ingest_job
         WHERE target_id = 'owner-source' AND type = 'embed'`
      )
      .all() as Array<{
      target_type: string;
      target_id: string;
      type: string;
      status: string;
      next_run_at: number;
    }>;
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      target_type: 'memory',
      target_id: 'owner-source',
      type: 'embed',
      status: 'pending',
    });
    expect(typeof jobs[0]?.next_run_at).toBe('number');
    expect(
      db.prepare('SELECT visibility FROM graph_edge WHERE source_chunk_id = ?').get(chunks[0]!.id)
    ).toEqual({ visibility: 'public' });
    expect(
      db
        .prepare('SELECT visibility FROM graph_node WHERE id IN (?, ?) ORDER BY id ASC')
        .all(nodeA.id, nodeB.id)
    ).toEqual([{ visibility: 'public' }, { visibility: 'public' }]);
    expect(db.prepare("SELECT visibility FROM media_asset WHERE id = 'media-1'").get()).toEqual({
      visibility: 'public',
    });
  });

  it('公开部分切片时按公开边重算受影响节点，未被公开边引用的节点保持 owner', () => {
    const db = dbService.db;
    insertMemorySourceRow(db, {
      id: 'source-a',
      title: '来源A',
      visibility: 'owner',
      updatedAt: 100,
    });
    insertMemorySourceRow(db, {
      id: 'source-b',
      title: '来源B',
      visibility: 'owner',
      updatedAt: 50,
    });
    const chunksA = repo.replaceChunks(
      'source-a',
      'memory',
      [
        {
          content: '来源A切片',
          searchTokens: '来源A切片',
          tokenCount: 5,
          contentHash: 'a1',
          visibility: 'owner',
        },
      ],
      SYSTEM_ACTOR
    );
    const chunksB = repo.replaceChunks(
      'source-b',
      'memory',
      [
        {
          content: '来源B切片',
          searchTokens: '来源B切片',
          tokenCount: 5,
          contentHash: 'b1',
          visibility: 'owner',
        },
      ],
      SYSTEM_ACTOR
    );
    const nodeA = repo.upsertGraphNode(
      {
        name: '节点A',
        normalizedName: '节点a',
        nodeType: 'other',
        aliases: [],
        summary: '',
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );
    const nodeB = repo.upsertGraphNode(
      {
        name: '节点B',
        normalizedName: '节点b',
        nodeType: 'other',
        aliases: [],
        summary: '',
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );
    const nodeC = repo.upsertGraphNode(
      {
        name: '节点C',
        normalizedName: '节点c',
        nodeType: 'other',
        aliases: [],
        summary: '',
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );
    repo.insertGraphEdge(
      {
        fromNodeId: nodeA.id,
        toNodeId: nodeB.id,
        relationType: '公开目标边',
        description: '',
        confidence: 0.9,
        sourceChunkId: chunksA[0]!.id,
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );
    repo.insertGraphEdge(
      {
        fromNodeId: nodeA.id,
        toNodeId: nodeC.id,
        relationType: '其它非公开边',
        description: '',
        confidence: 0.9,
        sourceChunkId: chunksB[0]!.id,
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );

    repo.publishMemorySources(['source-a'], SYSTEM_ACTOR);

    const edges = db
      .prepare(
        'SELECT relation_type, visibility FROM graph_edge WHERE source_chunk_id IN (?, ?) ORDER BY relation_type ASC'
      )
      .all(chunksA[0]!.id, chunksB[0]!.id) as Array<{
      relation_type: string;
      visibility: string;
    }>;
    expect(edges).toEqual([
      { relation_type: '公开目标边', visibility: 'public' },
      { relation_type: '其它非公开边', visibility: 'owner' },
    ]);
    expect(db.prepare('SELECT visibility FROM graph_node WHERE id = ?').get(nodeA.id)).toEqual({
      visibility: 'public',
    });
    expect(db.prepare('SELECT visibility FROM graph_node WHERE id = ?').get(nodeB.id)).toEqual({
      visibility: 'public',
    });
    expect(db.prepare('SELECT visibility FROM graph_node WHERE id = ?').get(nodeC.id)).toEqual({
      visibility: 'owner',
    });
  });

  it('来源已有待处理或运行中 embed 任务时不重复创建', () => {
    const db = dbService.db;
    insertMemorySourceRow(db, {
      id: 'source-job',
      title: '头像记录',
      visibility: 'owner',
      updatedAt: 100,
    });
    repo.replaceChunks(
      'source-job',
      'memory',
      [
        {
          content: '头像记录切片',
          searchTokens: '头像记录切片',
          tokenCount: 6,
          contentHash: 'j1',
          visibility: 'owner',
        },
      ],
      SYSTEM_ACTOR
    );
    const existing = repo.createIngestJob(
      { targetType: 'memory', targetId: 'source-job', type: 'embed', nextRunAt: 999 },
      SYSTEM_ACTOR
    );

    repo.publishMemorySources(['source-job'], SYSTEM_ACTOR);

    const jobs = db
      .prepare("SELECT id FROM ingest_job WHERE target_id = 'source-job' AND type = 'embed'")
      .all() as Array<{ id: string }>;
    expect(jobs).toEqual([{ id: existing.id }]);
  });

  it('公开级联中途失败时整体回滚', () => {
    const db = dbService.db;
    insertMemorySourceRow(db, {
      id: 'source-rollback',
      sourceType: 'image',
      sourceRefId: 'media-rollback',
      title: '回滚照片',
      visibility: 'owner',
      updatedAt: 100,
      wikiDirty: 0,
    });
    insertMediaAssetRow(db, {
      id: 'media-rollback',
      originalName: 'rollback.png',
      visibility: 'owner',
    });
    const chunks = repo.replaceChunks(
      'source-rollback',
      'memory',
      [
        {
          content: '回滚切片',
          searchTokens: '回滚切片',
          tokenCount: 4,
          contentHash: 'r1',
          visibility: 'owner',
        },
      ],
      SYSTEM_ACTOR
    );
    const vector = Array.from({ length: 1024 }, (_, index) => (index === 0 ? 1 : 0));
    repo.upsertVecChunk(chunks[0]!.id, vector, 'owner');
    const nodeA = repo.upsertGraphNode(
      {
        name: '回滚节点A',
        normalizedName: '回滚节点a',
        nodeType: 'other',
        aliases: [],
        summary: '',
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );
    const nodeB = repo.upsertGraphNode(
      {
        name: '回滚节点B',
        normalizedName: '回滚节点b',
        nodeType: 'other',
        aliases: [],
        summary: '',
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );
    repo.insertGraphEdge(
      {
        fromNodeId: nodeA.id,
        toNodeId: nodeB.id,
        relationType: '关联',
        description: '',
        confidence: 0.9,
        sourceChunkId: chunks[0]!.id,
        visibility: 'owner',
      },
      SYSTEM_ACTOR
    );
    db.exec(
      "CREATE TRIGGER fail_graph_node_update BEFORE UPDATE ON graph_node BEGIN SELECT RAISE(ABORT, 'boom'); END;"
    );

    expect(() => repo.publishMemorySources(['source-rollback'], SYSTEM_ACTOR)).toThrow(/boom/);

    expect(
      db
        .prepare('SELECT visibility, wiki_dirty FROM memory_source WHERE id = ?')
        .get('source-rollback')
    ).toEqual({ visibility: 'owner', wiki_dirty: 0 });
    expect(
      db
        .prepare('SELECT visibility FROM knowledge_chunk WHERE source_id = ?')
        .get('source-rollback')
    ).toEqual({ visibility: 'owner' });
    expect(db.prepare('SELECT COUNT(*) AS count FROM vec_chunks').get()).toEqual({ count: 1 });
    expect(
      db.prepare('SELECT visibility FROM graph_edge WHERE source_chunk_id = ?').get(chunks[0]!.id)
    ).toEqual({ visibility: 'owner' });
    expect(
      db
        .prepare('SELECT DISTINCT visibility FROM graph_node WHERE id IN (?, ?)')
        .get(nodeA.id, nodeB.id)
    ).toEqual({ visibility: 'owner' });
    expect(
      db.prepare("SELECT visibility FROM media_asset WHERE id = 'media-rollback'").get()
    ).toEqual({ visibility: 'owner' });
    expect(
      db
        .prepare("SELECT COUNT(*) AS count FROM ingest_job WHERE target_id = 'source-rollback'")
        .get()
    ).toEqual({ count: 0 });
  });

  it('限制来源为仅本人可见时级联降级来源、媒体、切片、向量与图谱', () => {
    const db = dbService.db;
    insertMemorySourceRow(db, {
      id: 'sensitive-source',
      sourceType: 'image',
      sourceRefId: 'media-sensitive',
      title: '身份证.png',
      rawText: '我的手机号是 13800138000',
      visibility: 'public',
      updatedAt: 100,
      wikiDirty: 0,
    });
    insertMediaAssetRow(db, {
      id: 'media-sensitive',
      originalName: '身份证.png',
      visibility: 'public',
    });
    const chunks = repo.replaceChunks(
      'sensitive-source',
      'memory',
      [
        {
          content: '我的手机号是 13800138000',
          searchTokens: '我的 手机号',
          tokenCount: 10,
          contentHash: 'h-sensitive',
          visibility: 'public',
        },
      ],
      SYSTEM_ACTOR
    );
    const vector = Array.from({ length: 1024 }, (_, index) => (index === 0 ? 1 : 0));
    repo.upsertVecChunk(chunks[0]!.id, vector, 'public');
    const nodeA = repo.upsertGraphNode(
      {
        name: '手机号',
        normalizedName: '手机号',
        nodeType: 'other',
        aliases: [],
        summary: '',
        visibility: 'public',
      },
      SYSTEM_ACTOR
    );
    const nodeB = repo.upsertGraphNode(
      {
        name: '陈星星',
        normalizedName: '陈星星',
        nodeType: 'person',
        aliases: [],
        summary: '',
        visibility: 'public',
      },
      SYSTEM_ACTOR
    );
    repo.insertGraphEdge(
      {
        fromNodeId: nodeA.id,
        toNodeId: nodeB.id,
        relationType: '关联',
        description: '',
        confidence: 0.9,
        sourceChunkId: chunks[0]!.id,
        visibility: 'public',
      },
      SYSTEM_ACTOR
    );
    const actor = { id: 'owner-1', name: '陈星星' };

    const result = repo.restrictMemorySourceToOwner('sensitive-source', actor);
    expect(result).toEqual({
      sourceId: 'sensitive-source',
      mediaId: 'media-sensitive',
      chunkCount: 1,
      graphEdgeCount: 1,
      graphNodeCount: 2,
    });
    expect(
      db
        .prepare(
          'SELECT visibility, wiki_dirty, updated_by_id, updated_by_name FROM memory_source WHERE id = ?'
        )
        .get('sensitive-source')
    ).toEqual({
      visibility: 'owner',
      wiki_dirty: 1,
      updated_by_id: 'owner-1',
      updated_by_name: '陈星星',
    });
    expect(
      db.prepare("SELECT visibility FROM media_asset WHERE id = 'media-sensitive'").get()
    ).toEqual({ visibility: 'owner' });
    expect(
      db
        .prepare('SELECT visibility FROM knowledge_chunk WHERE source_id = ?')
        .get('sensitive-source')
    ).toEqual({ visibility: 'owner' });
    expect(db.prepare('SELECT COUNT(*) AS count FROM vec_chunks').get()).toEqual({ count: 0 });
    expect(
      db.prepare('SELECT visibility FROM graph_edge WHERE source_chunk_id = ?').get(chunks[0]!.id)
    ).toEqual({ visibility: 'owner' });
    expect(
      db
        .prepare('SELECT visibility FROM graph_node WHERE id IN (?, ?) ORDER BY id ASC')
        .all(nodeA.id, nodeB.id)
    ).toEqual([{ visibility: 'owner' }, { visibility: 'owner' }]);
  });

  it('切片查询携带来源类型、引用 ID 与关联媒体可见性', () => {
    const db = dbService.db;
    insertMemorySourceRow(db, {
      id: 'media-audio-source',
      sourceType: 'audio',
      sourceRefId: 'media-audio',
      title: '常听的歌',
      rawText: 'Kuroba-星茶会',
      visibility: 'public',
      updatedAt: 10,
    });
    insertMediaAssetRow(db, {
      id: 'media-audio',
      originalName: 'Kuroba-星茶会.mp3',
      visibility: 'public',
    });
    const audioContent = '我喜欢听的歌：Kuroba-星茶会';
    repo.replaceChunks(
      'media-audio-source',
      'memory',
      [
        {
          content: audioContent,
          searchTokens: tokenizer.tokenize(audioContent),
          tokenCount: 10,
          contentHash: 'h-audio',
          visibility: 'public',
        },
      ],
      SYSTEM_ACTOR
    );
    const audioChunk = repo.getChunksForSource('media-audio-source', 'memory')[0];
    expect(audioChunk?.sourceType).toBe('audio');
    expect(audioChunk?.sourceRefId).toBe('media-audio');
    expect(audioChunk?.mediaVisibility).toBe('public');
    const ftsAudio = repo
      .ftsSearch(tokenizer.buildMatchQuery('星茶会'), ['public'], 5)
      .find((chunk) => chunk.sourceId === 'media-audio-source');
    expect(ftsAudio?.sourceType).toBe('audio');
    expect(ftsAudio?.sourceRefId).toBe('media-audio');
    expect(ftsAudio?.mediaVisibility).toBe('public');

    insertMemorySourceRow(db, {
      id: 'media-owner-source',
      sourceType: 'file',
      sourceRefId: 'media-owner',
      title: '私密附件',
      rawText: '仅本人可见的附件说明',
      visibility: 'owner',
      updatedAt: 11,
    });
    insertMediaAssetRow(db, {
      id: 'media-owner',
      originalName: 'secret.pdf',
      visibility: 'owner',
    });
    const ownerContent = '仅本人可见的附件说明文本';
    repo.replaceChunks(
      'media-owner-source',
      'memory',
      [
        {
          content: ownerContent,
          searchTokens: tokenizer.tokenize(ownerContent),
          tokenCount: 10,
          contentHash: 'h-owner',
          visibility: 'owner',
        },
      ],
      SYSTEM_ACTOR
    );
    const ownerChunk = repo.getChunksForSource('media-owner-source', 'memory')[0];
    expect(ownerChunk?.sourceType).toBe('file');
    expect(ownerChunk?.sourceRefId).toBe('media-owner');
    expect(ownerChunk?.mediaVisibility).toBe('owner');

    insertMemorySourceRow(db, {
      id: 'media-missing-source',
      sourceType: 'image',
      sourceRefId: 'media-missing',
      title: '缺失媒体',
      rawText: '关联媒体记录不存在',
      visibility: 'public',
      updatedAt: 12,
    });
    const missingContent = '关联媒体记录不存在的切片正文';
    repo.replaceChunks(
      'media-missing-source',
      'memory',
      [
        {
          content: missingContent,
          searchTokens: tokenizer.tokenize(missingContent),
          tokenCount: 10,
          contentHash: 'h-missing',
          visibility: 'public',
        },
      ],
      SYSTEM_ACTOR
    );
    const missingChunk = repo.getChunksForSource('media-missing-source', 'memory')[0];
    expect(missingChunk?.sourceType).toBe('image');
    expect(missingChunk?.sourceRefId).toBe('media-missing');
    expect(missingChunk?.mediaVisibility).toBeNull();

    db.prepare(
      `INSERT INTO wiki_page (
         id, slug, title, summary, content_md, topic, status, version, compiled_at,
         source_watermark, citations, visibility,
         created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
       ) VALUES ('wiki-meta-source', 'meta-test', '元数据 Wiki', '', '# 元数据', 'general',
         'published', 1, 10, 0, '[]', 'public',
         'system', '系统', 10, 'system', '系统', 10)`
    ).run();
    const wikiContent = 'Wiki 页面正文内容';
    repo.replaceChunks(
      'wiki-meta-source',
      'wiki',
      [
        {
          content: wikiContent,
          searchTokens: tokenizer.tokenize(wikiContent),
          tokenCount: 8,
          contentHash: 'h-wiki',
          visibility: 'public',
        },
      ],
      SYSTEM_ACTOR
    );
    const wikiChunk = repo.getChunksForSource('wiki-meta-source', 'wiki')[0];
    expect(wikiChunk?.sourceType).toBeUndefined();
    expect(wikiChunk?.sourceRefId).toBeUndefined();
    expect(wikiChunk?.mediaVisibility).toBeNull();
  });

  it('限制不存在的来源返回空结果且不报错', () => {
    expect(repo.restrictMemorySourceToOwner('missing-source', SYSTEM_ACTOR)).toEqual({
      sourceId: null,
      mediaId: null,
      chunkCount: 0,
      graphEdgeCount: 0,
      graphNodeCount: 0,
    });
  });
});
