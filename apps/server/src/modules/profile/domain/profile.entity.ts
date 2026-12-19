import type {
  BasicInfo,
  Education,
  JobIntention,
  ProjectExperience,
  ResumeProfile,
  SkillItem,
  WorkExperience,
} from '@personal-profile/shared';

/**
 * Profile 聚合根 —— 个人简历领域对象。
 *
 * DDD 约束：domain 层是纯 TypeScript，只依赖共享类型包，
 * 不依赖 Nest / Express / ORM 等任何框架，保证领域逻辑可独立测试与复用。
 */
export class Profile {
  constructor(
    public readonly id: string,
    public readonly basicInfo: BasicInfo,
    public readonly jobIntention: JobIntention,
    public readonly skills: SkillItem[],
    public readonly workExperience: WorkExperience[],
    public readonly projects: ProjectExperience[],
    public readonly education: Education,
    public readonly selfEvaluation: string
  ) {}

  /** 领域不变量：姓名与自我评价必须非空 */
  get isValid(): boolean {
    return this.basicInfo.name.trim().length > 0 && this.selfEvaluation.trim().length > 0;
  }

  /** 从纯数据对象（仓储持久化行）还原聚合根 */
  static fromPayload(id: string, payload: ResumeProfile): Profile {
    return new Profile(
      id,
      payload.basicInfo,
      payload.jobIntention,
      payload.skills,
      payload.workExperience,
      payload.projects,
      payload.education,
      payload.selfEvaluation
    );
  }

  /** 导出为传输所需的纯数据对象（对外契约 ResumeProfile） */
  toPayload(): ResumeProfile {
    return {
      basicInfo: this.basicInfo,
      jobIntention: this.jobIntention,
      skills: this.skills,
      workExperience: this.workExperience,
      projects: this.projects,
      education: this.education,
      selfEvaluation: this.selfEvaluation,
    };
  }
}
