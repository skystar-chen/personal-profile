import { create } from 'zustand';

import type {
  ChatMessageStatus,
  ChatRole,
  ConversationSummary,
  MediaAssetView,
  MessageContentPart,
} from '@personal-profile/shared';

export interface UiMessage {
  id: string;
  role: ChatRole;
  status: ChatMessageStatus | 'pending';
  text: string;
  contentParts: MessageContentPart[];
  attachments: MediaAssetView[];
  createdAt: number;
  /** 用户消息发送时间（毫秒）；助手消息为 null */
  sentAt?: number | null;
  /** 助手消息回复完成时间（毫秒）；流式生成中或用户消息为 null */
  repliedAt?: number | null;
  error?: string | null;
  /** 本人模式联网工具执行中的状态文案（流式结束后置空） */
  toolStatus?: string | null;
}

interface ChatState {
  conversationId: string | null;
  messages: UiMessage[];
  conversations: ConversationSummary[];
  loadingConversations: boolean;
  streaming: boolean;
  setConversationId: (id: string | null) => void;
  setMessages: (messages: UiMessage[]) => void;
  addMessage: (message: UiMessage) => void;
  updateMessage: (id: string, patch: Partial<UiMessage>) => void;
  removeMessage: (id: string) => void;
  setConversations: (items: ConversationSummary[]) => void;
  setLoadingConversations: (loading: boolean) => void;
  setStreaming: (streaming: boolean) => void;
  resetChat: () => void;
}

/** 对话状态：消息、当前会话、本人会话列表与流式标志 */
export const useChatStore = create<ChatState>((set) => ({
  conversationId: null,
  messages: [],
  conversations: [],
  loadingConversations: false,
  streaming: false,
  setConversationId: (conversationId) => set({ conversationId }),
  setMessages: (messages) => set({ messages }),
  addMessage: (message) => set((state) => ({ messages: [...state.messages, message] })),
  updateMessage: (id, patch) =>
    set((state) => ({
      messages: state.messages.map((message) =>
        message.id === id ? { ...message, ...patch } : message
      ),
    })),
  removeMessage: (id) =>
    set((state) => ({ messages: state.messages.filter((message) => message.id !== id) })),
  setConversations: (conversations) => set({ conversations }),
  setLoadingConversations: (loadingConversations) => set({ loadingConversations }),
  setStreaming: (streaming) => set({ streaming }),
  resetChat: () =>
    set({
      conversationId: null,
      messages: [],
      streaming: false,
    }),
}));
