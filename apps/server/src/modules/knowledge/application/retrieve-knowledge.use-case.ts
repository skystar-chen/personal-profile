import { Inject, Injectable } from '@nestjs/common';

import {
  KNOWLEDGE_REPOSITORY,
  type GraphRelationResult,
  type KnowledgeChunkRecord,
  type KnowledgeRepository,
} from '../domain/knowledge.models';
import { OllamaEmbeddingClient } from '../infrastructure/ollama-embedding.client';
import { TextTokenizer } from '../infrastructure/text-tokenizer';

import { rrfFuse } from './rrf';

import type { Visibility } from '@personal-profile/shared';

export interface RetrieveKnowledgeInput {
  query: string;
  visibilities: Visibility[];
}

export interface RetrievedKnowledge {
  chunks: KnowledgeChunkRecord[];
  relations: GraphRelationResult[];
  evidenceChunks: KnowledgeChunkRecord[];
}

const RECALL_LIMIT = 30;
const FINAL_LIMIT = 8;
const MAX_GRAPH_SEEDS = 6;

/**
 * 混合检索：向量 Top30 + FTS5 BM25 Top30 → RRF(k=60) → Top8；
 * 同时做实体链接 + 1 至 2 跳图谱扩展并带回证据切片。
 */
@Injectable()
export class RetrieveKnowledgeUseCase {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY) private readonly repo: KnowledgeRepository,
    private readonly embedding: OllamaEmbeddingClient,
    private readonly tokenizer: TextTokenizer
  ) {}

  async execute(input: RetrieveKnowledgeInput): Promise<RetrievedKnowledge> {
    const query = input.query.trim();
    const visibilities = input.visibilities;
    if (!query || visibilities.length === 0) {
      return { chunks: [], relations: [], evidenceChunks: [] };
    }

    const matchQuery = this.tokenizer.buildMatchQuery(query);
    const ftsChunks = this.repo.ftsSearch(matchQuery, visibilities, RECALL_LIMIT);

    let vectorChunks: KnowledgeChunkRecord[] = [];
    try {
      const vector = await this.embedding.embedQuery(query);
      vectorChunks = this.repo
        .vectorSearch(vector, visibilities, RECALL_LIMIT)
        .map((item) => item.chunk);
    } catch (error) {
      console.warn(
        `[retrieve] Ollama Embedding 不可用，退化为 FTS5 单路检索：${error instanceof Error ? error.message : 'unknown'}`
      );
    }

    const fused = rrfFuse([
      vectorChunks.map((chunk) => chunk.id),
      ftsChunks.map((chunk) => chunk.id),
    ])
      .slice(0, FINAL_LIMIT)
      .map((item) => item.id);
    const chunkMap = new Map(
      this.repo
        .getChunksByIds(fused)
        .filter((chunk) => visibilities.includes(chunk.visibility))
        .map((chunk) => [chunk.id, chunk])
    );
    const chunks = fused
      .map((id) => chunkMap.get(id))
      .filter((chunk): chunk is KnowledgeChunkRecord => Boolean(chunk));

    const relations = this.retrieveRelations(query, chunks, visibilities);
    const evidenceIds = [...new Set(relations.map((relation) => relation.sourceChunkId))];
    const evidenceChunks = this.repo
      .getChunksByIds(evidenceIds)
      .filter((chunk) => visibilities.includes(chunk.visibility));

    return { chunks, relations, evidenceChunks };
  }

  private retrieveRelations(
    query: string,
    topChunks: KnowledgeChunkRecord[],
    visibilities: Visibility[]
  ): GraphRelationResult[] {
    try {
      const nodes = this.repo.listGraphNodes(visibilities);
      if (nodes.length === 0) {
        return [];
      }
      const queryLower = query.toLowerCase();
      const chunkText = topChunks.map((chunk) => chunk.content).join('\n');
      const seedIds: string[] = [];
      for (const node of nodes) {
        const names = [node.name, ...node.aliases].filter((name) => name.length > 0);
        const mentioned = names.some(
          (name) => queryLower.includes(name.toLowerCase()) || chunkText.includes(name)
        );
        if (mentioned && !seedIds.includes(node.id)) {
          seedIds.push(node.id);
        }
        if (seedIds.length >= MAX_GRAPH_SEEDS) {
          break;
        }
      }
      if (seedIds.length === 0) {
        return [];
      }
      return this.repo.expandGraph(seedIds, visibilities, 2);
    } catch (error) {
      console.warn(
        `[retrieve] 图谱检索失败，跳过图谱上下文：${error instanceof Error ? error.message : 'unknown'}`
      );
      return [];
    }
  }
}
