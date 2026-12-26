import crypto from 'crypto';

import { Inject, Injectable } from '@nestjs/common';

import { SYSTEM_ACTOR, nowMs } from '../../../common/audit';
import { GetProfileUseCase } from '../../profile/application/get-profile.use-case';
import { KNOWLEDGE_REPOSITORY, type KnowledgeRepository } from '../domain/knowledge.models';

import { formatProfileText, normalizeEntityName } from './knowledge-text';

export interface InitializeProfileResult {
  initialized: boolean;
  sourceId: string;
}

/** 简历档案初始化入库：按内容哈希幂等，写入 profile 来源、切片任务与最小图谱节点 */
@Injectable()
export class InitializeProfileKnowledgeUseCase {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY) private readonly repo: KnowledgeRepository,
    private readonly getProfile: GetProfileUseCase
  ) {}

  async execute(): Promise<InitializeProfileResult> {
    const profile = await this.getProfile.execute('default');
    const text = formatProfileText(profile);
    const contentHash = crypto.createHash('sha256').update(text).digest('hex');
    const now = nowMs();
    const existing = this.repo.findMemorySourceByRef('profile', 'default');

    if (existing && existing.contentHash === contentHash) {
      return { initialized: false, sourceId: existing.id };
    }

    let sourceId: string;
    if (existing) {
      sourceId = existing.id;
      this.repo.updateMemorySource(
        existing.id,
        { title: '陈星星个人简历', rawText: text, extractedText: '', contentHash, wikiDirty: 1 },
        SYSTEM_ACTOR
      );
      this.repo.replaceChunks(existing.id, 'memory', [], SYSTEM_ACTOR);
    } else {
      const created = this.repo.createMemorySource({
        sourceType: 'profile',
        sourceRefId: 'default',
        messageId: null,
        title: '陈星星个人简历',
        rawText: text,
        extractedText: '',
        url: null,
        mimeType: null,
        visibility: 'public',
        contentHash,
        actor: SYSTEM_ACTOR,
      });
      sourceId = created.id;
    }

    this.repo.createIngestJob(
      { targetType: 'memory', targetId: sourceId, type: 'chunk', nextRunAt: now },
      SYSTEM_ACTOR
    );
    this.seedGraphNodes(profile);
    return { initialized: true, sourceId };
  }

  private seedGraphNodes(profile: Awaited<ReturnType<GetProfileUseCase['execute']>>): void {
    const addNode = (name: string, nodeType: string, summary: string): void => {
      if (!name.trim()) {
        return;
      }
      this.repo.upsertGraphNode(
        {
          name: name.trim(),
          normalizedName: normalizeEntityName(name),
          nodeType,
          aliases: [],
          summary,
          visibility: 'public',
        },
        SYSTEM_ACTOR
      );
    };
    const basic = profile.basicInfo;
    addNode(
      basic.name,
      'person',
      `${basic.gender}，${basic.age} 岁，${basic.education}${basic.major}专业，现居${basic.address}，籍贯${basic.hometown}，${basic.workYears} 年工作经验`
    );
    for (const work of profile.workExperience) {
      addNode(work.company, 'company', `${work.position}，${work.period}`);
    }
    for (const project of profile.projects) {
      addNode(project.name, 'project', `${project.period}：${project.summary}`.slice(0, 200));
    }
    addNode(
      profile.education.school,
      'school',
      `${profile.education.major}，${profile.education.degree}，${profile.education.period}`
    );
    for (const skill of profile.skills) {
      const name = skill.text.split(/[，,：:（(]/)[0]?.trim() ?? '';
      if (name.length > 0 && name.length <= 30) {
        addNode(name, 'skill', skill.text);
      }
    }
  }
}
