import { Injectable } from '@nestjs/common';

import { createAuditFields, nowMs } from '../../../common/audit';
import { AiDbService } from '../../../database/ai/ai-db.service';

import type {
  CompiledWikiPageInput,
  GraphNodeRecord,
  GraphRelationResult,
  IngestJobRecord,
  KnowledgeChunkRecord,
  KnowledgeRepository,
  MemorySourceRecord,
  NewChunkInput,
  NewMemorySourceInput,
  PublishedMemorySourcesResult,
  RestrictedMemorySourceResult,
  WikiCompileRunRecord,
  WikiPageRecord,
} from '../domain/knowledge.models';
import type { AuditActor, Visibility } from '@personal-profile/shared';
import type Database from 'better-sqlite3';

type Db = Database.Database;

interface MemorySourceRow {
  id: string;
  source_type: string;
  source_ref_id: string | null;
  message_id: string | null;
  title: string;
  raw_text: string;
  extracted_text: string;
  url: string | null;
  mime_type: string | null;
  visibility: Visibility;
  content_hash: string;
  wiki_dirty: number;
  wiki_compiled_at: number | null;
  ingest_status: string;
  created_at: number;
  updated_at: number;
}

interface ChunkRow {
  id: string;
  source_id: string;
  source_kind: 'memory' | 'wiki';
  chunk_index: number;
  content: string;
  search_tokens: string;
  token_count: number;
  content_hash: string;
  visibility: Visibility;
  created_at: number;
  updated_at: number;
  source_title?: string | null;
  source_created_at: number | null;
  source_updated_at: number | null;
  source_type: string | null;
  source_ref_id: string | null;
  media_visibility: Visibility | null;
}

interface JobRow {
  id: string;
  target_type: 'memory' | 'wiki_page';
  target_id: string;
  type: 'chunk' | 'embed' | 'graph';
  status: 'pending' | 'running' | 'succeeded' | 'failed';
  attempts: number;
  next_run_at: number | null;
  error_message: string | null;
  created_at: number;
}

interface GraphNodeRow {
  id: string;
  name: string;
  normalized_name: string;
  node_type: string;
  aliases: string;
  summary: string;
  visibility: Visibility;
}

interface WikiPageRow {
  id: string;
  slug: string;
  title: string;
  summary: string;
  content_md: string;
  topic: string;
  status: string;
  version: number;
  compiled_at: number;
  source_watermark: number;
  citations: string;
  visibility: Visibility;
}

interface WikiRunRow {
  id: string;
  trigger: 'scheduled' | 'manual';
  status: 'running' | 'succeeded' | 'failed' | 'skipped';
  watermark_before: number;
  watermark_after: number;
  range_start_at: number;
  range_end_at: number;
  changed_source_count: number;
  pages_created: number;
  pages_updated: number;
  llm_tokens: number;
  started_at: number;
  finished_at: number | null;
  error_message: string | null;
}

