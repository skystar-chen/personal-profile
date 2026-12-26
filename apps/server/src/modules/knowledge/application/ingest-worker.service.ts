import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { SYSTEM_ACTOR, nowMs } from '../../../common/audit';
import { resolveContentVisibility } from '../../../common/personal-sensitive';
import { loadAiConfig } from '../../../config/ai-config';
import { AiDbService } from '../../../database/ai/ai-db.service';
import { DeepSeekClient } from '../../chat/infrastructure/deepseek.client';
import {
  KNOWLEDGE_REPOSITORY,
  type IngestJobRecord,
  type KnowledgeChunkRecord,
  type KnowledgeRepository,
  type MemorySourceRecord,
  type NewChunkInput,
} from '../domain/knowledge.models';
import { OllamaEmbeddingClient } from '../infrastructure/ollama-embedding.client';
import { SafeLinkFetcher } from '../infrastructure/safe-link-fetcher';
import { TextExtractor } from '../infrastructure/text-extractor';
import { TextTokenizer } from '../infrastructure/text-tokenizer';

import { chunkText } from './chunker';
import { normalizeEntityName } from './knowledge-text';

const POLL_INTERVAL_MS = 3000;
const MAX_ATTEMPTS = 5;
const CHUNK_SIZE = 500;
const CHUNK_OVERLAP = 80;
const GRAPH_MAX_TOKENS = 4000;
const GRAPH_TIMEOUT_MS = 90000;

interface GraphExtraction {
  entities?: Array<{ name?: unknown; type?: unknown; aliases?: unknown; summary?: unknown }>;
  relations?: Array<{
    from?: unknown;
    to?: unknown;
    type?: unknown;
    description?: unknown;
    confidence?: unknown;
  }>;
}

const GRAPH_SYSTEM_PROMPT = `你是知识图谱抽取器。从给定文本中抽取与陈星星有关的实体与关系。
只输出 JSON：{"entities":[{"name":"实体名","type":"person|company|project|school|skill|place|event|interest|organization|other","aliases":["别名"],"summary":"一句话摘要"}],"relations":[{"from":"起点实体名","to":"终点实体名","type":"关系类型","description":"关系说明","confidence":0.8}]}
要求：实体最多 10 个，关系最多 10 条；每个实体的别名最多 2 个；实体摘要与关系描述各不超过 40 字；实体名必须使用原文中的名称；没有可抽取内容时返回 {"entities":[],"relations":[]}。不要输出其他内容。`;

