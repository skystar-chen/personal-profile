import type { Profile } from './profile.entity';

/**
 * 仓储端口（Port）：domain 层只声明抽象契约，
 * 具体实现（内存 / Prisma / TypeORM / REST ...）由 infrastructure 层提供。
 */
export interface ProfileRepository {
  findById(id: string): Promise<Profile | null>;
}
