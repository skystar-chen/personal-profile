import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

import { RequestedWithGuard } from '../../../common/guards/requested-with.guard';
import { loadAiConfig } from '../../../config/ai-config';
import { GetCurrentOwnerUseCase } from '../application/get-current-owner.use-case';
import { LoginUseCase } from '../application/login.use-case';
import { LogoutUseCase } from '../application/logout.use-case';

import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  readSessionToken,
  type RequestWithOwner,
} from './request.types';

import type { AuthMeResponse, LoginResponse } from '@personal-profile/shared';
import type { Response } from 'express';

export class LoginDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  username!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  password!: string;
}

/** 认证接口：登录、退出、当前登录态 */
@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly loginUseCase: LoginUseCase,
    private readonly logoutUseCase: LogoutUseCase,
    private readonly getCurrentOwner: GetCurrentOwnerUseCase
  ) {}

  @Post('login')
  @HttpCode(200)
  @UseGuards(RequestedWithGuard)
  async login(
    @Body() body: LoginDto,
    @Req() req: RequestWithOwner,
    @Res({ passthrough: true }) res: Response
  ): Promise<LoginResponse> {
    const result = await this.loginUseCase.execute({
      username: body.username,
      password: body.password,
      ip: req.ip ?? 'unknown',
      userAgent: req.get('user-agent') ?? '',
    });
    const secure = loadAiConfig().nodeEnv === 'production';
    res.cookie(SESSION_COOKIE, result.token, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_TTL_MS,
    });
    return { account: result.account };
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(RequestedWithGuard)
  async logout(
    @Req() req: RequestWithOwner,
    @Res({ passthrough: true }) res: Response
  ): Promise<{ ok: boolean }> {
    await this.logoutUseCase.execute(readSessionToken(req));
    const secure = loadAiConfig().nodeEnv === 'production';
    res.clearCookie(SESSION_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure });
    return { ok: true };
  }

  @Get('me')
  async me(@Req() req: RequestWithOwner): Promise<AuthMeResponse> {
    const account = await this.getCurrentOwner.execute(readSessionToken(req) || undefined);
    return { authenticated: account !== null, account };
  }
}
