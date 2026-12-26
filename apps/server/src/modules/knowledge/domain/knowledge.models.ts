import type {
  AuditActor,
  ChatMessageView,
  Visibility,
  WikiCompileRunView,
} from '@personal-profile/shared';

export interface MemorySourceRecord {
  id: string;
  sourceType: string;
  sourceRefId: string | null;
  messageId: string | null;
  title: string;
  rawText: string;
  extractedText: string;
  url: string | null;
  mimeType: string | null;
  visibility: Visibility;
  contentHash: string;
  wikiDirty: number;
  wikiCompiledAt: number | null;
  ingestStatus: string;
  createdAt: number;
  updatedAt: number;
}

export interface KnowledgeChunkRecord {
  id: string;
  sourceId: string;
  sourceKind: 'memory' | 'wiki';
  chunkIndex: number;
  content: string;
  searchTokens: string;
  tokenCount: number;
  contentHash: string;
  visibility: Visibility;
  createdAt: number;
  updatedAt: number;
  sourceTitle?: string;
  /** 来源资料的创建时间（memory_source.created_at 或 wiki_page.created_at），来源缺失时 undefined */
  sourceCreatedAt?: number;
  /** 来源资料的更新时间（memory_source.updated_at 或 wiki_page.updated_at），来源缺失时 undefined */
  sourceUpdatedAt?: number;
  /** 来源类型（仅 memory 切片有值，wiki 切片为 undefined） */
  sourceType?: string;
  /** 来源引用的媒体或外部标识（仅 memory 切片有值，wiki 切片为 undefined） */
  sourceRefId?: string | null;
  /** 关联媒体的当前可见性；非媒体来源或关联媒体缺失时为 null */
  mediaVisibility?: Visibility | null;
}

export interface IngestJobRecord {
  id: string;
  targetType: 'memory' | 'wiki_page';
  targetId: string;
  type: 'chunk' | 'embed' | 'graph';
  status: 'pending' | 'running' | 'succeeded' | 'failed';
  attempts: number;
  nextRunAt: number | null;
  errorMessage: string | null;
  createdAt: number;
}

export interface GraphNodeRecord {
  id: string;
  name: string;
  normalizedName: string;
  nodeType: string;
  aliases: string[];
  summary: string;
  visibility: Visibility;
}

export interface GraphRelationResult {
  fromName: string;
  toName: string;
  relationType: string;
  description: string;
  confidence: number;
  sourceChunkId: string;
  visibility: Visibility;
}

export interface PublishedMemorySourcesResult {
  sourceIds: string[];
  chunkCount: number;
  mediaIds: string[];
  graphEdgeCount: number;
  graphNodeCount: number;
}

export interface RestrictedMemorySourceResult {
  sourceId: string | null;
  mediaId: string | null;
  chunkCount: number;
  graphEdgeCount: number;
  graphNodeCount: number;
}

export interface WikiPageRecord {
  id: string;
  slug: string;
  title: string;
  summary: string;
  contentMd: string;
  topic: string;
  status: string;
  version: number;
  compiledAt: number;
  sourceWatermark: number;
  citations: string[];
  visibility: Visibility;
}

export interface WikiCompileRunRecord extends WikiCompileRunView {
  watermarkBefore: number;
  watermarkAfter: number;
  llmTokens: number;
}

export interface NewChunkInput {
  content: string;
  searchTokens: string;
  tokenCount: number;
  contentHash: string;
  visibility: Visibility;
}

export interface CompiledWikiPageInput {
  id: string;
  slug: string;
  title: string;
  summary: string;
  contentMd: string;
  topic: string;
  citations: string[];
  chunks: NewChunkInput[];
}

export interface NewMemorySourceInput {
  sourceType: string;
  sourceRefId: string | null;
  messageId: string | null;
  title: string;
  rawText: string;
  extractedText: string;
  url: string | null;
  mimeType: string | null;
  visibility: Visibility;
  contentHash: string;
  actor: AuditActor;
}

