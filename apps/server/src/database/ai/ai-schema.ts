import type Database from 'better-sqlite3';

const AUDIT_COLUMNS = `
  created_by_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_by_id TEXT NOT NULL,
  updated_by_name TEXT NOT NULL,
  updated_at INTEGER NOT NULL
`;

/** 创建全部业务表与派生索引表（幂等） */
export function applyAiSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS owner_account (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      last_login_at INTEGER,
      ${AUDIT_COLUMNS}
    );

    CREATE TABLE IF NOT EXISTS auth_session (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      revoked_at INTEGER,
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      ${AUDIT_COLUMNS}
    );
    CREATE INDEX IF NOT EXISTS ix_auth_session_account ON auth_session(account_id);

    CREATE TABLE IF NOT EXISTS chat_conversation (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      title TEXT NOT NULL,
      last_message_at INTEGER NOT NULL,
      message_count INTEGER NOT NULL DEFAULT 0,
      ${AUDIT_COLUMNS}
    );
    CREATE INDEX IF NOT EXISTS ix_chat_conversation_owner ON chat_conversation(owner_id, last_message_at DESC);

    CREATE TABLE IF NOT EXISTS chat_message (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      content_text TEXT NOT NULL DEFAULT '',
      content_parts TEXT NOT NULL DEFAULT '[]',
      client_message_id TEXT UNIQUE,
      model TEXT,
      token_count INTEGER,
      latency_ms INTEGER,
      error_code TEXT,
      ${AUDIT_COLUMNS}
    );
    CREATE INDEX IF NOT EXISTS ix_chat_message_conversation ON chat_message(conversation_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS media_asset (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      message_id TEXT,
      kind TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      storage_key TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      width INTEGER,
      height INTEGER,
      duration_ms INTEGER,
      visibility TEXT NOT NULL DEFAULT 'public',
      ${AUDIT_COLUMNS}
    );
    CREATE INDEX IF NOT EXISTS ix_media_asset_owner ON media_asset(owner_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS ix_media_asset_message ON media_asset(message_id);

    CREATE TABLE IF NOT EXISTS memory_source (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL,
      source_ref_id TEXT,
      message_id TEXT,
      title TEXT NOT NULL DEFAULT '',
      raw_text TEXT NOT NULL DEFAULT '',
      extracted_text TEXT NOT NULL DEFAULT '',
      url TEXT,
      mime_type TEXT,
      visibility TEXT NOT NULL DEFAULT 'public',
      content_hash TEXT NOT NULL,
      wiki_dirty INTEGER NOT NULL DEFAULT 1,
      wiki_compiled_at INTEGER,
      ingest_status TEXT NOT NULL DEFAULT 'pending',
      ${AUDIT_COLUMNS}
    );
    CREATE INDEX IF NOT EXISTS ix_memory_source_message ON memory_source(message_id);
    CREATE INDEX IF NOT EXISTS ix_memory_source_ref ON memory_source(source_type, source_ref_id);
    CREATE INDEX IF NOT EXISTS ix_memory_source_dirty ON memory_source(wiki_dirty, visibility);

    CREATE TABLE IF NOT EXISTS knowledge_chunk (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      source_kind TEXT NOT NULL DEFAULT 'memory',
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      search_tokens TEXT NOT NULL,
      token_count INTEGER NOT NULL DEFAULT 0,
      content_hash TEXT NOT NULL,
      visibility TEXT NOT NULL DEFAULT 'public',
      ${AUDIT_COLUMNS}
    );
    CREATE INDEX IF NOT EXISTS ix_knowledge_chunk_source ON knowledge_chunk(source_id, source_kind, chunk_index);

    CREATE TABLE IF NOT EXISTS ingest_job (
      id TEXT PRIMARY KEY,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      next_run_at INTEGER,
      error_message TEXT,
      ${AUDIT_COLUMNS}
    );
    CREATE INDEX IF NOT EXISTS ix_ingest_job_pending ON ingest_job(status, next_run_at);

    CREATE TABLE IF NOT EXISTS graph_node (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      node_type TEXT NOT NULL,
      aliases TEXT NOT NULL DEFAULT '[]',
      summary TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public',
      ${AUDIT_COLUMNS},
      UNIQUE(normalized_name, node_type)
    );

    CREATE TABLE IF NOT EXISTS graph_edge (
      id TEXT PRIMARY KEY,
      from_node_id TEXT NOT NULL,
      to_node_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      confidence REAL NOT NULL DEFAULT 0.8,
      source_chunk_id TEXT NOT NULL,
      visibility TEXT NOT NULL DEFAULT 'public',
      ${AUDIT_COLUMNS}
    );
    CREATE INDEX IF NOT EXISTS ix_graph_edge_from ON graph_edge(from_node_id);
    CREATE INDEX IF NOT EXISTS ix_graph_edge_to ON graph_edge(to_node_id);
    CREATE INDEX IF NOT EXISTS ix_graph_edge_chunk ON graph_edge(source_chunk_id);

    CREATE TABLE IF NOT EXISTS wiki_page (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      content_md TEXT NOT NULL,
      topic TEXT NOT NULL DEFAULT 'general',
      status TEXT NOT NULL DEFAULT 'published',
      version INTEGER NOT NULL DEFAULT 1,
      compiled_at INTEGER NOT NULL,
      source_watermark INTEGER NOT NULL DEFAULT 0,
      citations TEXT NOT NULL DEFAULT '[]',
      visibility TEXT NOT NULL DEFAULT 'public',
      ${AUDIT_COLUMNS}
    );

    CREATE TABLE IF NOT EXISTS wiki_page_version (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      content_md TEXT NOT NULL,
      citations TEXT NOT NULL DEFAULT '[]',
      change_summary TEXT NOT NULL DEFAULT '',
      ${AUDIT_COLUMNS}
    );
    CREATE INDEX IF NOT EXISTS ix_wiki_page_version_page ON wiki_page_version(page_id, version DESC);

    CREATE TABLE IF NOT EXISTS wiki_compile_run (
      id TEXT PRIMARY KEY,
      trigger TEXT NOT NULL,
      status TEXT NOT NULL,
      watermark_before INTEGER NOT NULL DEFAULT 0,
      watermark_after INTEGER NOT NULL DEFAULT 0,
      range_start_at INTEGER NOT NULL DEFAULT 0,
      range_end_at INTEGER NOT NULL DEFAULT 0,
      changed_source_count INTEGER NOT NULL DEFAULT 0,
      pages_created INTEGER NOT NULL DEFAULT 0,
      pages_updated INTEGER NOT NULL DEFAULT 0,
      llm_tokens INTEGER NOT NULL DEFAULT 0,
      started_at INTEGER NOT NULL,
      finished_at INTEGER,
      error_message TEXT,
      lock_key TEXT NOT NULL DEFAULT 'wiki_compile',
      ${AUDIT_COLUMNS}
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_wiki_compile_running
      ON wiki_compile_run(lock_key) WHERE status = 'running';

    CREATE VIRTUAL TABLE IF NOT EXISTS vec_chunks USING vec0(
      chunk_id TEXT PRIMARY KEY,
      embedding FLOAT[1024] distance_metric=cosine,
      visibility TEXT partition key
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS chunk_fts USING fts5(
      search_tokens,
      content='knowledge_chunk',
      content_rowid='rowid',
      tokenize='unicode61'
    );
  `);
  ensureWikiCompileRangeColumns(db);
}

/** 旧库幂等补齐 Wiki 编译范围列：缺列时新增，默认值为 0 以兼容历史运行记录 */
function ensureWikiCompileRangeColumns(db: Database.Database): void {
  const columns = db.prepare('PRAGMA table_info(wiki_compile_run)').all() as Array<{
    name: string;
  }>;
  const names = new Set(columns.map((column) => column.name));
  if (!names.has('range_start_at')) {
    db.exec('ALTER TABLE wiki_compile_run ADD COLUMN range_start_at INTEGER NOT NULL DEFAULT 0');
  }
  if (!names.has('range_end_at')) {
    db.exec('ALTER TABLE wiki_compile_run ADD COLUMN range_end_at INTEGER NOT NULL DEFAULT 0');
  }
}

/** 业务表清单（供自检脚本与测试使用） */
export const BUSINESS_TABLES = [
  'owner_account',
  'auth_session',
  'chat_conversation',
  'chat_message',
  'media_asset',
  'memory_source',
  'knowledge_chunk',
  'ingest_job',
  'graph_node',
  'graph_edge',
  'wiki_page',
  'wiki_page_version',
  'wiki_compile_run',
] as const;
