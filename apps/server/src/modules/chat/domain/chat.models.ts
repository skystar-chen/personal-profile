import type {
  AuditActor,
  ChatMessageStatus,
  ChatRole,
  MediaKind,
  MessageContentPart,
  Visibility,
} from '@personal-profile/shared';

export interface ConversationRecord {
  id: string;
  ownerId: string;
  title: string;
  lastMessageAt: number;
  messageCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessageRecord {
  id: string;
  conversationId: string;
  role: ChatRole;
  status: ChatMessageStatus;
  contentText: string;
  contentParts: MessageContentPart[];
  clientMessageId: string | null;
  model: string | null;
  tokenCount: number | null;
  latencyMs: number | null;
  errorCode: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface MediaAssetRecord {
  id: string;
  ownerId: string;
  messageId: string | null;
  kind: MediaKind;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  sha256: string;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  visibility: Visibility;
  createdAt: number;
}

export interface ChatRepository {
  transaction<T>(fn: () => T): T;
  createConversation(input: {
    ownerId: string;
    title: string;
    actor: AuditActor;
  }): ConversationRecord;
  findConversationById(id: string): ConversationRecord | null;
  listConversations(
    ownerId: string,
    limit: number,
    cursor: { lastMessageAt: number; id: string } | null
  ): { items: ConversationRecord[]; hasMore: boolean };
  updateConversationAfterMessage(
    id: string,
    input: { lastMessageAt: number; messageCountDelta: number },
    actor: AuditActor
  ): void;
  createMessage(input: {
    conversationId: string;
    role: ChatRole;
    status: ChatMessageStatus;
    contentText: string;
    contentParts: MessageContentPart[];
    clientMessageId: string | null;
    model: string | null;
    actor: AuditActor;
  }): ChatMessageRecord;
  updateMessage(
    id: string,
    patch: {
      contentText?: string;
      contentParts?: MessageContentPart[];
      status?: ChatMessageStatus;
      errorCode?: string | null;
      tokenCount?: number | null;
      latencyMs?: number | null;
    },
    actor: AuditActor
  ): void;
  findMessageById(id: string): ChatMessageRecord | null;
  findMessageByClientMessageId(clientMessageId: string): ChatMessageRecord | null;
  listMessages(conversationId: string): ChatMessageRecord[];
  createMediaAsset(
    input: {
      ownerId: string;
      kind: MediaKind;
      originalName: string;
      mimeType: string;
      sizeBytes: number;
      storageKey: string;
      sha256: string;
      width: number | null;
      height: number | null;
      durationMs: number | null;
      storageVisibility: Visibility;
    },
    actor: AuditActor
  ): MediaAssetRecord;
  findMediaById(id: string): MediaAssetRecord | null;
  findMediaByIds(ids: string[]): MediaAssetRecord[];
  updateMediaVisibility(
    id: string,
    visibility: Visibility,
    actor: AuditActor
  ): MediaAssetRecord | null;
  linkMediaToMessage(mediaIds: string[], messageId: string, actor: AuditActor): void;
  listMediaByMessageIds(messageIds: string[]): MediaAssetRecord[];
}

export const CHAT_REPOSITORY = Symbol('CHAT_REPOSITORY');