function mapSource(row: MemorySourceRow): MemorySourceRecord {
  return {
    id: row.id,
    sourceType: row.source_type,
    sourceRefId: row.source_ref_id,
    messageId: row.message_id,
    title: row.title,
    rawText: row.raw_text,
    extractedText: row.extracted_text,
    url: row.url,
    mimeType: row.mime_type,
    visibility: row.visibility,
    contentHash: row.content_hash,
    wikiDirty: row.wiki_dirty,
    wikiCompiledAt: row.wiki_compiled_at,
    ingestStatus: row.ingest_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapChunk(row: ChunkRow): KnowledgeChunkRecord {
  return {
    id: row.id,
    sourceId: row.source_id,
    sourceKind: row.source_kind,
    chunkIndex: row.chunk_index,
    content: row.content,
    searchTokens: row.search_tokens,
    tokenCount: row.token_count,
    contentHash: row.content_hash,
    visibility: row.visibility,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sourceTitle: row.source_title ?? undefined,
    sourceCreatedAt: row.source_created_at ?? undefined,
    sourceUpdatedAt: row.source_updated_at ?? undefined,
    sourceType: row.source_type ?? undefined,
    sourceRefId: row.source_ref_id ?? undefined,
    mediaVisibility: row.media_visibility ?? null,
  };
}

function mapJob(row: JobRow): IngestJobRecord {
  return {
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    type: row.type,
    status: row.status,
    attempts: row.attempts,
    nextRunAt: row.next_run_at,
    errorMessage: row.error_message,
    createdAt: row.created_at,
  };
}

function mapGraphNode(row: GraphNodeRow): GraphNodeRecord {
  let aliases: string[] = [];
  try {
    const parsed = JSON.parse(row.aliases) as unknown;
    if (Array.isArray(parsed)) {
      aliases = parsed.filter((item): item is string => typeof item === 'string');
    }
  } catch {
    aliases = [];
  }
  return {
    id: row.id,
    name: row.name,
    normalizedName: row.normalized_name,
    nodeType: row.node_type,
    aliases,
    summary: row.summary,
    visibility: row.visibility,
  };
}

function mapWikiPage(row: WikiPageRow): WikiPageRecord {
  let citations: string[] = [];
  try {
    const parsed = JSON.parse(row.citations) as unknown;
    if (Array.isArray(parsed)) {
      citations = parsed.filter((item): item is string => typeof item === 'string');
    }
  } catch {
    citations = [];
  }
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    contentMd: row.content_md,
    topic: row.topic,
    status: row.status,
    version: row.version,
    compiledAt: row.compiled_at,
    sourceWatermark: row.source_watermark,
    citations,
    visibility: row.visibility,
  };
}

function mapWikiRun(row: WikiRunRow): WikiCompileRunRecord {
  return {
    id: row.id,
    trigger: row.trigger,
    status: row.status,
    rangeStartAt: row.range_start_at,
    rangeEndAt: row.range_end_at,
    changedSourceCount: row.changed_source_count,
    pagesCreated: row.pages_created,
    pagesUpdated: row.pages_updated,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    errorMessage: row.error_message,
    watermarkBefore: row.watermark_before,
    watermarkAfter: row.watermark_after,
    llmTokens: row.llm_tokens,
  };
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function chunkSelectSql(): string {
  return `SELECT k.id, k.source_id, k.source_kind, k.chunk_index, k.content, k.search_tokens,
                 k.token_count, k.content_hash, k.visibility, k.created_at, k.updated_at,
                 CASE WHEN k.source_kind = 'wiki' THEN COALESCE(wp.title, '')
                      ELSE COALESCE(ms.title, '') END AS source_title,
                 CASE WHEN k.source_kind = 'wiki' THEN wp.created_at
                      ELSE ms.created_at END AS source_created_at,
                 CASE WHEN k.source_kind = 'wiki' THEN wp.updated_at
                      ELSE ms.updated_at END AS source_updated_at,
                 CASE WHEN k.source_kind = 'memory' THEN ms.source_type ELSE NULL END AS source_type,
                 CASE WHEN k.source_kind = 'memory' THEN ms.source_ref_id ELSE NULL END AS source_ref_id,
                 CASE WHEN k.source_kind = 'memory' THEN ma.visibility ELSE NULL END AS media_visibility
          FROM knowledge_chunk k
          LEFT JOIN memory_source ms ON k.source_kind = 'memory' AND ms.id = k.source_id
          LEFT JOIN wiki_page wp ON k.source_kind = 'wiki' AND wp.id = k.source_id
          LEFT JOIN media_asset ma ON k.source_kind = 'memory' AND ma.id = ms.source_ref_id`;
}

/** 知识库 SQLite 仓储：全部业务表读写都在此实现并写入通用审计字段 */
@Injectable()
export class SqliteKnowledgeRepository implements KnowledgeRepository {
  constructor(private readonly aiDb: AiDbService) {}

  private get db(): Db {
    return this.aiDb.db;
  }

  createMemorySource(input: NewMemorySourceInput): MemorySourceRecord {
    const audit = createAuditFields(input.actor);
    this.db
      .prepare(
        `INSERT INTO memory_source (
          id, source_type, source_ref_id, message_id, title, raw_text, extracted_text, url, mime_type,
          visibility, content_hash, wiki_dirty, wiki_compiled_at, ingest_status,
          created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, 'pending', ?, ?, ?, ?, ?, ?)`
      )
      .run(
        audit.id,
        input.sourceType,
        input.sourceRefId,
        input.messageId,
        input.title,
        input.rawText,
        input.extractedText,
        input.url,
        input.mimeType,
        input.visibility,
        input.contentHash,
        audit.createdById,
        audit.createdByName,
        audit.createdAt,
        audit.updatedById,
        audit.updatedByName,
        audit.updatedAt
      );
    return this.findMemorySourceById(audit.id)!;
  }

  findMemorySourceByRef(sourceType: string, sourceRefId: string): MemorySourceRecord | null {
    const row = this.db
      .prepare(
        'SELECT * FROM memory_source WHERE source_type = ? AND source_ref_id = ? ORDER BY created_at ASC LIMIT 1'
      )
      .get(sourceType, sourceRefId) as MemorySourceRow | undefined;
    return row ? mapSource(row) : null;
  }

  findMemorySourceById(id: string): MemorySourceRecord | null {
    const row = this.db.prepare('SELECT * FROM memory_source WHERE id = ?').get(id) as
      MemorySourceRow | undefined;
    return row ? mapSource(row) : null;
  }

  updateMemorySource(
    id: string,
    patch: Partial<
      Pick<
        MemorySourceRecord,
        'title' | 'rawText' | 'extractedText' | 'ingestStatus' | 'contentHash' | 'url' | 'wikiDirty'
      >
    >,
    actor: AuditActor
  ): void {
    const current = this.findMemorySourceById(id);
    if (!current) {
      return;
    }
    const now = nowMs();
    this.db
      .prepare(
        `UPDATE memory_source
         SET title = ?, raw_text = ?, extracted_text = ?, ingest_status = ?, content_hash = ?, url = ?, wiki_dirty = ?,
             updated_by_id = ?, updated_by_name = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.title ?? current.title,
        patch.rawText ?? current.rawText,
        patch.extractedText ?? current.extractedText,
        patch.ingestStatus ?? current.ingestStatus,
        patch.contentHash ?? current.contentHash,
        patch.url === undefined ? current.url : patch.url,
        patch.wikiDirty ?? current.wikiDirty,
        actor.id,
        actor.name,
        now,
        id
      );
  }

  listPublicSourcesForWikiCompile(rangeStartAt: number, rangeEndAt: number): MemorySourceRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM memory_source
         WHERE visibility = 'public'
           AND (wiki_dirty = 1 OR (updated_at > ? AND updated_at <= ?))
         ORDER BY updated_at ASC, id ASC`
      )
      .all(rangeStartAt, rangeEndAt) as MemorySourceRow[];
    return rows.map(mapSource);
  }

  /** 全部公开长期记忆来源（含 profile 简历来源），供游客敏感信息是否已公开的判定 */
  listPublicMemorySources(): MemorySourceRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM memory_source WHERE visibility = 'public' ORDER BY created_at ASC, id ASC`
      )
      .all() as MemorySourceRow[];
    return rows.map(mapSource);
  }

  listSourcesByMessageId(messageId: string): MemorySourceRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM memory_source WHERE message_id = ? ORDER BY created_at ASC')
      .all(messageId) as MemorySourceRow[];
    return rows.map(mapSource);
  }

  searchMemorySourcesByKeywords(keywords: string[], limit: number): MemorySourceRecord[] {
    const cleaned = keywords
      .map((keyword) => keyword.trim())
      .filter((keyword) => keyword.length > 0);
    if (cleaned.length === 0 || limit <= 0) {
      return [];
    }
    const clauses: string[] = [];
    const params: Array<string | number> = [];
    for (const keyword of cleaned) {
      const pattern = `%${escapeLikePattern(keyword)}%`;
      clauses.push(
        `(ms.title LIKE ? ESCAPE '\\'
          OR ms.raw_text LIKE ? ESCAPE '\\'
          OR ms.extracted_text LIKE ? ESCAPE '\\'
          OR EXISTS (
            SELECT 1 FROM media_asset ma
            WHERE ma.id = ms.source_ref_id AND ma.original_name LIKE ? ESCAPE '\\'
          ))`
      );
      params.push(pattern, pattern, pattern, pattern);
    }
    params.push(limit);
    const rows = this.db
      .prepare(
        `SELECT ms.* FROM memory_source ms
         WHERE ms.source_type <> 'profile' AND ${clauses.join(' AND ')}
         ORDER BY ms.updated_at DESC, ms.id ASC
         LIMIT ?`
      )
      .all(...params) as MemorySourceRow[];
    return rows.map(mapSource);
  }

  publishMemorySources(sourceIds: string[], actor: AuditActor): PublishedMemorySourcesResult {
    const uniqueIds = [...new Set(sourceIds)];
    const empty: PublishedMemorySourcesResult = {
      sourceIds: [],
      chunkCount: 0,
      mediaIds: [],
      graphEdgeCount: 0,
      graphNodeCount: 0,
    };
    if (uniqueIds.length === 0) {
      return empty;
    }
    const publish = this.db.transaction((): PublishedMemorySourcesResult => {
      const placeholders = uniqueIds.map(() => '?').join(', ');
      const rows = this.db
        .prepare(`SELECT * FROM memory_source WHERE id IN (${placeholders})`)
        .all(...uniqueIds) as MemorySourceRow[];
      if (rows.length === 0) {
        return empty;
      }
      const rowById = new Map(rows.map((row) => [row.id, row]));
      const ordered = uniqueIds
        .map((id) => rowById.get(id))
        .filter((row): row is MemorySourceRow => Boolean(row));
      const now = nowMs();
      const mediaSourceTypes = new Set(['image', 'audio', 'video', 'file']);
      const publishedSourceIds: string[] = [];
      const mediaIds: string[] = [];
      let chunkCount = 0;
      let graphEdgeCount = 0;
      let graphNodeCount = 0;

      const updateSource = this.db.prepare(
        `UPDATE memory_source
         SET visibility = 'public', wiki_dirty = 1,
             updated_by_id = ?, updated_by_name = ?, updated_at = ?
         WHERE id = ?`
      );
      const selectChunkIds = this.db.prepare(
        "SELECT id FROM knowledge_chunk WHERE source_id = ? AND source_kind = 'memory'"
      );
      const deleteVec = this.db.prepare('DELETE FROM vec_chunks WHERE chunk_id = ?');
      const hasPendingEmbed = this.db.prepare(
        `SELECT id FROM ingest_job
         WHERE target_type = 'memory' AND target_id = ? AND type = 'embed'
           AND status IN ('pending', 'running')
         LIMIT 1`
      );
      const updateMedia = this.db.prepare(
        `UPDATE media_asset SET visibility = 'public',
           updated_by_id = ?, updated_by_name = ?, updated_at = ?
         WHERE id = ? AND visibility = 'owner'`
      );

      for (const row of ordered) {
        updateSource.run(actor.id, actor.name, now, row.id);
        publishedSourceIds.push(row.id);

        const chunkIds = (selectChunkIds.all(row.id) as Array<{ id: string }>).map(
          (item) => item.id
        );
        if (chunkIds.length > 0) {
          chunkCount += chunkIds.length;
          const chunkPlaceholders = chunkIds.map(() => '?').join(', ');
          this.db
            .prepare(
              `UPDATE knowledge_chunk
               SET visibility = 'public', updated_by_id = ?, updated_by_name = ?, updated_at = ?
               WHERE id IN (${chunkPlaceholders})`
            )
            .run(actor.id, actor.name, now, ...chunkIds);
          for (const chunkId of chunkIds) {
            deleteVec.run(chunkId);
          }
          if (!hasPendingEmbed.get(row.id)) {
            this.createIngestJobSync(
              this.db,
              { targetType: 'memory', targetId: row.id, type: 'embed', nextRunAt: now },
              actor
            );
          }
          const edgeRows = this.db
            .prepare(
              `SELECT id, from_node_id, to_node_id FROM graph_edge
               WHERE source_chunk_id IN (${chunkPlaceholders})`
            )
            .all(...chunkIds) as Array<{
            id: string;
            from_node_id: string;
            to_node_id: string;
          }>;
          const nodeIds = [
            ...new Set(edgeRows.flatMap((edge) => [edge.from_node_id, edge.to_node_id])),
          ];
          if (edgeRows.length > 0) {
            const edgeInfo = this.db
              .prepare(
                `UPDATE graph_edge
                 SET visibility = 'public', updated_by_id = ?, updated_by_name = ?, updated_at = ?
                 WHERE source_chunk_id IN (${chunkPlaceholders})`
              )
              .run(actor.id, actor.name, now, ...chunkIds);
            graphEdgeCount += edgeInfo.changes;
          }
          if (nodeIds.length > 0) {
            const nodePlaceholders = nodeIds.map(() => '?').join(', ');
            const nodeInfo = this.db
              .prepare(
                `UPDATE graph_node
                 SET visibility = CASE WHEN EXISTS (
                       SELECT 1 FROM graph_edge e
                       WHERE e.visibility = 'public'
                         AND (e.from_node_id = graph_node.id OR e.to_node_id = graph_node.id)
                     ) THEN 'public' ELSE 'owner' END,
                     updated_by_id = ?, updated_by_name = ?, updated_at = ?
                 WHERE id IN (${nodePlaceholders})`
              )
              .run(actor.id, actor.name, now, ...nodeIds);
            graphNodeCount += nodeInfo.changes;
          }
        }

        if (mediaSourceTypes.has(row.source_type) && row.source_ref_id) {
          const info = updateMedia.run(actor.id, actor.name, now, row.source_ref_id);
          if (info.changes > 0) {
            mediaIds.push(row.source_ref_id);
          }
        }
      }

      return {
        sourceIds: publishedSourceIds,
        chunkCount,
        mediaIds: [...new Set(mediaIds)],
        graphEdgeCount,
        graphNodeCount,
      };
    });
    return publish();
  }

  restrictMemorySourceToOwner(sourceId: string, actor: AuditActor): RestrictedMemorySourceResult {
    const restrict = this.db.transaction((): RestrictedMemorySourceResult => {
      const row = this.db.prepare('SELECT * FROM memory_source WHERE id = ?').get(sourceId) as
        MemorySourceRow | undefined;
      if (!row) {
        return {
          sourceId: null,
          mediaId: null,
          chunkCount: 0,
          graphEdgeCount: 0,
          graphNodeCount: 0,
        };
      }
      const now = nowMs();
      this.db
        .prepare(
          `UPDATE memory_source
           SET visibility = 'owner', wiki_dirty = 1,
               updated_by_id = ?, updated_by_name = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(actor.id, actor.name, now, sourceId);

      let mediaId: string | null = null;
      if (['image', 'audio', 'video', 'file'].includes(row.source_type) && row.source_ref_id) {
        this.db
          .prepare(
            `UPDATE media_asset
             SET visibility = 'owner', updated_by_id = ?, updated_by_name = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(actor.id, actor.name, now, row.source_ref_id);
        mediaId = row.source_ref_id;
      }

      const chunkIds = (
        this.db
          .prepare("SELECT id FROM knowledge_chunk WHERE source_id = ? AND source_kind = 'memory'")
          .all(sourceId) as Array<{ id: string }>
      ).map((item) => item.id);
      let graphEdgeCount = 0;
      let graphNodeCount = 0;
      if (chunkIds.length > 0) {
        const chunkPlaceholders = chunkIds.map(() => '?').join(', ');
        this.db
          .prepare(
            `UPDATE knowledge_chunk
             SET visibility = 'owner', updated_by_id = ?, updated_by_name = ?, updated_at = ?
             WHERE id IN (${chunkPlaceholders})`
          )
          .run(actor.id, actor.name, now, ...chunkIds);
        const deleteVec = this.db.prepare('DELETE FROM vec_chunks WHERE chunk_id = ?');
        for (const chunkId of chunkIds) {
          deleteVec.run(chunkId);
        }
        const edgeRows = this.db
          .prepare(
            `SELECT id, from_node_id, to_node_id FROM graph_edge
             WHERE source_chunk_id IN (${chunkPlaceholders})`
          )
          .all(...chunkIds) as Array<{
          id: string;
          from_node_id: string;
          to_node_id: string;
        }>;
        const nodeIds = [
          ...new Set(edgeRows.flatMap((edge) => [edge.from_node_id, edge.to_node_id])),
        ];
        if (edgeRows.length > 0) {
          const edgeInfo = this.db
            .prepare(
              `UPDATE graph_edge
               SET visibility = 'owner', updated_by_id = ?, updated_by_name = ?, updated_at = ?
               WHERE source_chunk_id IN (${chunkPlaceholders})`
            )
            .run(actor.id, actor.name, now, ...chunkIds);
          graphEdgeCount = edgeInfo.changes;
        }
        if (nodeIds.length > 0) {
          const nodePlaceholders = nodeIds.map(() => '?').join(', ');
          const nodeInfo = this.db
            .prepare(
              `UPDATE graph_node
               SET visibility = CASE WHEN EXISTS (
                     SELECT 1 FROM graph_edge e
                     WHERE e.visibility = 'public'
                       AND (e.from_node_id = graph_node.id OR e.to_node_id = graph_node.id)
                   ) THEN 'public' ELSE 'owner' END,
                   updated_by_id = ?, updated_by_name = ?, updated_at = ?
               WHERE id IN (${nodePlaceholders})`
            )
            .run(actor.id, actor.name, now, ...nodeIds);
          graphNodeCount = nodeInfo.changes;
        }
      }

      return {
        sourceId,
        mediaId,
        chunkCount: chunkIds.length,
        graphEdgeCount,
        graphNodeCount,
      };
    });
    return restrict();
  }

  createIngestJob(
    input: {
      targetType: 'memory' | 'wiki_page';
      targetId: string;
      type: 'chunk' | 'embed' | 'graph';
      nextRunAt: number | null;
    },
    actor: AuditActor
  ): IngestJobRecord {
    return this.createIngestJobSync(this.db, input, actor);
  }

  private createIngestJobSync(
    db: Db,
    input: {
      targetType: 'memory' | 'wiki_page';
      targetId: string;
      type: 'chunk' | 'embed' | 'graph';
      nextRunAt: number | null;
    },
    actor: AuditActor
  ): IngestJobRecord {
    const audit = createAuditFields(actor);
    db.prepare(
      `INSERT INTO ingest_job (
        id, target_type, target_id, type, status, attempts, next_run_at, error_message,
        created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
      ) VALUES (?, ?, ?, ?, 'pending', 0, ?, NULL, ?, ?, ?, ?, ?, ?)`
    ).run(
      audit.id,
      input.targetType,
      input.targetId,
      input.type,
      input.nextRunAt,
      audit.createdById,
      audit.createdByName,
      audit.createdAt,
      audit.updatedById,
      audit.updatedByName,
      audit.updatedAt
    );
    return {
      id: audit.id,
      targetType: input.targetType,
      targetId: input.targetId,
      type: input.type,
      status: 'pending',
      attempts: 0,
      nextRunAt: input.nextRunAt,
      errorMessage: null,
      createdAt: audit.createdAt,
    };
  }

  activateJobsForMessage(messageId: string, now: number): void {
    this.db
      .prepare(
        `UPDATE ingest_job SET next_run_at = ?, updated_by_id = 'system', updated_by_name = '系统', updated_at = ?
         WHERE status = 'pending' AND next_run_at IS NULL AND target_type = 'memory'
           AND target_id IN (SELECT id FROM memory_source WHERE message_id = ?)`
      )
      .run(now, now, messageId);
  }

  claimJobs(limit: number, now: number): IngestJobRecord[] {
    const claim = this.db.transaction((): IngestJobRecord[] => {
      const rows = this.db
        .prepare(
          `SELECT * FROM ingest_job
           WHERE status = 'pending' AND next_run_at IS NOT NULL AND next_run_at <= ?
           ORDER BY created_at ASC, id ASC LIMIT ?`
        )
        .all(now, limit) as JobRow[];
      const claimed: IngestJobRecord[] = [];
      const update = this.db.prepare(
        `UPDATE ingest_job SET status = 'running', attempts = attempts + 1,
           updated_by_id = 'system', updated_by_name = '系统', updated_at = ? WHERE id = ?`
      );
      for (const row of rows) {
        update.run(now, row.id);
        claimed.push(mapJob({ ...row, status: 'running', attempts: row.attempts + 1 }));
      }
      return claimed;
    });
    return claim();
  }

  completeJob(id: string, actor: AuditActor): void {
    const now = nowMs();
    this.db
      .prepare(
        `UPDATE ingest_job SET status = 'succeeded', error_message = NULL,
           updated_by_id = ?, updated_by_name = ?, updated_at = ? WHERE id = ?`
      )
      .run(actor.id, actor.name, now, id);
  }

  failJob(id: string, errorMessage: string, nextRunAt: number | null, actor: AuditActor): void {
    const now = nowMs();
    this.db
      .prepare(
        `UPDATE ingest_job SET status = ?, next_run_at = ?, error_message = ?,
           updated_by_id = ?, updated_by_name = ?, updated_at = ? WHERE id = ?`
      )
      .run(
        nextRunAt === null ? 'failed' : 'pending',
        nextRunAt,
        errorMessage.slice(0, 1000),
        actor.id,
        actor.name,
        now,
        id
      );
  }

  replaceChunks(
    sourceId: string,
    sourceKind: 'memory' | 'wiki',
    chunks: NewChunkInput[],
    actor: AuditActor
  ): KnowledgeChunkRecord[] {
    const replace = this.db.transaction((): KnowledgeChunkRecord[] =>
      this.replaceChunksSync(this.db, sourceId, sourceKind, chunks, actor)
    );
    return replace();
  }

  private replaceChunksSync(
    db: Db,
    sourceId: string,
    sourceKind: 'memory' | 'wiki',
    chunks: NewChunkInput[],
    actor: AuditActor
  ): KnowledgeChunkRecord[] {
    const oldRows = db
      .prepare(
        'SELECT rowid, id, search_tokens FROM knowledge_chunk WHERE source_id = ? AND source_kind = ?'
      )
      .all(sourceId, sourceKind) as Array<{ rowid: number; id: string; search_tokens: string }>;
    const deleteFts = db.prepare(
      `INSERT INTO chunk_fts(chunk_fts, rowid, search_tokens) VALUES ('delete', ?, ?)`
    );
    const deleteVec = db.prepare('DELETE FROM vec_chunks WHERE chunk_id = ?');
    for (const row of oldRows) {
      deleteFts.run(row.rowid, row.search_tokens);
      deleteVec.run(row.id);
    }
    db.prepare('DELETE FROM knowledge_chunk WHERE source_id = ? AND source_kind = ?').run(
      sourceId,
      sourceKind
    );

    const insertChunk = db.prepare(
      `INSERT INTO knowledge_chunk (
        id, source_id, source_kind, chunk_index, content, search_tokens, token_count, content_hash, visibility,
        created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertFts = db.prepare('INSERT INTO chunk_fts(rowid, search_tokens) VALUES (?, ?)');
    const now = nowMs();
    const result: KnowledgeChunkRecord[] = [];
    chunks.forEach((chunk, index) => {
      const audit = createAuditFields(actor, now);
      insertChunk.run(
        audit.id,
        sourceId,
        sourceKind,
        index,
        chunk.content,
        chunk.searchTokens,
        chunk.tokenCount,
        chunk.contentHash,
        chunk.visibility,
        audit.createdById,
        audit.createdByName,
        audit.createdAt,
        audit.updatedById,
        audit.updatedByName,
        audit.updatedAt
      );
      const inserted = db
        .prepare('SELECT rowid FROM knowledge_chunk WHERE id = ?')
        .get(audit.id) as { rowid: number };
      insertFts.run(inserted.rowid, chunk.searchTokens);
      result.push({
        id: audit.id,
        sourceId,
        sourceKind,
        chunkIndex: index,
        content: chunk.content,
        searchTokens: chunk.searchTokens,
        tokenCount: chunk.tokenCount,
        contentHash: chunk.contentHash,
        visibility: chunk.visibility,
        createdAt: now,
        updatedAt: now,
      });
    });
    return result;
  }

  getChunksForSource(sourceId: string, sourceKind?: 'memory' | 'wiki'): KnowledgeChunkRecord[] {
    const rows = sourceKind
      ? (this.db
          .prepare(
            `${chunkSelectSql()} WHERE k.source_id = ? AND k.source_kind = ? ORDER BY k.chunk_index ASC`
          )
          .all(sourceId, sourceKind) as ChunkRow[])
      : (this.db
          .prepare(`${chunkSelectSql()} WHERE k.source_id = ? ORDER BY k.chunk_index ASC`)
          .all(sourceId) as ChunkRow[]);
    return rows.map(mapChunk);
  }

  getUnembeddedChunks(sourceId: string, sourceKind: 'memory' | 'wiki'): KnowledgeChunkRecord[] {
    const rows = this.db
      .prepare(
        `${chunkSelectSql()}
         LEFT JOIN vec_chunks v ON v.chunk_id = k.id
         WHERE k.source_id = ? AND k.source_kind = ? AND v.chunk_id IS NULL
         ORDER BY k.chunk_index ASC`
      )
      .all(sourceId, sourceKind) as ChunkRow[];
    return rows.map(mapChunk);
  }

  upsertVecChunk(chunkId: string, vector: number[], visibility: Visibility): void {
    if (vector.length !== 1024) {
      throw new Error('向量维度不为 1024');
    }
    const values = Float32Array.from(vector);
    const buffer = Buffer.from(values.buffer);
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM vec_chunks WHERE chunk_id = ?').run(chunkId);
      this.db
        .prepare('INSERT INTO vec_chunks(chunk_id, embedding, visibility) VALUES (?, ?, ?)')
        .run(chunkId, buffer, visibility);
    });
    tx();
  }

  /** 维护函数：从 knowledge_chunk 重建 FTS5 关键词索引（向量索引由 embed 任务补齐） */
  rebuildFtsIndex(): void {
    this.db.prepare("INSERT INTO chunk_fts(chunk_fts) VALUES('rebuild')").run();
  }

  ftsSearch(matchQuery: string, visibilities: Visibility[], limit: number): KnowledgeChunkRecord[] {
    if (!matchQuery || visibilities.length === 0) {
      return [];
    }
    const placeholders = visibilities.map(() => '?').join(', ');
    const rows = this.db
      .prepare(
        `SELECT k.id, k.source_id, k.source_kind, k.chunk_index, k.content, k.search_tokens,
                k.token_count, k.content_hash, k.visibility, k.created_at, k.updated_at,
                CASE WHEN k.source_kind = 'wiki' THEN COALESCE(wp.title, '')
                     ELSE COALESCE(ms.title, '') END AS source_title,
                CASE WHEN k.source_kind = 'wiki' THEN wp.created_at
                     ELSE ms.created_at END AS source_created_at,
                CASE WHEN k.source_kind = 'wiki' THEN wp.updated_at
                     ELSE ms.updated_at END AS source_updated_at,
                CASE WHEN k.source_kind = 'memory' THEN ms.source_type ELSE NULL END AS source_type,
                CASE WHEN k.source_kind = 'memory' THEN ms.source_ref_id ELSE NULL END AS source_ref_id,
                CASE WHEN k.source_kind = 'memory' THEN ma.visibility ELSE NULL END AS media_visibility
         FROM chunk_fts
         JOIN knowledge_chunk k ON k.rowid = chunk_fts.rowid
         LEFT JOIN memory_source ms ON k.source_kind = 'memory' AND ms.id = k.source_id
         LEFT JOIN wiki_page wp ON k.source_kind = 'wiki' AND wp.id = k.source_id
         LEFT JOIN media_asset ma ON k.source_kind = 'memory' AND ma.id = ms.source_ref_id
         WHERE chunk_fts MATCH ? AND k.visibility IN (${placeholders})
         ORDER BY bm25(chunk_fts) ASC, k.id ASC
         LIMIT ?`
      )
      .all(matchQuery, ...visibilities, limit) as ChunkRow[];
    return rows.map(mapChunk);
  }

  vectorSearch(
    queryVector: number[],
    visibilities: Visibility[],
    limit: number
  ): Array<{ chunk: KnowledgeChunkRecord; distance: number }> {
    if (queryVector.length !== 1024 || visibilities.length === 0) {
      return [];
    }
    const values = Float32Array.from(queryVector);
    const buffer = Buffer.from(values.buffer);
    const matches: Array<{ id: string; distance: number }> = [];
    for (const visibility of visibilities) {
      const rows = this.db
        .prepare(
          'SELECT chunk_id AS id, distance FROM vec_chunks WHERE embedding MATCH ? AND k = ? AND visibility = ?'
        )
        .all(buffer, limit, visibility) as Array<{ id: string; distance: number }>;
      matches.push(...rows);
    }
    matches.sort((a, b) =>
      a.distance !== b.distance ? a.distance - b.distance : a.id.localeCompare(b.id)
    );
    const limited = matches.slice(0, limit);
    const chunkMap = new Map(
      this.getChunksByIds(limited.map((item) => item.id)).map((chunk) => [chunk.id, chunk])
    );
    const result: Array<{ chunk: KnowledgeChunkRecord; distance: number }> = [];
    for (const match of limited) {
      const chunk = chunkMap.get(match.id);
      if (chunk) {
        result.push({ chunk, distance: match.distance });
      }
    }
    return result;
  }

  getChunksByIds(ids: string[]): KnowledgeChunkRecord[] {
    if (ids.length === 0) {
      return [];
    }
    const placeholders = ids.map(() => '?').join(', ');
    const rows = this.db
      .prepare(`${chunkSelectSql()} WHERE k.id IN (${placeholders})`)
      .all(...ids) as ChunkRow[];
    return rows.map(mapChunk);
  }

  upsertGraphNode(
    input: {
      name: string;
      normalizedName: string;
      nodeType: string;
      aliases: string[];
      summary: string;
      visibility: Visibility;
    },
    actor: AuditActor
  ): GraphNodeRecord {
    const existingRow = this.db
      .prepare('SELECT * FROM graph_node WHERE normalized_name = ? AND node_type = ?')
      .get(input.normalizedName, input.nodeType) as GraphNodeRow | undefined;
    const now = nowMs();
    if (existingRow) {
      const existing = mapGraphNode(existingRow);
      const aliases = [...new Set([...existing.aliases, ...input.aliases, input.name])].filter(
        Boolean
      );
      const summary =
        input.summary.length > existing.summary.length ? input.summary : existing.summary;
      const visibility =
        existing.visibility === 'owner' || input.visibility === 'owner' ? 'owner' : 'public';
      this.db
        .prepare(
          `UPDATE graph_node SET aliases = ?, summary = ?, visibility = ?,
             updated_by_id = ?, updated_by_name = ?, updated_at = ? WHERE id = ?`
        )
        .run(JSON.stringify(aliases), summary, visibility, actor.id, actor.name, now, existing.id);
      return this.getGraphNodeById(existing.id)!;
    }
    const audit = createAuditFields(actor, now);
    this.db
      .prepare(
        `INSERT INTO graph_node (
          id, name, normalized_name, node_type, aliases, summary, visibility,
          created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        audit.id,
        input.name,
        input.normalizedName,
        input.nodeType,
        JSON.stringify([...new Set([...input.aliases, input.name])].filter(Boolean)),
        input.summary,
        input.visibility,
        audit.createdById,
        audit.createdByName,
        audit.createdAt,
        audit.updatedById,
        audit.updatedByName,
        audit.updatedAt
      );
    return this.getGraphNodeById(audit.id)!;
  }

  private getGraphNodeById(id: string): GraphNodeRecord | null {
    const row = this.db.prepare('SELECT * FROM graph_node WHERE id = ?').get(id) as
      GraphNodeRow | undefined;
    return row ? mapGraphNode(row) : null;
  }

  insertGraphEdge(
    input: {
      fromNodeId: string;
      toNodeId: string;
      relationType: string;
      description: string;
      confidence: number;
      sourceChunkId: string;
      visibility: Visibility;
    },
    actor: AuditActor
  ): void {
    const audit = createAuditFields(actor);
    this.db
      .prepare(
        `INSERT INTO graph_edge (
          id, from_node_id, to_node_id, relation_type, description, confidence, source_chunk_id, visibility,
          created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        audit.id,
        input.fromNodeId,
        input.toNodeId,
        input.relationType,
        input.description,
        input.confidence,
        input.sourceChunkId,
        input.visibility,
        audit.createdById,
        audit.createdByName,
        audit.createdAt,
        audit.updatedById,
        audit.updatedByName,
        audit.updatedAt
      );
  }

  listGraphNodes(visibilities: Visibility[]): GraphNodeRecord[] {
    if (visibilities.length === 0) {
      return [];
    }
    const placeholders = visibilities.map(() => '?').join(', ');
    const rows = this.db
      .prepare(`SELECT * FROM graph_node WHERE visibility IN (${placeholders})`)
      .all(...visibilities) as GraphNodeRow[];
    return rows.map(mapGraphNode);
  }

  expandGraph(
    seedNodeIds: string[],
    visibilities: Visibility[],
    maxDepth: number
  ): GraphRelationResult[] {
    if (seedNodeIds.length === 0 || visibilities.length === 0) {
      return [];
    }
    const seedPlaceholders = seedNodeIds.map(() => '?').join(', ');
    const visPlaceholders = visibilities.map(() => '?').join(', ');
    const rows = this.db
      .prepare(
        `WITH RECURSIVE reach(node_id, depth) AS (
           SELECT id, 0 FROM graph_node WHERE id IN (${seedPlaceholders})
           UNION
           SELECT CASE WHEN e.from_node_id = r.node_id THEN e.to_node_id ELSE e.from_node_id END, r.depth + 1
           FROM reach r
           JOIN graph_edge e ON (e.from_node_id = r.node_id OR e.to_node_id = r.node_id)
           WHERE r.depth < ? AND e.visibility IN (${visPlaceholders})
         )
         SELECT DISTINCT nf.name AS from_name, nt.name AS to_name, e.relation_type, e.description,
                e.confidence, e.source_chunk_id, e.visibility
         FROM graph_edge e
         JOIN graph_node nf ON nf.id = e.from_node_id
         JOIN graph_node nt ON nt.id = e.to_node_id
         WHERE e.visibility IN (${visPlaceholders})
           AND e.from_node_id IN (SELECT node_id FROM reach)
           AND e.to_node_id IN (SELECT node_id FROM reach)
         ORDER BY e.confidence DESC, e.id ASC
         LIMIT 30`
      )
      .all(...seedNodeIds, maxDepth, ...visibilities, ...visibilities) as Array<{
      from_name: string;
      to_name: string;
      relation_type: string;
      description: string;
      confidence: number;
      source_chunk_id: string;
      visibility: Visibility;
    }>;
    return rows.map((row) => ({
      fromName: row.from_name,
      toName: row.to_name,
      relationType: row.relation_type,
      description: row.description,
      confidence: row.confidence,
      sourceChunkId: row.source_chunk_id,
      visibility: row.visibility,
    }));
  }

  listPublishedWikiPages(): WikiPageRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM wiki_page WHERE status = 'published' ORDER BY slug ASC")
      .all() as WikiPageRow[];
    return rows.map(mapWikiPage);
  }

  findWikiPageBySlug(slug: string): WikiPageRecord | null {
    const row = this.db.prepare('SELECT * FROM wiki_page WHERE slug = ?').get(slug) as
      WikiPageRow | undefined;
    return row ? mapWikiPage(row) : null;
  }

  getRunningWikiCompileRun(): WikiCompileRunRecord | null {
    const row = this.db
      .prepare("SELECT * FROM wiki_compile_run WHERE status = 'running' LIMIT 1")
      .get() as WikiRunRow | undefined;
    return row ? mapWikiRun(row) : null;
  }

  findLatestWikiCompileBaseline(): WikiCompileRunRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM wiki_compile_run
         WHERE status IN ('succeeded', 'skipped')
         ORDER BY COALESCE(finished_at, started_at) DESC, started_at DESC, id DESC
         LIMIT 1`
      )
      .get() as WikiRunRow | undefined;
    return row ? mapWikiRun(row) : null;
  }

  createWikiCompileRun(input: {
    trigger: 'scheduled' | 'manual';
    status: 'running';
    changedSourceCount: number;
    startedAt: number;
    watermarkBefore: number;
    rangeStartAt: number;
    rangeEndAt: number;
    actor: AuditActor;
  }): WikiCompileRunRecord {
    const audit = createAuditFields(input.actor, input.startedAt);
    this.db
      .prepare(
        `INSERT INTO wiki_compile_run (
          id, trigger, status, watermark_before, watermark_after, range_start_at, range_end_at,
          changed_source_count, pages_created, pages_updated, llm_tokens, started_at, finished_at,
          error_message, lock_key,
          created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
        ) VALUES (?, ?, 'running', ?, 0, ?, ?, ?, 0, 0, 0, ?, NULL, NULL, 'wiki_compile', ?, ?, ?, ?, ?, ?)`
      )
      .run(
        audit.id,
        input.trigger,
        input.watermarkBefore,
        input.rangeStartAt,
        input.rangeEndAt,
        input.changedSourceCount,
        input.startedAt,
        audit.createdById,
        audit.createdByName,
        audit.createdAt,
        audit.updatedById,
        audit.updatedByName,
        audit.updatedAt
      );
    return this.getWikiCompileRun(audit.id)!;
  }

  finishWikiCompileRun(
    id: string,
    patch: {
      status: 'succeeded' | 'failed' | 'skipped';
      watermarkAfter?: number;
      pagesCreated?: number;
      pagesUpdated?: number;
      finishedAt: number;
      errorMessage?: string | null;
    },
    actor: AuditActor
  ): WikiCompileRunRecord {
    const existing = this.getWikiCompileRun(id);
    if (!existing) {
      throw new Error('Wiki 编译记录不存在');
    }
    this.db
      .prepare(
        `UPDATE wiki_compile_run
         SET status = ?, watermark_after = ?, pages_created = ?, pages_updated = ?,
             finished_at = ?, error_message = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.status,
        patch.watermarkAfter ?? existing.watermarkAfter,
        patch.pagesCreated ?? existing.pagesCreated,
        patch.pagesUpdated ?? existing.pagesUpdated,
        patch.finishedAt,
        patch.errorMessage ?? null,
        actor.id,
        actor.name,
        patch.finishedAt,
        id
      );
    return this.getWikiCompileRun(id)!;
  }

  getWikiCompileRun(id: string): WikiCompileRunRecord | null {
    const row = this.db.prepare('SELECT * FROM wiki_compile_run WHERE id = ?').get(id) as
      WikiRunRow | undefined;
    return row ? mapWikiRun(row) : null;
  }

  applyWikiCompile(input: {
    runId: string;
    pages: CompiledWikiPageInput[];
    processedSources: Array<{ id: string; updatedAt: number }>;
    watermarkAfter: number;
    finishedAt: number;
    actor: AuditActor;
  }): { pagesCreated: number; pagesUpdated: number; clearedCount: number } {
    const apply = this.db.transaction(() => {
      const now = input.finishedAt;
      let pagesCreated = 0;
      let pagesUpdated = 0;
      let clearedCount = 0;

      for (const page of input.pages) {
        const existing = this.findWikiPageBySlug(page.slug);
        let pageId: string;
        if (existing) {
          pagesUpdated += 1;
          pageId = existing.id;
          const versionAudit = createAuditFields(input.actor, now);
          this.db
            .prepare(
              `INSERT INTO wiki_page_version (
                id, page_id, version, content_md, citations, change_summary,
                created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              versionAudit.id,
              pageId,
              existing.version,
              existing.contentMd,
              JSON.stringify(existing.citations),
              '增量编译前自动备份',
              versionAudit.createdById,
              versionAudit.createdByName,
              versionAudit.createdAt,
              versionAudit.updatedById,
              versionAudit.updatedByName,
              versionAudit.updatedAt
            );
          this.db
            .prepare(
              `UPDATE wiki_page
               SET title = ?, summary = ?, content_md = ?, topic = ?, version = ?, compiled_at = ?,
                   source_watermark = ?, citations = ?, visibility = 'public',
                   updated_by_id = ?, updated_by_name = ?, updated_at = ?
               WHERE id = ?`
            )
            .run(
              page.title,
              page.summary,
              page.contentMd,
              page.topic,
              existing.version + 1,
              now,
              input.watermarkAfter,
              JSON.stringify(page.citations),
              input.actor.id,
              input.actor.name,
              now,
              pageId
            );
        } else {
          pagesCreated += 1;
          pageId = page.id;
          const audit = createAuditFields(input.actor, now);
          this.db
            .prepare(
              `INSERT INTO wiki_page (
                id, slug, title, summary, content_md, topic, status, version, compiled_at,
                source_watermark, citations, visibility,
                created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, 'published', 1, ?, ?, ?, 'public', ?, ?, ?, ?, ?, ?)`
            )
            .run(
              pageId,
              page.slug,
              page.title,
              page.summary,
              page.contentMd,
              page.topic,
              now,
              input.watermarkAfter,
              JSON.stringify(page.citations),
              audit.createdById,
              audit.createdByName,
              audit.createdAt,
              audit.updatedById,
              audit.updatedByName,
              audit.updatedAt
            );
        }

        this.replaceChunksSync(this.db, pageId, 'wiki', page.chunks, input.actor);
        this.createIngestJobSync(
          this.db,
          { targetType: 'wiki_page', targetId: pageId, type: 'embed', nextRunAt: now },
          input.actor
        );
      }

      const clearDirty = this.db.prepare(
        `UPDATE memory_source
         SET wiki_dirty = 0, wiki_compiled_at = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ?
         WHERE id = ? AND updated_at = ? AND wiki_dirty = 1`
      );
      for (const source of input.processedSources) {
        const info = clearDirty.run(
          now,
          input.actor.id,
          input.actor.name,
          now,
          source.id,
          source.updatedAt
        );
        clearedCount += info.changes;
      }

      this.db
        .prepare(
          `UPDATE wiki_compile_run
           SET status = 'succeeded', watermark_after = ?, pages_created = ?, pages_updated = ?,
               finished_at = ?, error_message = NULL, updated_by_id = ?, updated_by_name = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          input.watermarkAfter,
          pagesCreated,
          pagesUpdated,
          now,
          input.actor.id,
          input.actor.name,
          now,
          input.runId
        );

      return { pagesCreated, pagesUpdated, clearedCount };
    });
    return apply();
  }
}