export interface KnowledgeRepository {
  // memory_source
  createMemorySource(input: NewMemorySourceInput): MemorySourceRecord;
  findMemorySourceByRef(sourceType: string, sourceRefId: string): MemorySourceRecord | null;
  findMemorySourceById(id: string): MemorySourceRecord | null;
  updateMemorySource(
    id: string,
    patch: Partial<
      Pick<
        MemorySourceRecord,
        'title' | 'rawText' | 'extractedText' | 'ingestStatus' | 'contentHash' | 'url' | 'wikiDirty'
      >
    >,
    actor: AuditActor
  ): void;
  listPublicSourcesForWikiCompile(rangeStartAt: number, rangeEndAt: number): MemorySourceRecord[];
  listPublicMemorySources(): MemorySourceRecord[];
  listSourcesByMessageId(messageId: string): MemorySourceRecord[];
  /** 按关键词匹配长期记忆来源（全部关键词均需命中，排除简历来源），按更新时间倒序取前 limit 条 */
  searchMemorySourcesByKeywords(keywords: string[], limit: number): MemorySourceRecord[];
  /** 在单个事务内把指定来源及其切片、向量、图谱与关联媒体级联标记为公开 */
  publishMemorySources(sourceIds: string[], actor: AuditActor): PublishedMemorySourcesResult;
  /** 在单个事务内把来源、关联媒体与已生成切片/图谱级联降级为仅本人可见 */
  restrictMemorySourceToOwner(sourceId: string, actor: AuditActor): RestrictedMemorySourceResult;
  // ingest_job
  createIngestJob(
    input: {
      targetType: 'memory' | 'wiki_page';
      targetId: string;
      type: 'chunk' | 'embed' | 'graph';
      nextRunAt: number | null;
    },
    actor: AuditActor
  ): IngestJobRecord;
  activateJobsForMessage(messageId: string, now: number): void;
  claimJobs(limit: number, now: number): IngestJobRecord[];
  completeJob(id: string, actor: AuditActor): void;
  failJob(id: string, errorMessage: string, nextRunAt: number | null, actor: AuditActor): void;
  // chunks & indexes
  replaceChunks(
    sourceId: string,
    sourceKind: 'memory' | 'wiki',
    chunks: NewChunkInput[],
    actor: AuditActor
  ): KnowledgeChunkRecord[];
  getChunksForSource(sourceId: string, sourceKind?: 'memory' | 'wiki'): KnowledgeChunkRecord[];
  getUnembeddedChunks(sourceId: string, sourceKind: 'memory' | 'wiki'): KnowledgeChunkRecord[];
  upsertVecChunk(chunkId: string, vector: number[], visibility: Visibility): void;
  ftsSearch(matchQuery: string, visibilities: Visibility[], limit: number): KnowledgeChunkRecord[];
  vectorSearch(
    queryVector: number[],
    visibilities: Visibility[],
    limit: number
  ): Array<{ chunk: KnowledgeChunkRecord; distance: number }>;
  getChunksByIds(ids: string[]): KnowledgeChunkRecord[];
  // graph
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
  ): GraphNodeRecord;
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
  ): void;
  listGraphNodes(visibilities: Visibility[]): GraphNodeRecord[];
  expandGraph(
    seedNodeIds: string[],
    visibilities: Visibility[],
    maxDepth: number
  ): GraphRelationResult[];
  // wiki
  listPublishedWikiPages(): WikiPageRecord[];
  findWikiPageBySlug(slug: string): WikiPageRecord | null;
  getRunningWikiCompileRun(): WikiCompileRunRecord | null;
  /** 取最近一条成功或跳过的运行记录作为下一次编译的起点基准 */
  findLatestWikiCompileBaseline(): WikiCompileRunRecord | null;
  createWikiCompileRun(input: {
    trigger: 'scheduled' | 'manual';
    status: 'running';
    changedSourceCount: number;
    startedAt: number;
    watermarkBefore: number;
    rangeStartAt: number;
    rangeEndAt: number;
    actor: AuditActor;
  }): WikiCompileRunRecord;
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
  ): WikiCompileRunRecord;
  applyWikiCompile(input: {
    runId: string;
    pages: CompiledWikiPageInput[];
    processedSources: Array<{ id: string; updatedAt: number }>;
    watermarkAfter: number;
    finishedAt: number;
    actor: AuditActor;
  }): { pagesCreated: number; pagesUpdated: number; clearedCount: number };
  getWikiCompileRun(id: string): WikiCompileRunRecord | null;
}

export const KNOWLEDGE_REPOSITORY = Symbol('KNOWLEDGE_REPOSITORY');

export type KnowledgeMessageView = ChatMessageView;
