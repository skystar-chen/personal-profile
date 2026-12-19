import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { Profile } from '../domain/profile.entity';
import { PROFILE_REPOSITORY } from '../domain/profile.repository.token';

import type { ProfileRepository } from '../domain/profile.repository';
import type { ResumeProfile } from '@personal-profile/shared';

/** 用例层：编排领域对象完成「查询个人简历」，不含 HTTP / 存储细节 */
@Injectable()
export class GetProfileUseCase {
  constructor(@Inject(PROFILE_REPOSITORY) private readonly profileRepository: ProfileRepository) {}

  async execute(id = 'default'): Promise<ResumeProfile> {
    const payload = await this.profileRepository.findById(id);

    if (!payload) {
      throw new NotFoundException(`Profile "${id}" not found`);
    }

    // 经聚合根校验领域不变量（姓名/自我评价非空），合法才对外输出
    const profile = Profile.fromPayload(id, payload);

    if (!profile.isValid) {
      throw new NotFoundException(`Profile "${id}" is invalid`);
    }

    return profile.toPayload();
  }
}
