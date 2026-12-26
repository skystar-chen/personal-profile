import crypto from 'crypto';

import { ConflictException, Inject, Injectable } from '@nestjs/common';

import { SYSTEM_ACTOR, newId, nowMs } from '../../../common/audit';
import { AiNotConfiguredError, DeepSeekClient } from '../../chat/infrastructure/deepseek.client';
import {
  KNOWLEDGE_REPOSITORY,
  type CompiledWikiPageInput,
  type KnowledgeRepository,
  type MemorySourceRecord,
  type NewChunkInput,
  type WikiCompileRunRecord,
  type WikiPageRecord,
} from '../domain/knowledge.models';
import { TextTokenizer } from '../infrastructure/text-tokenizer';

import { chunkText } from './chunker';
import { computeWatermark, resolveWikiRangeStart } from './wiki-policy';

import type { Visibility, WikiCompileRunView } from '@personal-profile/shared';

const MAX_SOURCES_PER_RUN = 30;
const SOURCE_EXCERPT_CHARS = 1200;
const PAGE_SOURCE_CHARS = 3000;
const EXISTING_PAGE_CHARS = 6000;

interface WikiPlanPage {
  slug?: unknown;
  title?: unknown;
  topic?: unknown;
  sourceIds?: unknown;
  action?: unknown;
}

interface WikiPlan {
  pages?: WikiPlanPage[];
}

interface WikiPageDraft {
  summary?: unknown;
  contentMd?: unknown;
}

interface PageIndexEntry {
  slug: string;
  title: string;
  summary: string;
}

interface ExistingPageLike {
  id?: string;
  title: string;
  contentMd: string;
}

const PLANNER_SYSTEM_PROMPT = `你是陈星星个人知识库的 Wiki 增量编译规划器。
根据现有 Wiki 页面索引与本次新增或更新的来源，规划需要更新或新建的主题页面。
只输出 JSON：{"pages":[{"slug":"小写字母数字连字符","title":"页面标题","topic":"basic-info|career|skills|projects|education|hobbies|personality|social|life-log|timeline|other","sourceIds":["来源id"],"action":"update|create"}]}
要求：每个来源 id 至少归入一个页面；尽量复用已有 slug；每个页面只包含本次需要处理的来源；不要输出其他内容。`;

const WRITER_SYSTEM_PROMPT = `你是陈星星的个人 Wiki 编辑。根据给定资料生成或增量更新一个主题页面的 Markdown 正文。
只输出 JSON：{"summary":"不超过 120 字的页面摘要","contentMd":"完整 Markdown 正文"}
要求：只依据给定资料，不编造事实；保留已有页面中仍然有效的内容；每条关键事实在句末标注来源，格式为 [来源:<sourceId>]；正文结构清晰，使用二级标题与列表；不要输出 JSON 以外的内容。`;

/** 按正文重建页面切片（切块、分词、计数与内容哈希） */
export function buildPageChunks(
  contentMd: string,
  visibility: Visibility,
  tokenize: (content: string) => string
): NewChunkInput[] {
  return chunkText(contentMd).map((content) => ({
    content,
    searchTokens: tokenize(content),
    tokenCount: Math.ceil(content.length / 2),
    contentHash: crypto.createHash('sha256').update(content).digest('hex'),
    visibility,
  }));
}

/** 合并同一 slug 的新旧草稿：标题/摘要/主题/正文取最新草稿，citations 取并集，切片按最终正文重建 */
export function mergeWikiDraft(
  previous: CompiledWikiPageInput,
  latest: CompiledWikiPageInput,
  tokenize: (content: string) => string
): CompiledWikiPageInput {
  const citations = [...new Set([...previous.citations, ...latest.citations])];
  let contentMd = latest.contentMd;
  const missingCitations = citations.filter((id) => !contentMd.includes(`[来源:${id}]`));
  if (missingCitations.length > 0) {
    contentMd += `\n\n## 参考来源\n${missingCitations.map((id) => `- [来源:${id}]`).join('\n')}`;
  }
  return {
    id: latest.id || previous.id,
    slug: latest.slug,
    title: latest.title,
    summary: latest.summary,
    contentMd,
    topic: latest.topic,
    citations,
    chunks: buildPageChunks(contentMd, 'public', tokenize),
  };
}

/** 合并数据库已发布页面与本轮草稿页面索引，同一 slug 由草稿覆盖 */
function buildPageIndex(
  publishedPages: WikiPageRecord[],
  drafts: Map<string, CompiledWikiPageInput>
): PageIndexEntry[] {
  const index = new Map<string, PageIndexEntry>();
  for (const page of publishedPages) {
    index.set(page.slug, { slug: page.slug, title: page.title, summary: page.summary });
  }
  for (const draft of drafts.values()) {
    index.set(draft.slug, { slug: draft.slug, title: draft.title, summary: draft.summary });
  }
  return [...index.values()];
}

