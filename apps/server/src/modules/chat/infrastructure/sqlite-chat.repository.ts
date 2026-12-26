import { Injectable } from '@nestjs/common';

import { createAuditFields, nowMs } from '../../../common/audit';
import { AiDbService } from '../../../database/ai/ai-db.service';

import type {
  ChatMessageRecord,
  ChatRepository,
  ConversationRecord,
  MediaAssetRecord,
} from '../domain/chat.models';
import type {
  AuditActor,
  ChatMessageStatus,
  ChatRole,
  MediaKind,
  MessageContentPart,
  Visibility,
} from '@personal-profile/shared';
import type Database from 'better-sqlite3';

type Db = Database.Database;

interface ConversationRow {
  id: string;
  owner_id: string;
  title: string;
  last_message_at: number;
  message_count: number;
  created_at: number;
  updated_at: number;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  role: ChatRole;
  status: ChatMessageStatus;
  content_text: string;
  content_parts: string;
  client_message_id: string | null;
  model: string | null;
  token_count: number | null;
  latency_ms: number | null;
  error_code: string | null;
  created_at: number;
  updated_at: number;
}

interface MediaRow {
  id: string;
  owner_id: string;
  message_id: string | null;
  kind: MediaKind;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  storage_key: string;
  sha256: string;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  visibility: Visibility;
  created_at: number;
}

function mapConversation(row: ConversationRow): ConversationRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    lastMessageAt: row.last_message_at,
    messageCount: row.message_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseParts(raw: string): MessageContentPart[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as MessageContentPart[]) : [];
  } catch {
    return [];
  }
}

function mapMessage(row: MessageRow): ChatMessageRecord {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    status: row.status,
    contentText: row.content_text,
    contentParts: parseParts(row.content_parts),
    clientMessageId: row.client_message_id,
    model: row.model,
    tokenCount: row.token_count,
    latencyMs: row.latency_ms,
    errorCode: row.error_code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMedia(row: MediaRow): MediaAssetRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    messageId: row.message_id,
    kind: row.kind,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    storageKey: row.storage_key,
    sha256: row.sha256,
    width: row.width,
    height: row.height,
    durationMs: row.duration_ms,
    visibility: row.visibility,
    createdAt: row.created_at,
  };
}

/** 对话与媒体 SQLite 仓储（同步方法，便于在事务内完成消息先落库） */
@Injectable()
export class SqliteChatRepository implements ChatRepository {
  constructor(private readonly aiDb: AiDbService) {}

  private get db(): Db {
    return this.aiDb.db;
  }

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  createConversation(input: {
    ownerId: string;
    title: string;
    actor: AuditActor;
  }): ConversationRecord {
    const audit = createAuditFields(input.actor);
    this.db
      .prepare(
        `INSERT INTO chat_conversation (
          id, owner_id, title, last_message_at, message_count,
          created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
        ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        audit.id,
        input.ownerId,
        input.title,
        audit.createdAt,
        audit.createdById,
        audit.createdByName,
        audit.createdAt,
        audit.updatedById,
        audit.updatedByName,
        audit.updatedAt
      );
    return this.findConversationById(audit.id)!;
  }

  findConversationById(id: string): ConversationRecord | null {
    const row = this.db.prepare('SELECT * FROM chat_conversation WHERE id = ?').get(id) as
      ConversationRow | undefined;
    return row ? mapConversation(row) : null;
  }

  listConversations(
    ownerId: string,
    limit: number,
    cursor: { lastMessageAt: number; id: string } | null
  ): { items: ConversationRecord[]; hasMore: boolean } {
    const rows = cursor
      ? (this.db
          .prepare(
            `SELECT * FROM chat_conversation
             WHERE owner_id = ?
               AND (last_message_at < ? OR (last_message_at = ? AND id < ?))
             ORDER BY last_message_at DESC, id DESC
             LIMIT ?`
          )
          .all(
            ownerId,
            cursor.lastMessageAt,
            cursor.lastMessageAt,
            cursor.id,
            limit + 1
          ) as ConversationRow[])
      : (this.db
          .prepare(
            `SELECT * FROM chat_conversation WHERE owner_id = ? ORDER BY last_message_at DESC, id DESC LIMIT ?`
          )
          .all(ownerId, limit + 1) as ConversationRow[]);
    const hasMore = rows.length > limit;
    return { items: rows.slice(0, limit).map(mapConversation), hasMore };
  }

  updateConversationAfterMessage(
    id: string,
    input: { lastMessageAt: number; messageCountDelta: number },
    actor: AuditActor
  ): void {
    const now = nowMs();
    this.db
      .prepare(
        `UPDATE chat_conversation
         SET last_message_at = ?, message_count = message_count + ?,
             updated_by_id = ?, updated_by_name = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(input.lastMessageAt, input.messageCountDelta, actor.id, actor.name, now, id);
  }

  createMessage(input: {
    conversationId: string;
    role: ChatRole;
    status: ChatMessageStatus;
    contentText: string;
    contentParts: MessageContentPart[];
    clientMessageId: string | null;
    model: string | null;
    actor: AuditActor;
  }): ChatMessageRecord {
    const audit = createAuditFields(input.actor);
    this.db
      .prepare(
        `INSERT INTO chat_message (
          id, conversation_id, role, status, content_text, content_parts, client_message_id, model,
          token_count, latency_ms, error_code,
          created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        audit.id,
        input.conversationId,
        input.role,
        input.status,
        input.contentText,
        JSON.stringify(input.contentParts),
        input.clientMessageId,
        input.model,
        audit.createdById,
        audit.createdByName,
        audit.createdAt,
        audit.updatedById,
        audit.updatedByName,
        audit.updatedAt
      );
    return this.findMessageById(audit.id)!;
  }

  updateMessage(
    id: string,
    patch: {
      contentText?: string;
      contentParts?: MessageContentPart[];
      status?: ChatMessageStatus;
      errorCode?: string | null;
      tokenCount?: number | null;
      latencyMs?: number | null;
    },
    actor: AuditActor
  ): void {
    const current = this.findMessageById(id);
    if (!current) {
      return;
    }
    const now = nowMs();
    this.db
      .prepare(
        `UPDATE chat_message
         SET content_text = ?, content_parts = ?, status = ?, error_code = ?, token_count = ?, latency_ms = ?,
             updated_by_id = ?, updated_by_name = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.contentText ?? current.contentText,
        JSON.stringify(patch.contentParts ?? current.contentParts),
        patch.status ?? current.status,
        patch.errorCode === undefined ? current.errorCode : patch.errorCode,
        patch.tokenCount === undefined ? current.tokenCount : patch.tokenCount,
        patch.latencyMs === undefined ? current.latencyMs : patch.latencyMs,
        actor.id,
        actor.name,
        now,
        id
      );
  }

  findMessageById(id: string): ChatMessageRecord | null {
    const row = this.db.prepare('SELECT * FROM chat_message WHERE id = ?').get(id) as
      MessageRow | undefined;
    return row ? mapMessage(row) : null;
  }

  findMessageByClientMessageId(clientMessageId: string): ChatMessageRecord | null {
    const row = this.db
      .prepare('SELECT * FROM chat_message WHERE client_message_id = ? LIMIT 1')
      .get(clientMessageId) as MessageRow | undefined;
    return row ? mapMessage(row) : null;
  }

  listMessages(conversationId: string): ChatMessageRecord[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM chat_message WHERE conversation_id = ? ORDER BY created_at ASC, id ASC'
      )
      .all(conversationId) as MessageRow[];
    return rows.map(mapMessage);
  }

