import { SYSTEM_ACTOR } from '../../common/audit';
import { resolveContentVisibility } from '../../common/personal-sensitive';

import type Database from 'better-sqlite3';

const CURRENT_DATA_VERSION = 1;

interface MediaRow {
  id: string;
  original_name: string;
}

interface LinkedSourceRow {
  id: string;
  title: string;
  raw_text: string;
  extracted_text: string;
  visibility: string;
}

/** AI 数据库一次性数据迁移（通过 PRAGMA user_version 记录进度） */
export function runAiDataMigrations(db: Database.Database): void {
  const version = db.pragma('user_version', { simple: true }) as number;
  if (version >= CURRENT_DATA_VERSION) {
    return;
  }
  db.transaction(() => {
    migrateLinkedMediaVisibility(db, Date.now());
  })();
  db.pragma(`user_version = ${CURRENT_DATA_VERSION}`);
}

/**
 * 历史媒体原文件默认为 owner，而对应公开记忆来源默认 public，导致游客能看到说明却打不开文件。
 * 按新规则对齐：已关联消息的媒体默认 public；来源说明、文件名或抽取正文命中敏感信息或明确不公开时才保持 owner。
 * 未被任何消息引用的孤儿上传保持 owner，避免暴露未发送草稿。
 */
function migrateLinkedMediaVisibility(db: Database.Database, now: number): void {
  const mediaRows = db.prepare('SELECT id, original_name FROM media_asset').all() as MediaRow[];
  const selectSources = db.prepare(
    `SELECT id, title, raw_text, extracted_text, visibility
     FROM memory_source
     WHERE source_ref_id = ? AND source_type IN ('image', 'audio', 'video', 'file')
     ORDER BY created_at ASC, id ASC`
  );
  const updateMedia = db.prepare(
    `UPDATE media_asset
     SET visibility = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ?
     WHERE id = ? AND visibility <> ?`
  );

  for (const media of mediaRows) {
    const sources = selectSources.all(media.id) as LinkedSourceRow[];
    if (sources.length === 0) {
      continue;
    }
    const ownerRequired =
      sources.some((source) => source.visibility === 'owner') ||
      sources.some(
        (source) =>
          resolveContentVisibility({
            text: source.raw_text,
            fileName: source.title || media.original_name,
            extractedText: source.extracted_text,
          }) === 'owner'
      );
    if (!ownerRequired) {
      updateMedia.run('public', SYSTEM_ACTOR.id, SYSTEM_ACTOR.name, now, media.id, 'public');
      continue;
    }
    updateMedia.run('owner', SYSTEM_ACTOR.id, SYSTEM_ACTOR.name, now, media.id, 'owner');
    for (const source of sources) {
      downgradeSourceToOwner(db, source.id, now);
    }
  }
}

function downgradeSourceToOwner(db: Database.Database, sourceId: string, now: number): void {
  db.prepare(
    `UPDATE memory_source
     SET visibility = 'owner', wiki_dirty = 1,
         updated_by_id = ?, updated_by_name = ?, updated_at = ?
     WHERE id = ?`
  ).run(SYSTEM_ACTOR.id, SYSTEM_ACTOR.name, now, sourceId);

  const chunkIds = (
    db
      .prepare("SELECT id FROM knowledge_chunk WHERE source_id = ? AND source_kind = 'memory'")
      .all(sourceId) as Array<{ id: string }>
  ).map((item) => item.id);
  if (chunkIds.length === 0) {
    return;
  }
  const placeholders = chunkIds.map(() => '?').join(', ');
  db.prepare(
    `UPDATE knowledge_chunk
     SET visibility = 'owner', updated_by_id = ?, updated_by_name = ?, updated_at = ?
     WHERE id IN (${placeholders})`
  ).run(SYSTEM_ACTOR.id, SYSTEM_ACTOR.name, now, ...chunkIds);
  const deleteVec = db.prepare('DELETE FROM vec_chunks WHERE chunk_id = ?');
  for (const chunkId of chunkIds) {
    deleteVec.run(chunkId);
  }
  const edgeRows = db
    .prepare(
      `SELECT from_node_id, to_node_id FROM graph_edge WHERE source_chunk_id IN (${placeholders})`
    )
    .all(...chunkIds) as Array<{ from_node_id: string; to_node_id: string }>;
  if (edgeRows.length === 0) {
    return;
  }
  db.prepare(
    `UPDATE graph_edge
     SET visibility = 'owner', updated_by_id = ?, updated_by_name = ?, updated_at = ?
     WHERE source_chunk_id IN (${placeholders})`
  ).run(SYSTEM_ACTOR.id, SYSTEM_ACTOR.name, now, ...chunkIds);
  const nodeIds = [...new Set(edgeRows.flatMap((edge) => [edge.from_node_id, edge.to_node_id]))];
  if (nodeIds.length === 0) {
    return;
  }
  const nodePlaceholders = nodeIds.map(() => '?').join(', ');
  db.prepare(
    `UPDATE graph_node
     SET visibility = CASE WHEN EXISTS (
           SELECT 1 FROM graph_edge e
           WHERE e.visibility = 'public'
             AND (e.from_node_id = graph_node.id OR e.to_node_id = graph_node.id)
         ) THEN 'public' ELSE 'owner' END,
         updated_by_id = ?, updated_by_name = ?, updated_at = ?
     WHERE id IN (${nodePlaceholders})`
  ).run(SYSTEM_ACTOR.id, SYSTEM_ACTOR.name, now, ...nodeIds);
}
