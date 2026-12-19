import { Controller, Get } from '@nestjs/common';

import { PROFILE_ID } from '../../../database/seed';
import { GetProfileUseCase } from '../application/get-profile.use-case';

import type { ResumeProfile } from '@personal-profile/shared';

/** interfaces 层：直接返回共享契约 ResumeProfile，聚合校验逻辑在 application 层完成 */
@Controller('api/profile')
export class ProfileController {
  constructor(private readonly getProfileUseCase: GetProfileUseCase) {}

  @Get()
  async getProfile(): Promise<ResumeProfile> {
    return this.getProfileUseCase.execute(PROFILE_ID);
  }
}
