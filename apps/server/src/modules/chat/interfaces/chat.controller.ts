import { Body, Controller, Get, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';

import { RequestedWithGuard } from '../../../common/guards/requested-with.guard';
import { CurrentOwner } from '../../auth/interfaces/current-owner.decorator';
import { OwnerAuthGuard } from '../../auth/interfaces/owner-auth.guard';
import { ChatQueryService } from '../application/chat-query.service';
import { GuestChatUseCase, type GuestChatInput } from '../application/guest-chat.use-case';
import { OwnerChatUseCase, type OwnerChatInput } from '../application/owner-chat.use-case';

import { GuestChatDto, OwnerChatDto } from './chat.dto';

import type {
  ConversationListResponse,
  ConversationMessagesResponse,
  OwnerAccountView,
} from '@personal-profile/shared';
import type { Request, Response } from 'express';

/** 对话接口：游客流式问答、本人流式对话、本人会话与消息查询 */
@Controller('api/chat')
export class ChatController {
  constructor(
    private readonly guestChat: GuestChatUseCase,
    private readonly ownerChat: OwnerChatUseCase,
    private readonly query: ChatQueryService
  ) {}

  @Post('guest/stream')
  async guestStream(
    @Body() body: GuestChatDto,
    @Req() req: Request,
    @Res() res: Response
  ): Promise<void> {
    await this.guestChat.execute(body as GuestChatInput, req.ip ?? 'unknown', req, res);
  }

  @Post('owner/stream')
  @UseGuards(RequestedWithGuard, OwnerAuthGuard)
  async ownerStream(
    @CurrentOwner() owner: OwnerAccountView,
    @Body() body: OwnerChatDto,
    @Req() req: Request,
    @Res() res: Response
  ): Promise<void> {
    await this.ownerChat.execute(owner, body as OwnerChatInput, req, res);
  }

  @Get('conversations')
  @UseGuards(OwnerAuthGuard)
  listConversations(
    @CurrentOwner() owner: OwnerAccountView,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string
  ): ConversationListResponse {
    return this.query.listConversations(owner.id, limit, cursor);
  }

  @Get('conversations/:id/messages')
  @UseGuards(OwnerAuthGuard)
  getMessages(
    @CurrentOwner() owner: OwnerAccountView,
    @Param('id') id: string
  ): ConversationMessagesResponse {
    return this.query.getMessages(owner.id, id);
  }
}