/** LLM Wiki 增量编译：时间范围补偿、分片规划写作、草稿合并、单次事务发布、并发互斥 */
@Injectable()
export class CompileWikiUseCase {
  private compiling = false;

  constructor(
    @Inject(KNOWLEDGE_REPOSITORY) private readonly repo: KnowledgeRepository,
    private readonly deepseek: DeepSeekClient,
    private readonly tokenizer: TextTokenizer
  ) {}

  async execute(trigger: 'scheduled' | 'manual'): Promise<WikiCompileRunView> {
    if (this.compiling || this.repo.getRunningWikiCompileRun()) {
      throw new ConflictException('知识库编译正在进行中');
    }
    this.compiling = true;
    try {
      return await this.runCompile(trigger);
    } finally {
      this.compiling = false;
    }
  }

  private async runCompile(trigger: 'scheduled' | 'manual'): Promise<WikiCompileRunRecord> {
    const publishedPages = this.repo.listPublishedWikiPages();
    const watermarkBefore = computeWatermark(publishedPages.map((page) => page.sourceWatermark));
    const startedAt = nowMs();
    const rangeEndAt = startedAt;
    const rangeStartAt = resolveWikiRangeStart(this.repo.findLatestWikiCompileBaseline());
    const candidates = this.repo.listPublicSourcesForWikiCompile(rangeStartAt, rangeEndAt);

    const run = this.repo.createWikiCompileRun({
      trigger,
      status: 'running',
      changedSourceCount: candidates.length,
      startedAt,
      watermarkBefore,
      rangeStartAt,
      rangeEndAt,
      actor: SYSTEM_ACTOR,
    });

    if (candidates.length === 0) {
      return this.repo.finishWikiCompileRun(
        run.id,
        { status: 'skipped', finishedAt: nowMs(), watermarkAfter: watermarkBefore },
        SYSTEM_ACTOR
      );
    }

    try {
      if (!this.deepseek.isConfigured()) {
        throw new AiNotConfiguredError();
      }

      const tokenize = (content: string): string => this.tokenizer.tokenize(content);
      const drafts = new Map<string, CompiledWikiPageInput>();
      for (let offset = 0; offset < candidates.length; offset += MAX_SOURCES_PER_RUN) {
        const batch = candidates.slice(offset, offset + MAX_SOURCES_PER_RUN);
        const plans = await this.planPages(buildPageIndex(publishedPages, drafts), batch);
        const normalizedPlans = this.normalizePlans(plans, batch);
        for (const plan of normalizedPlans) {
          const sources = plan.sourceIds
            .map((id) => batch.find((source) => source.id === id))
            .filter((source): source is MemorySourceRecord => Boolean(source));
          if (sources.length === 0) {
            continue;
          }
          const existing = drafts.get(plan.slug) ?? this.repo.findWikiPageBySlug(plan.slug);
          const written = await this.writePage(plan, existing, sources);
          const previous = drafts.get(plan.slug);
          drafts.set(plan.slug, previous ? mergeWikiDraft(previous, written, tokenize) : written);
        }
      }

      const pages = [...drafts.values()];
      const watermarkAfter = computeWatermark(candidates.map((source) => source.updatedAt));
      const finishedAt = nowMs();
      this.repo.applyWikiCompile({
        runId: run.id,
        pages,
        processedSources: candidates.map((source) => ({
          id: source.id,
          updatedAt: source.updatedAt,
        })),
        watermarkAfter,
        finishedAt,
        actor: SYSTEM_ACTOR,
      });
      return this.repo.getWikiCompileRun(run.id)!;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Wiki 编译失败';
      this.repo.finishWikiCompileRun(
        run.id,
        { status: 'failed', finishedAt: nowMs(), errorMessage: message.slice(0, 1000) },
        SYSTEM_ACTOR
      );
      if (error instanceof AiNotConfiguredError) {
        throw error;
      }
      throw new Error(message);
    }
  }

  private async planPages(
    pageIndex: PageIndexEntry[],
    sources: MemorySourceRecord[]
  ): Promise<WikiPlanPage[]> {
    const indexLines = pageIndex
      .map((page) => `- ${page.slug}｜${page.title}｜${page.summary.slice(0, 100)}`)
      .join('\n');
    const sourceLines = sources
      .map((source) => {
        const text = `${source.rawText}\n${source.extractedText}`.replace(/\s+/g, ' ').trim();
        return `- id=${source.id}｜类型=${source.sourceType}｜标题=${source.title}｜内容=${text.slice(0, SOURCE_EXCERPT_CHARS)}`;
      })
      .join('\n');
    const plan = await this.deepseek.completeJson<WikiPlan>(
      PLANNER_SYSTEM_PROMPT,
      `现有 Wiki 页面索引：\n${indexLines || '（暂无页面）'}\n\n本次新增或更新的来源：\n${sourceLines}`,
      { temperature: 0.1, maxTokens: 2000, timeoutMs: 90000 }
    );
    return Array.isArray(plan.pages) ? plan.pages : [];
  }

