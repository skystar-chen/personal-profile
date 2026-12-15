import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { Profile } from '../domain/profile.entity';
import { PROFILE_REPOSITORY } from '../domain/profile.repository.token';

import type { ProfileRepository } from '../domain/profile.repository';

/** 用例层：编排领域对象完成「查询个人简介」，不含 HTTP / 存储细节 */
@Injectable()
export class GetProfileUseCase {
  constructor(@Inject(PROFILE_REPOSITORY) private readonly profileRepository: ProfileRepository) {}

  async execute(id = 'default'): Promise<Profile> {
    const profile = await this.profileRepository.findById(id);

    if (!profile || !profile.isValid) {
      throw new NotFoundException(`Profile "${id}" not found`);
    }

    return profile;
  }
}
