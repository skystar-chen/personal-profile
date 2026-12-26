import type { MediaAssetView } from './ai-media';

/** 对话角色 */
export type ChatRole = 'user' | 'assistant';

/** 消息状态 */
export type ChatMessageStatus = 'completed' | 'streaming' | 'aborted' | 'failed';

/** 富消息内容分段 */
export type MessageContentPart =
  | { type: 'text'; text: string }
  | {
      type: 'image' | 'audio' | 'video' | 'file';
      mediaId: string;
      path: string;
      originalName: string;
      mimeType: string;
      sizeBytes?: number;
      width?: number | null;
      height?: number | null;
      durationMs?: number | null;
    }
  | { type: 'link'; url: string; title?: string; domain?: string }
  | { type: 'table'; columns: string[]; rows: string[][] };

/** 会话列表条目 */
export interface ConversationSummary {
  id: string;
  title: string;
  lastMessageAt: number;
  messageCount: number;
  createdAt: number;
  updatedAt: number;
}

/** 对话消息视图 */
export interface ChatMessageView {
  id: string;
  conversationId: string;
  role: ChatRole;
  status: ChatMessageStatus;
  contentText: string;
  contentParts: MessageContentPart[];
  errorCode: string | null;
  createdAt: number;
  updatedAt: number;
  /** 用户消息发送时间（毫秒），仅 role=user 时有值 */
  sentAt: number | null;
  /** 助手消息回复完成时间（毫秒），仅 role=assistant 且已结束时（completed/aborted/failed）有值 */
  repliedAt: number | null;
  attachments: MediaAssetView[];
}

/** 游客本地历史条目（随请求提交，不落库） */
export interface GuestHistoryItem {
  role: ChatRole;
  content: string;
  /** 用户消息发送时间（毫秒），仅 role=user 有效 */
  sentAt?: number;
  /** 助手消息回复时间（毫秒），仅 role=assistant 有效 */
  repliedAt?: number;
}

/** 游客对话请求 */
export interface GuestChatRequest {
  message: string;
  history?: GuestHistoryItem[];
}

/** 本人对话请求 */
export interface OwnerChatRequest {
  conversationId?: string;
  clientMessageId: string;
  text?: string;
  attachmentIds?: string[];
}

/** 会话列表响应 */
export interface ConversationListResponse {
  items: ConversationSummary[];
  nextCursor: string | null;
}

/** 会话消息响应 */
export interface ConversationMessagesResponse {
  conversationId: string;
  title: string;
  messages: ChatMessageView[];
}

/** SSE 事件：meta */
export interface ChatMetaEvent {
  conversationId?: string;
  userMessageId?: string;
  assistantMessageId?: string;
  title?: string;
  createdAt: number;
  refused: boolean;
}

/** SSE 事件：done */
export interface ChatDoneEvent {
  messageId?: string;
  finishedAt: number;
}

/** SSE 事件：error */
export interface ChatErrorEvent {
  code: string;
  message: string;
}

/** SSE 事件：tool（本人模式联网工具执行进度） */
export interface ChatToolEvent {
  name: 'web_search' | 'fetch_url' | string;
  status: 'start' | 'done' | 'error';
  detail?: string;
}

/** SSE 事件联合类型 */
export type ChatStreamEvent =
  | ({ type: 'meta' } & ChatMetaEvent)
  | { type: 'delta'; text: string }
  | ({ type: 'done' } & ChatDoneEvent)
  | ({ type: 'error' } & ChatErrorEvent)
  | ({ type: 'tool' } & ChatToolEvent);
