import { Injectable } from '@nestjs/common';

import { loadAiConfig } from '../../../config/ai-config';

export const EMBEDDING_DIMENSION = 1024;
const BATCH_SIZE = 16;
const TIMEOUT_MS = 60000;
const MAX_RETRIES = 2;

/** 本地 Ollama Embedding 客户端：调用 /api/embed，模型 bge-m3，校验 1024 维 */
@Injectable()
export class OllamaEmbeddingClient {
  async embedTexts(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }
    const results: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE);
      const vectors = await this.requestBatch(batch);
      for (const vector of vectors) {
        if (!Array.isArray(vector) || vector.length !== EMBEDDING_DIMENSION) {
          throw new Error('向量维度不为 1024');
        }
      }
      results.push(...vectors);
    }
    return results;
  }

  async embedQuery(text: string): Promise<number[]> {
    const [vector] = await this.embedTexts([text]);
    if (!vector) {
      throw new Error('Embedding 返回为空');
    }
    return vector;
  }

  private async requestBatch(input: string[]): Promise<number[][]> {
    const config = loadAiConfig();
    let lastError: unknown;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      try {
        const response = await fetch(`${config.ollamaBaseUrl}/api/embed`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: config.embeddingModel, input }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) {
          throw new Error(`Ollama HTTP ${response.status}`);
        }
        const data = (await response.json()) as { embeddings?: unknown };
        if (!Array.isArray(data.embeddings)) {
          throw new Error('Ollama 响应缺少 embeddings');
        }
        return data.embeddings as number[][];
      } catch (error) {
        lastError = error;
        if (attempt < MAX_RETRIES) {
          await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Ollama Embedding 调用失败');
  }
}
