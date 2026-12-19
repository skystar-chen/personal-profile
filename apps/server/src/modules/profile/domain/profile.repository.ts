import type { ResumeProfile } from '@personal-profile/shared';

/**
 * 仓储端口（Port）：domain 层只声明抽象契约，
 * 具体实现（SQLite / Prisma / TypeORM / REST ...）由 infrastructure 层提供。
 */
export interface ProfileRepository {
  /** 按主键查询简历聚合纯数据；不存在时返回 null */
  findById(id: string): Promise<ResumeProfile | null>;
  /** 写入简历聚合（种子化用）；已有同主键记录时覆盖 */
  save(id: string, payload: ResumeProfile): Promise<void>;
  /** 表内是否存在任何记录 */
  existsAny(): Promise<boolean>;
}