  createMediaAsset(
    input: {
      ownerId: string;
      kind: MediaKind;
      originalName: string;
      mimeType: string;
      sizeBytes: number;
      storageKey: string;
      sha256: string;
      width: number | null;
      height: number | null;
      durationMs: number | null;
      storageVisibility: Visibility;
    },
    actor: AuditActor
  ): MediaAssetRecord {
    const audit = createAuditFields(actor);
    this.db
      .prepare(
        `INSERT INTO media_asset (
          id, owner_id, message_id, kind, original_name, mime_type, size_bytes, storage_key, sha256,
          width, height, duration_ms, visibility,
          created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
        ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        audit.id,
        input.ownerId,
        input.kind,
        input.originalName,
        input.mimeType,
        input.sizeBytes,
        input.storageKey,
        input.sha256,
        input.width,
        input.height,
        input.durationMs,
        input.storageVisibility,
        audit.createdById,
        audit.createdByName,
        audit.createdAt,
        audit.updatedById,
        audit.updatedByName,
        audit.updatedAt
      );
    return this.findMediaById(audit.id)!;
  }

  findMediaById(id: string): MediaAssetRecord | null {
    const row = this.db.prepare('SELECT * FROM media_asset WHERE id = ?').get(id) as
      MediaRow | undefined;
    return row ? mapMedia(row) : null;
  }

  findMediaByIds(ids: string[]): MediaAssetRecord[] {
    if (ids.length === 0) {
      return [];
    }
    const placeholders = ids.map(() => '?').join(', ');
    const rows = this.db
      .prepare(`SELECT * FROM media_asset WHERE id IN (${placeholders})`)
      .all(...ids) as MediaRow[];
    return rows.map(mapMedia);
  }

  updateMediaVisibility(
    id: string,
    visibility: Visibility,
    actor: AuditActor
  ): MediaAssetRecord | null {
    const current = this.findMediaById(id);
    if (!current) {
      return null;
    }
    if (current.visibility !== visibility) {
      this.db
        .prepare(
          `UPDATE media_asset
           SET visibility = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(visibility, actor.id, actor.name, nowMs(), id);
    }
    return this.findMediaById(id);
  }

  linkMediaToMessage(mediaIds: string[], messageId: string, actor: AuditActor): void {
    if (mediaIds.length === 0) {
      return;
    }
    const now = nowMs();
    const update = this.db.prepare(
      `UPDATE media_asset SET message_id = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ?
       WHERE id = ? AND message_id IS NULL`
    );
    for (const id of mediaIds) {
      update.run(messageId, actor.id, actor.name, now, id);
    }
  }

  listMediaByMessageIds(messageIds: string[]): MediaAssetRecord[] {
    if (messageIds.length === 0) {
      return [];
    }
    const placeholders = messageIds.map(() => '?').join(', ');
    const rows = this.db
      .prepare(
        `SELECT * FROM media_asset WHERE message_id IN (${placeholders}) ORDER BY created_at ASC`
      )
      .all(...messageIds) as MediaRow[];
    return rows.map(mapMedia);
  }
}
