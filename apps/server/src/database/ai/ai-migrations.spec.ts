import fs from 'fs';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openAiDatabase } from './ai-connection';

import type Database from 'better-sqlite3';

function insertMedia(
  db: Database.Database,
  input: { id: string; originalName: string; visibility: string }
): void {
  db.prepare(
    `INSERT INTO media_asset (
       id, owner_id, message_id, kind, original_name, mime_type, size_bytes, storage_key, sha256,
       width, height, duration_ms, visibility,
       created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
     ) VALUES (?, 'owner-1', NULL, 'image', ?, 'image/png', 10, ?, 'sha', 10, 10, NULL, ?,
       'system', '系统', 1, 'system', '系统', 1)`
  ).run(input.id, input.originalName, `2026/12/${input.id}.png`, input.visibility);
}

function insertSource(
  db: Database.Database,
  input: {
    id: string;
    sourceType: string;
    sourceRefId: string;
    title: string;
    rawText: string;
    extractedText?: string;
    visibility?: string;
  }
): void {
  db.prepare(
    `INSERT INTO memory_source (
       id, source_type, source_ref_id, message_id, title, raw_text, extracted_text, url, mime_type,
       visibility, content_hash, wiki_dirty, wiki_compiled_at, ingest_status,
       created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
     ) VALUES (?, ?, ?, NULL, ?, ?, ?, NULL, NULL, ?, ?, 0, NULL, 'chunked',
       'system', '系统', 1, 'system', '系统', 1)`
  ).run(
    input.id,
    input.sourceType,
    input.sourceRefId,
    input.title,
    input.rawText,
    input.extractedText ?? '',
    input.visibility ?? 'public',
    `hash-${input.id}`
  );
}

function insertChunk(
  db: Database.Database,
  input: { id: string; sourceId: string; visibility: string }
): void {
  db.prepare(
    `INSERT INTO knowledge_chunk (
       id, source_id, source_kind, chunk_index, content, search_tokens, token_count, content_hash,
       visibility,
       created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
     ) VALUES (?, ?, 'memory', 0, '内容', '内容', 2, ?, ?,
       'system', '系统', 1, 'system', '系统', 1)`
  ).run(input.id, input.sourceId, `hash-${input.id}`, input.visibility);
}

describe('AI 数据库媒体可见性迁移', () => {
  let tempDir: string;
  let dbPath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-ai-migration-test-'));
    dbPath = path.join(tempDir, 'ai.db');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('把已关联消息的普通媒体升级为 public，敏感材料保持 owner 并级联来源与切片', () => {
    const setup = openAiDatabase(dbPath);
    insertMedia(setup, {
      id: 'media-normal',
      originalName: 'Kuroba-星茶会.mp3',
      visibility: 'owner',
    });
    insertMedia(setup, {
      id: 'media-sensitive',
      originalName: '2023年个人所得税纳税申报表.doc',
      visibility: 'owner',
    });
    insertMedia(setup, { id: 'media-unlinked', originalName: 'draft.png', visibility: 'owner' });
    insertSource(setup, {
      id: 'source-normal',
      sourceType: 'audio',
      sourceRefId: 'media-normal',
      title: 'Kuroba-星茶会.mp3',
      rawText: '这首歌我挺喜欢听的',
    });
    insertSource(setup, {
      id: 'source-sensitive',
      sourceType: 'file',
      sourceRefId: 'media-sensitive',
      title: '2023年个人所得税纳税申报表.doc',
      rawText: '附件上传验证',
    });
    insertChunk(setup, {
      id: 'chunk-sensitive',
      sourceId: 'source-sensitive',
      visibility: 'public',
    });
    setup.pragma('user_version = 0');
    setup.close();

    const db = openAiDatabase(dbPath);
    try {
      expect(db.pragma('user_version', { simple: true })).toBe(1);
      expect(
        db.prepare("SELECT visibility FROM media_asset WHERE id = 'media-normal'").get()
      ).toEqual({ visibility: 'public' });
      expect(
        db.prepare("SELECT visibility FROM media_asset WHERE id = 'media-sensitive'").get()
      ).toEqual({ visibility: 'owner' });
      expect(
        db.prepare("SELECT visibility FROM media_asset WHERE id = 'media-unlinked'").get()
      ).toEqual({ visibility: 'owner' });
      expect(
        db
          .prepare("SELECT visibility, wiki_dirty FROM memory_source WHERE id = 'source-normal'")
          .get()
      ).toEqual({ visibility: 'public', wiki_dirty: 0 });
      expect(
        db
          .prepare("SELECT visibility, wiki_dirty FROM memory_source WHERE id = 'source-sensitive'")
          .get()
      ).toEqual({ visibility: 'owner', wiki_dirty: 1 });
      expect(
        db.prepare("SELECT visibility FROM knowledge_chunk WHERE id = 'chunk-sensitive'").get()
      ).toEqual({ visibility: 'owner' });
    } finally {
      db.close();
    }
  });

  it('迁移只执行一次，后续手动调整为 owner 不会被再次覆盖', () => {
    const setup = openAiDatabase(dbPath);
    insertMedia(setup, { id: 'media-normal', originalName: 'album.mp3', visibility: 'owner' });
    insertSource(setup, {
      id: 'source-normal',
      sourceType: 'audio',
      sourceRefId: 'media-normal',
      title: 'album.mp3',
      rawText: '喜欢的歌',
    });
    setup.pragma('user_version = 0');
    setup.close();

    const migrated = openAiDatabase(dbPath);
    migrated.prepare("UPDATE media_asset SET visibility = 'owner' WHERE id = 'media-normal'").run();
    migrated.close();

    const reopened = openAiDatabase(dbPath);
    try {
      expect(
        reopened.prepare("SELECT visibility FROM media_asset WHERE id = 'media-normal'").get()
      ).toEqual({ visibility: 'owner' });
    } finally {
      reopened.close();
    }
  });
});
