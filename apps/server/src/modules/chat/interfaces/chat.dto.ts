import { Allow } from 'class-validator';

export class GuestChatDto {
  @Allow()
  message?: unknown;

  @Allow()
  history?: unknown;

  @Allow()
  attachmentIds?: unknown;
}

export class OwnerChatDto {
  @Allow()
  conversationId?: string;

  @Allow()
  clientMessageId!: string;

  @Allow()
  text?: string;

  @Allow()
  attachmentIds?: string[];
}
