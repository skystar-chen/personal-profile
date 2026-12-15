import type { ContactInfo, ProfileSummary, ServiceItem } from '@personal-profile/shared';

/**
 * Profile 聚合根 —— 个人简介领域对象。
 *
 * DDD 约束：domain 层是纯 TypeScript，只依赖共享类型包，
 * 不依赖 Nest / Express / ORM 等任何框架，保证领域逻辑可独立测试与复用。
 */
export class Profile {
  constructor(
    public readonly id: string,
    public readonly summary: ProfileSummary,
    public readonly services: ServiceItem[],
    public readonly contacts: ContactInfo[]
  ) {}

  /** 领域不变量：姓名与职位必须非空 */
  get isValid(): boolean {
    return this.summary.name.trim().length > 0 && this.summary.title.trim().length > 0;
  }
}