  private normalizePlans(
    plans: WikiPlanPage[],
    sources: MemorySourceRecord[]
  ): Array<{ slug: string; title: string; topic: string; sourceIds: string[] }> {
    const sourceIds = new Set(sources.map((source) => source.id));
    const covered = new Set<string>();
    const seenSlugs = new Set<string>();
    const result: Array<{ slug: string; title: string; topic: string; sourceIds: string[] }> = [];

    for (const plan of plans) {
      const rawSlug = typeof plan.slug === 'string' ? plan.slug.trim().toLowerCase() : '';
      const slug = rawSlug
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
      if (!slug || seenSlugs.has(slug)) {
        continue;
      }
      const ids = Array.isArray(plan.sourceIds)
        ? plan.sourceIds.filter((id): id is string => typeof id === 'string' && sourceIds.has(id))
        : [];
      if (ids.length === 0) {
        continue;
      }
      seenSlugs.add(slug);
      const uniqueIds = [...new Set(ids)];
      uniqueIds.forEach((id) => covered.add(id));
      result.push({
        slug: slug.slice(0, 60),
        title:
          typeof plan.title === 'string' && plan.title.trim()
            ? plan.title.trim().slice(0, 80)
            : slug,
        topic:
          typeof plan.topic === 'string' && plan.topic.trim()
            ? plan.topic.trim().slice(0, 40)
            : 'other',
        sourceIds: uniqueIds,
      });
    }

    const uncovered = sources
      .filter((source) => !covered.has(source.id))
      .map((source) => source.id);
    if (uncovered.length > 0) {
      const fallbackSlug = seenSlugs.has('recent-memories')
        ? 'recent-memories-2'
        : 'recent-memories';
      result.push({
        slug: fallbackSlug,
        title: '近期记录',
        topic: 'life-log',
        sourceIds: uncovered,
      });
    }
    return result;
  }

  private async writePage(
    plan: { slug: string; title: string; topic: string; sourceIds: string[] },
    existing: ExistingPageLike | null,
    sources: MemorySourceRecord[]
  ): Promise<CompiledWikiPageInput> {
    const existingBlock = existing
      ? `已有页面标题：${existing.title}\n已有页面正文：\n${existing.contentMd.slice(0, EXISTING_PAGE_CHARS)}\n`
      : '当前不存在该页面，需要新建。\n';
    const sourceBlock = sources
      .map((source) => {
        const text = `${source.rawText}\n${source.extractedText}`.replace(/\s+/g, ' ').trim();
        return `[来源:${source.id}] 标题：${source.title}（${source.sourceType}）\n${text.slice(0, PAGE_SOURCE_CHARS)}`;
      })
      .join('\n\n');
    const draft = await this.deepseek.completeJson<WikiPageDraft>(
      WRITER_SYSTEM_PROMPT,
      `${existingBlock}\n页面 slug：${plan.slug}\n页面标题：${plan.title}\n主题：${plan.topic}\n\n本次需要纳入的来源：\n${sourceBlock}`,
      { temperature: 0.2, maxTokens: 3000, timeoutMs: 120000 }
    );

    let contentMd =
      typeof draft.contentMd === 'string' && draft.contentMd.trim() ? draft.contentMd.trim() : '';
    if (!contentMd) {
      contentMd = `# ${plan.title}\n\n${sources
        .map((source) => `${source.rawText}\n[来源:${source.id}]`)
        .join('\n\n')}`;
    }
    if (!contentMd.startsWith('# ')) {
      contentMd = `# ${plan.title}\n\n${contentMd}`;
    }
    const missingCitations = sources.filter((source) => !contentMd.includes(`[来源:${source.id}]`));
    if (missingCitations.length > 0) {
      contentMd += `\n\n## 参考来源\n${missingCitations
        .map((source) => `- [来源:${source.id}] ${source.title}`)
        .join('\n')}`;
    }

    const summary =
      typeof draft.summary === 'string' && draft.summary.trim()
        ? draft.summary.trim().slice(0, 200)
        : sources
            .map((source) => source.title)
            .join('、')
            .slice(0, 120);

    return {
      id: existing?.id ?? newId(),
      slug: plan.slug,
      title: plan.title,
      summary,
      contentMd,
      topic: plan.topic,
      citations: sources.map((source) => source.id),
      chunks: buildPageChunks(contentMd, 'public', (content) => this.tokenizer.tokenize(content)),
    };
  }
}
