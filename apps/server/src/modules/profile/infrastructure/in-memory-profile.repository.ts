import { Injectable } from '@nestjs/common';

import { Profile } from '../domain/profile.entity';

import type { ProfileRepository } from '../domain/profile.repository';

/** 内存种子数据：后续接入数据库（Prisma / TypeORM）时，替换本文件即可，domain 与 application 层零改动 */
const DEFAULT_PROFILE = new Profile(
  'default',
  {
    name: 'Seakoi',
    title: 'Frontend Developer',
    bio: '热爱工程化与工具建设的前端开发者。',
    location: 'China',
  },
  [
    {
      key: 'frontend',
      title: '前端开发',
      description: 'React / TypeScript / Vite 工程化实践',
    },
    {
      key: 'tooling',
      title: '工具建设',
      description: '为团队打造提升效率的调试与研发工具',
    },
  ],
  [
    {
      channel: 'github',
      label: 'GitHub',
      value: 'https://github.com',
    },
  ]
);

/** 仓储适配器（Adapter）：内存实现，实现 domain 层声明的 ProfileRepository 端口 */
@Injectable()
export class InMemoryProfileRepository implements ProfileRepository {
  async findById(id: string): Promise<Profile | null> {
    return id === DEFAULT_PROFILE.id ? DEFAULT_PROFILE : null;
  }
}