/** 入库队列工作线程：执行 chunk、embed、graph 任务并按退避策略重试 */
@Injectable()
export class IngestWorkerService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private polling = false;

  constructor(
    @Inject(KNOWLEDGE_REPOSITORY) private readonly repo: KnowledgeRepository,
    private readonly aiDb: AiDbService,
    private readonly embedding: OllamaEmbeddingClient,
    private readonly deepseek: DeepSeekClient,
    private readonly linkFetcher: SafeLinkFetcher,
    private readonly textExtractor: TextExtractor,
    private readonly tokenizer: TextTokenizer
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.runOnce();
    }, POLL_INTERVAL_MS);
    this.timer.unref?.();
    setTimeout(() => {
      void this.runOnce();
    }, 800).unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** 单轮轮询：最多领取 3 个任务顺序执行 */
  async runOnce(): Promise<void> {
    if (this.polling) {
      return;
    }
    this.polling = true;
    try {
      const jobs = this.repo.claimJobs(3, nowMs());
      for (const job of jobs) {
        await this.runJob(job);
      }
    } catch (error) {
      console.error(
        `[ingest-worker] 轮询任务异常：${error instanceof Error ? error.message : 'unknown'}`
      );
    } finally {
      this.polling = false;
    }
  }

  private async runJob(job: IngestJobRecord): Promise<void> {
    try {
      await this.executeJob(job);
      this.repo.completeJob(job.id, SYSTEM_ACTOR);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      const failed = job.attempts >= MAX_ATTEMPTS;
      const delayMs = Math.min(2 ** job.attempts, 60) * 1000;
      this.repo.failJob(job.id, message, failed ? null : nowMs() + delayMs, SYSTEM_ACTOR);
      console.warn(
        `[ingest-worker] 任务 ${job.type} 第 ${job.attempts} 次执行失败${failed ? '（已达上限）' : ''}：${message}`
      );
    }
  }

  private async executeJob(job: IngestJobRecord): Promise<void> {
    if (job.targetType === 'wiki_page') {
      if (job.type === 'embed') {
        await this.embedWikiPage(job.targetId);
      }
      return;
    }
    const source = this.repo.findMemorySourceById(job.targetId);
    if (!source) {
      throw new Error('来源不存在');
    }
    if (job.type === 'chunk') {
      await this.runChunkJob(source);
    } else if (job.type === 'embed') {
      await this.runEmbedJob(source);
    } else if (job.type === 'graph') {
      await this.runGraphJob(source);
    }
  }

  private buildChunkInputs(
    chunks: string[],
    visibility: MemorySourceRecord['visibility']
  ): NewChunkInput[] {
    return chunks.map((content) => ({
      content,
      searchTokens: this.tokenizer.tokenize(content),
      tokenCount: Math.ceil(content.length / 2),
      contentHash: crypto.createHash('sha256').update(content).digest('hex'),
      visibility,
    }));
  }

  private async runChunkJob(source: MemorySourceRecord): Promise<void> {
    let title = source.title;
    let extractedText = source.extractedText;
    let visibility = source.visibility;

    if (source.sourceType === 'link' && source.url && !extractedText) {
      const fetched = await this.linkFetcher.fetchPublicHtml(source.url);
      extractedText = fetched.text;
      if (!title) {
        title = fetched.title || source.url;
      }
      const contentHash = crypto
        .createHash('sha256')
        .update(`${title}\n${source.rawText}\n${extractedText}`)
        .digest('hex');
      this.repo.updateMemorySource(
        source.id,
        { title, extractedText, contentHash, ingestStatus: 'chunking' },
        SYSTEM_ACTOR
      );
    }

    if (source.sourceType === 'file' && source.sourceRefId && !extractedText) {
      const media = this.aiDb.db
        .prepare('SELECT original_name, storage_key FROM media_asset WHERE id = ?')
        .get(source.sourceRefId) as { original_name: string; storage_key: string } | undefined;
      if (media) {
        const config = loadAiConfig();
        const filePath = path.join(config.mediaRoot, media.storage_key);
        if (fs.existsSync(filePath)) {
          const buffer = fs.readFileSync(filePath);
          const extracted = await this.textExtractor.extractFromBuffer(buffer, media.original_name);
          if (extracted.text) {
            extractedText = extracted.text;
            const contentHash = crypto
              .createHash('sha256')
              .update(`${title}\n${source.rawText}\n${extractedText}`)
              .digest('hex');
            this.repo.updateMemorySource(
              source.id,
              { extractedText, contentHash, ingestStatus: 'chunking' },
              SYSTEM_ACTOR
            );
          }
        }
      }
    }

    if (['image', 'audio', 'video', 'file'].includes(source.sourceType)) {
      const resolved = resolveContentVisibility({
        text: source.rawText,
        fileName: title,
        extractedText,
      });
      if (resolved === 'owner' && visibility !== 'owner') {
        this.repo.restrictMemorySourceToOwner(source.id, SYSTEM_ACTOR);
        visibility = 'owner';
      }
    }

    let mediaMeta = '';
    if (source.sourceRefId && ['image', 'audio', 'video', 'file'].includes(source.sourceType)) {
      const media = this.aiDb.db
        .prepare(
          `SELECT kind, mime_type, size_bytes, width, height, duration_ms
           FROM media_asset WHERE id = ?`
        )
        .get(source.sourceRefId) as
        | {
            kind: string;
            mime_type: string;
            size_bytes: number;
            width: number | null;
            height: number | null;
            duration_ms: number | null;
          }
        | undefined;
      if (media) {
        const kindLabels: Record<string, string> = {
          image: '图片',
          audio: '音频',
          video: '视频',
          file: '附件',
        };
        const metaLines = [
          `类型：${kindLabels[media.kind] ?? '附件'}（${media.mime_type}）`,
          `大小：${media.size_bytes} 字节`,
        ];
        if (media.width && media.height) {
          metaLines.push(`尺寸：${media.width}x${media.height}`);
        }
        if (media.duration_ms) {
          metaLines.push(`时长：${Math.round(media.duration_ms / 1000)} 秒`);
        }
        mediaMeta = `[媒体元数据] ${metaLines.join('；')}`;
      }
    }

    const parts = [title, mediaMeta, source.rawText, extractedText]
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    const combined = [...new Set(parts)].join('\n');
    const chunks = chunkText(combined, {
      minLength: 400,
      maxLength: CHUNK_SIZE + 200,
      overlap: CHUNK_OVERLAP,
    });
    const inputs = this.buildChunkInputs(chunks, visibility);
    this.repo.replaceChunks(source.id, 'memory', inputs, SYSTEM_ACTOR);
    this.repo.updateMemorySource(source.id, { ingestStatus: 'chunked' }, SYSTEM_ACTOR);

    if (inputs.length > 0) {
      const now = nowMs();
      this.repo.createIngestJob(
        { targetType: 'memory', targetId: source.id, type: 'embed', nextRunAt: now },
        SYSTEM_ACTOR
      );
      this.repo.createIngestJob(
        { targetType: 'memory', targetId: source.id, type: 'graph', nextRunAt: now },
        SYSTEM_ACTOR
      );
    }
  }

  private async runEmbedJob(source: MemorySourceRecord): Promise<void> {
    const chunks = this.repo.getUnembeddedChunks(source.id, 'memory');
    if (chunks.length === 0) {
      return;
    }
    const vectors = await this.embedding.embedTexts(chunks.map((chunk) => chunk.content));
    chunks.forEach((chunk, index) => {
      const vector = vectors[index];
      if (!vector) {
        throw new Error('Embedding 返回数量不足');
      }
      this.repo.upsertVecChunk(chunk.id, vector, chunk.visibility);
    });
    this.repo.updateMemorySource(source.id, { ingestStatus: 'embedded' }, SYSTEM_ACTOR);
  }

  private async embedWikiPage(pageId: string): Promise<void> {
    const chunks = this.repo.getUnembeddedChunks(pageId, 'wiki');
    if (chunks.length === 0) {
      return;
    }
    const vectors = await this.embedding.embedTexts(chunks.map((chunk) => chunk.content));
    chunks.forEach((chunk, index) => {
      const vector = vectors[index];
      if (!vector) {
        throw new Error('Embedding 返回数量不足');
      }
      this.repo.upsertVecChunk(chunk.id, vector, chunk.visibility);
    });
  }

  private async runGraphJob(source: MemorySourceRecord): Promise<void> {
    if (!this.deepseek.isConfigured()) {
      throw new Error('AI 服务未配置');
    }
    const chunks = this.repo
      .getChunksForSource(source.id, 'memory')
      .filter((chunk) => chunk.visibility === 'public')
      .slice(0, 6);
    if (chunks.length === 0) {
      return;
    }
    const failedChunks: Array<{ id: string; message: string }> = [];
    let successCount = 0;
    for (const chunk of chunks) {
      try {
        await this.extractGraphForChunk(chunk);
        successCount += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'unknown';
        failedChunks.push({ id: chunk.id, message });
        console.warn(`[ingest-worker] 切片 ${chunk.id} 图谱抽取失败，继续处理其余切片：${message}`);
      }
    }
    if (successCount === 0) {
      throw new Error(
        `全部切片图谱抽取失败（共 ${chunks.length} 个，首个错误：${failedChunks[0]?.message ?? 'unknown'}）`
      );
    }
    if (failedChunks.length > 0) {
      console.warn(
        `[ingest-worker] 图谱抽取部分完成：成功 ${successCount}/${chunks.length}，失败切片：${failedChunks
          .map((item) => item.id)
          .join('、')}`
      );
    }
    this.repo.updateMemorySource(source.id, { ingestStatus: 'ready' }, SYSTEM_ACTOR);
  }

  private async extractGraphForChunk(chunk: KnowledgeChunkRecord): Promise<void> {
    let raw: unknown;
    try {
      raw = await this.deepseek.completeJson<unknown>(
        GRAPH_SYSTEM_PROMPT,
        chunk.content.slice(0, 2500),
        { maxTokens: GRAPH_MAX_TOKENS, timeoutMs: GRAPH_TIMEOUT_MS }
      );
    } catch (error) {
      throw new Error(`图谱抽取失败：${error instanceof Error ? error.message : 'unknown'}`);
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('图谱抽取失败：返回结果不是 JSON 对象');
    }
    const extraction = raw as GraphExtraction;
    const entities = Array.isArray(extraction.entities) ? extraction.entities : [];
    const relations = Array.isArray(extraction.relations) ? extraction.relations : [];

    const nodeByNormalized = new Map<string, { id: string; name: string }>();
    const ensureNode = (
      name: string,
      nodeType: string,
      aliases: string[],
      summary: string
    ): void => {
      const trimmed = name.trim();
      if (!trimmed) {
        return;
      }
      const normalized = normalizeEntityName(trimmed);
      const existing = nodeByNormalized.get(normalized);
      if (existing) {
        return;
      }
      const node = this.repo.upsertGraphNode(
        {
          name: trimmed,
          normalizedName: normalized,
          nodeType: nodeType || 'other',
          aliases: aliases.map((alias) => alias.trim()).filter(Boolean),
          summary,
          visibility: chunk.visibility,
        },
        SYSTEM_ACTOR
      );
      nodeByNormalized.set(normalized, { id: node.id, name: node.name });
    };

    for (const entity of entities) {
      if (typeof entity.name !== 'string') {
        continue;
      }
      const aliases = Array.isArray(entity.aliases)
        ? entity.aliases.filter((alias): alias is string => typeof alias === 'string')
        : [];
      ensureNode(
        entity.name,
        typeof entity.type === 'string' ? entity.type.slice(0, 40) : 'other',
        aliases,
        typeof entity.summary === 'string' ? entity.summary.slice(0, 500) : ''
      );
    }

    const validRelations: Array<{
      from: string;
      to: string;
      type: string;
      description: string;
      confidence: number;
    }> = [];
    for (const relation of relations) {
      if (typeof relation.from !== 'string' || typeof relation.to !== 'string') {
        continue;
      }
      const from = relation.from.trim();
      const to = relation.to.trim();
      if (!from || !to || normalizeEntityName(from) === normalizeEntityName(to)) {
        continue;
      }
      ensureNode(from, 'other', [], '');
      ensureNode(to, 'other', [], '');
      const confidenceRaw = typeof relation.confidence === 'number' ? relation.confidence : 0.8;
      validRelations.push({
        from,
        to,
        type:
          typeof relation.type === 'string' && relation.type.trim()
            ? relation.type.trim().slice(0, 60)
            : '关联',
        description:
          typeof relation.description === 'string' ? relation.description.slice(0, 500) : '',
        confidence: Math.min(1, Math.max(0, confidenceRaw)),
      });
    }

    this.aiDb.db.prepare('DELETE FROM graph_edge WHERE source_chunk_id = ?').run(chunk.id);
    for (const relation of validRelations) {
      const fromNode = nodeByNormalized.get(normalizeEntityName(relation.from));
      const toNode = nodeByNormalized.get(normalizeEntityName(relation.to));
      if (!fromNode || !toNode) {
        continue;
      }
      this.repo.insertGraphEdge(
        {
          fromNodeId: fromNode.id,
          toNodeId: toNode.id,
          relationType: relation.type,
          description: relation.description,
          confidence: relation.confidence,
          sourceChunkId: chunk.id,
          visibility: chunk.visibility,
        },
        SYSTEM_ACTOR
      );
    }
  }
}
