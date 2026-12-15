import { Controller, Get } from '@nestjs/common';

import { GetProfileUseCase } from '../application/get-profile.use-case';
import { Profile } from '../domain/profile.entity';

import type {
  ContactInfo,
  ProfileResponse,
  ProfileSummary,
  ServiceItem,
} from '@personal-profile/shared';

/** interfaces 层：把领域对象转换为对外传输契约（ProfileResponse），Controller 不直接暴露聚合根 */
function toResponse(profile: Profile): ProfileResponse {
  const summary: ProfileSummary = profile.summary;
  const services: ServiceItem[] = profile.services;
  const contacts: ContactInfo[] = profile.contacts;

  return { summary, services, contacts };
}

@Controller('api/profile')
export class ProfileController {
  constructor(private readonly getProfileUseCase: GetProfileUseCase) {}

  @Get()
  async getProfile(): Promise<ProfileResponse> {
    const profile = await this.getProfileUseCase.execute();

    return toResponse(profile);
  }
}
