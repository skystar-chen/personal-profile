import { useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import Composer from './_components/Composer';
import ConversationSidebar from './_components/ConversationSidebar';
import LoginModal from './_components/LoginModal';
import MessageList from './_components/MessageList';
import WelcomeState from './_components/WelcomeState';
import { clearGuestMessages, loadGuestMessages, saveGuestMessages } from './_hooks/useGuestHistory';
import { useTypewriter } from './_hooks/useTypewriter';
import { useViewportHeight } from './_hooks/useViewportHeight';

import type {
  ChatMetaEvent,
  ChatMessageStatus,
  GuestHistoryItem,
  MediaAssetView,
  MessageContentPart,
  OwnerAccountView,
} from '@personal-profile/shared';

import { AiApiError, aiApi } from '@/api/ai-client';
import { streamGuestChat, streamOwnerChat, type ChatStreamHandlers } from '@/api/chat-stream';
import { useAuthStore } from '@/store/auth-store';
import { useChatStore, type UiMessage } from '@/store/chat-store';
import './index.css';

function buildOptimisticParts(text: string, attachments: MediaAssetView[]): MessageContentPart[] {
  const parts: MessageContentPart[] = [];
  if (text) {
    parts.push({ type: 'text', text });
  }
  const urls = text.match(/https?:\/\/[^\s<>"'）)】]+/g) ?? [];
  for (const raw of urls) {
    const cleaned = raw.replace(/[.,;!?]+$/, '');
    try {
      const parsed = new URL(cleaned);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        !parts.some((part) => part.type === 'link' && part.url === parsed.toString())
      ) {
        parts.push({
          type: 'link',
          url: parsed.toString(),
          title: parsed.toString(),
          domain: parsed.hostname,
        });
      }
    } catch {
      // 忽略不合法链接
    }
  }
  for (const asset of attachments) {
    parts.push({
      type: asset.kind,
      mediaId: asset.id,
      path: asset.path,
      originalName: asset.originalName,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      width: asset.width,
      height: asset.height,
      durationMs: asset.durationMs,
    });
  }
  return parts;
}

/** 顶部登录标识只展示名（去掉姓氏）：如「陈星星」→「星星」 */
function formatOwnerGivenName(displayName?: string): string {
  const trimmed = (displayName ?? '').trim();
  if (!trimmed) {
    return '本人';
  }
  return trimmed.length > 1 ? trimmed.slice(1) : trimmed;
}

/** 组装游客请求历史：取最近 20 条已完成且正文非空的本地消息，按角色携带发送时间或回复时间 */
function buildGuestHistory(messages: UiMessage[]): GuestHistoryItem[] {
  return messages
    .filter((message) => message.status === 'completed' && message.text.trim())
    .slice(-20)
    .map((message) =>
      message.role === 'user'
        ? {
            role: 'user' as const,
            content: message.text,
            sentAt: message.sentAt ?? message.createdAt,
          }
        : {
            role: 'assistant' as const,
            content: message.text,
            repliedAt: message.repliedAt ?? message.createdAt,
          }
    );
}

/** 根路径 AI 对话页：游客只读问答、本人登录后长期记忆对话、流式码字与富消息 */
const ChatPage = () => {
  const navigate = useNavigate();
  const reduceMotion = Boolean(useReducedMotion());
  useViewportHeight();

  const authStatus = useAuthStore((state) => state.status);
  const account = useAuthStore((state) => state.account);
  const setOwner = useAuthStore((state) => state.setOwner);
  const setGuest = useAuthStore((state) => state.setGuest);

  const conversationId = useChatStore((state) => state.conversationId);
  const messages = useChatStore((state) => state.messages);
  const conversations = useChatStore((state) => state.conversations);
  const loadingConversations = useChatStore((state) => state.loadingConversations);
  const streaming = useChatStore((state) => state.streaming);
  const setConversationId = useChatStore((state) => state.setConversationId);
  const setMessages = useChatStore((state) => state.setMessages);
  const addMessage = useChatStore((state) => state.addMessage);
  const updateMessage = useChatStore((state) => state.updateMessage);
  const removeMessage = useChatStore((state) => state.removeMessage);
  const setConversations = useChatStore((state) => state.setConversations);
  const setLoadingConversations = useChatStore((state) => state.setLoadingConversations);
  const setStreaming = useChatStore((state) => state.setStreaming);
  const resetChat = useChatStore((state) => state.resetChat);

  const { displayed, reset, push, finish, flush } = useTypewriter(reduceMotion);

  const [loginOpen, setLoginOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 1024
  );
  const [pinned, setPinned] = useState(true);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  const isOwner = authStatus === 'owner';

  const scrollToBottom = useCallback(
    (smooth: boolean) => {
      const el = scrollRef.current;
      if (!el) {
        return;
      }
      if (smooth && !reduceMotion) {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    },
    [reduceMotion]
  );

  const setPinnedState = useCallback((value: boolean): void => {
    pinnedRef.current = value;
    setPinned((previous) => (previous === value ? previous : value));
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      const result = await aiApi.listConversations(50);
      setConversations(result.items);
    } catch (error) {
      if (error instanceof AiApiError && error.status === 401) {
        setGuest();
      }
    }
  }, [setConversations, setGuest]);

  const loadConversationById = useCallback(
    async (id: string) => {
      const result = await aiApi.getConversationMessages(id);
      const uiMessages: UiMessage[] = result.messages.map((message) => ({
        id: message.id,
        role: message.role,
        status: message.status,
        text: message.contentText,
        contentParts: message.contentParts,
        attachments: message.attachments,
        createdAt: message.createdAt,
        sentAt: message.sentAt,
        repliedAt: message.repliedAt,
        error: message.status === 'failed' ? '上一条回复生成失败' : null,
      }));
      setConversationId(id);
      setMessages(uiMessages);
      reset('');
      setStreamingMessageId(null);
      setPinnedState(true);
      window.setTimeout(() => scrollToBottom(false), 0);
    },
    [reset, scrollToBottom, setConversationId, setMessages, setPinnedState]
  );

  // 挂载时确认登录态
  useEffect(() => {
    void useAuthStore.getState().check();
  }, []);

  // 登录态变化：异步恢复游客本地历史或加载本人会话列表
  useEffect(() => {
    if (authStatus === 'checking') {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      void (async () => {
        if (useAuthStore.getState().status === 'owner') {
          setLoadingConversations(true);
          setPinnedState(true);
          try {
            const result = await aiApi.listConversations(50);
            setConversations(result.items);
            if (result.items.length > 0) {
              await loadConversationById(result.items[0]!.id);
            } else {
              resetChat();
              reset('');
              setStreamingMessageId(null);
            }
          } catch (error) {
            if (error instanceof AiApiError && error.status === 401) {
              setGuest();
            }
          } finally {
            setLoadingConversations(false);
          }
        } else {
          resetChat();
          setConversations([]);
          reset('');
          setStreamingMessageId(null);
          const stored = await loadGuestMessages();
          setMessages(stored);
          setPinnedState(true);
        }
      })();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    authStatus,
    loadConversationById,
    reset,
    resetChat,
    setConversations,
    setGuest,
    setLoadingConversations,
    setMessages,
    setPinnedState,
  ]);

  // 自动吸底：仅在内容增长时跟随滚动；用户滚回底部不强制吸附，避免滚动到阈值附近时抖动
  useEffect(() => {
    if (pinnedRef.current) {
      scrollToBottom(false);
    }
  }, [displayed, messages.length, scrollToBottom]);

  const handleScroll = (): void => {
    const el = scrollRef.current;
    if (!el) {
      return;
    }
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setPinnedState(atBottom);
  };

  const executeStream = async (params: {
    mode: 'guest' | 'owner';
    text: string;
    attachments: MediaAssetView[];
    appendUser: boolean;
    request: (handlers: ChatStreamHandlers, signal: AbortSignal) => Promise<void>;
  }): Promise<void> => {
    const now = Date.now();
    const assistantId = `local-assistant-${crypto.randomUUID()}`;
    const userParts = buildOptimisticParts(params.text, params.attachments);

    if (params.appendUser) {
      addMessage({
        id: `local-user-${crypto.randomUUID()}`,
        role: 'user',
        status: 'completed',
        text: params.text || '（附件）',
        contentParts: userParts,
        attachments: params.attachments,
        createdAt: now,
        sentAt: now,
      });
    }
    addMessage({
      id: assistantId,
      role: 'assistant',
      status: 'streaming',
      text: '',
      contentParts: [],
      attachments: [],
      createdAt: now + 1,
      sentAt: null,
      repliedAt: null,
    });

    setStreaming(true);
    setStreamingMessageId(assistantId);
    reset('');
    setPinnedState(true);

    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = '';
    let settled = false;

    const finalize = (status: ChatMessageStatus, errorMessage?: string): void => {
      if (settled) {
        return;
      }
      settled = true;
      flush();
      updateMessage(assistantId, {
        status,
        text: accumulated,
        contentParts: accumulated ? [{ type: 'text', text: accumulated }] : [],
        error: errorMessage ?? null,
        toolStatus: null,
        repliedAt: Date.now(),
      });
      setStreaming(false);
      setStreamingMessageId(null);
      abortRef.current = null;
      setPinnedState(true);
      if (params.mode === 'guest') {
        void saveGuestMessages(useChatStore.getState().messages);
      } else {
        void refreshConversations();
      }
    };

    try {
      await params.request(
        {
          onMeta: (meta: ChatMetaEvent) => {
            if (params.mode === 'owner' && meta.conversationId) {
              setConversationId(meta.conversationId);
            }
          },
          onDelta: (delta: string) => {
            accumulated += delta;
            push(delta);
          },
          onDone: () => {
            finish(() => finalize('completed'));
          },
          onError: (event) => {
            finalize('failed', event.message);
          },
          onTool: (event) => {
            if (event.status === 'start') {
              const detail = event.detail?.trim();
              const label =
                event.name === 'web_search'
                  ? '正在联网搜索'
                  : event.name === 'fetch_url'
                    ? '正在读取网页'
                    : '正在调用工具';
              updateMessage(assistantId, {
                toolStatus: detail ? `${label}：${detail}` : label,
              });
            } else {
              updateMessage(assistantId, { toolStatus: null });
            }
          },
        },
        controller.signal
      );
    } catch (error) {
      if (controller.signal.aborted) {
        finalize('aborted');
      } else {
        if (params.mode === 'owner' && error instanceof AiApiError && error.status === 401) {
          setGuest();
          resetChat();
          setConversations([]);
        }
        finalize('failed', error instanceof AiApiError ? error.message : '回复失败，请稍后重试');
      }
    }
  };

  const handleSend = async (text: string, attachments: MediaAssetView[]): Promise<void> => {
    if (useAuthStore.getState().status === 'owner') {
      const clientMessageId = crypto.randomUUID();
      await executeStream({
        mode: 'owner',
        text,
        attachments,
        appendUser: true,
        request: (handlers, signal) =>
          streamOwnerChat(
            {
              conversationId: useChatStore.getState().conversationId ?? undefined,
              clientMessageId,
              text: text || undefined,
              attachmentIds: attachments.map((asset) => asset.id),
            },
            handlers,
            signal
          ),
      });
      return;
    }

    const history = buildGuestHistory(useChatStore.getState().messages);
    await executeStream({
      mode: 'guest',
      text,
      attachments: [],
      appendUser: true,
      request: (handlers, signal) => streamGuestChat({ message: text, history }, handlers, signal),
    });
  };

  const handleRetry = (message: UiMessage): void => {
    if (streaming) {
      return;
    }
    const index = useChatStore.getState().messages.findIndex((item) => item.id === message.id);
    const previousUser = [...useChatStore.getState().messages]
      .slice(0, index)
      .reverse()
      .find((item) => item.role === 'user');
    if (!previousUser) {
      return;
    }
    removeMessage(message.id);
    const retryText = previousUser.text === '（附件）' ? '请继续' : previousUser.text;
    if (useAuthStore.getState().status === 'owner') {
      const clientMessageId = crypto.randomUUID();
      void executeStream({
        mode: 'owner',
        text: retryText,
        attachments: [],
        appendUser: false,
        request: (handlers, signal) =>
          streamOwnerChat(
            {
              conversationId: useChatStore.getState().conversationId ?? undefined,
              clientMessageId,
              text: retryText,
            },
            handlers,
            signal
          ),
      });
      return;
    }
    const history = buildGuestHistory(useChatStore.getState().messages);
    void executeStream({
      mode: 'guest',
      text: retryText,
      attachments: [],
      appendUser: false,
      request: (handlers, signal) =>
        streamGuestChat({ message: retryText, history }, handlers, signal),
    });
  };

  const handleSelectConversation = async (id: string): Promise<void> => {
    if (streaming) {
      return;
    }
    try {
      await loadConversationById(id);
      if (window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    } catch (error) {
      if (error instanceof AiApiError && error.status === 401) {
        setGuest();
      }
    }
  };

  const handleNewConversation = async (): Promise<void> => {
    if (streaming) {
      return;
    }
    abortRef.current?.abort();
    resetChat();
    reset('');
    flush();
    setStreamingMessageId(null);
    setPinnedState(true);
    if (useAuthStore.getState().status === 'guest') {
      await clearGuestMessages();
    }
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  const handleLogout = async (): Promise<void> => {
    if (streaming) {
      abortRef.current?.abort();
    }
    try {
      await aiApi.logout();
    } catch {
      // 退出接口失败时仍清理本地登录态
    }
    setGuest();
    resetChat();
    setConversations([]);
    reset('');
    setStreamingMessageId(null);
  };

  const handleLoginSuccess = (loggedIn: OwnerAccountView): void => {
    setLoginOpen(false);
    setOwner(loggedIn);
  };

  const handleWelcomePick = (question: string): void => {
    if (streaming || authStatus === 'checking') {
      return;
    }
    void handleSend(question, []);
  };

  return (
    <div className="chat-page">
      <div className="chat-bg" aria-hidden />
      <header className="chat-topbar">
        <div className="chat-topbar-inner">
          <div className="chat-brand">
            {isOwner && (
              <button
                type="button"
                className="chat-icon-btn chat-sidebar-toggle"
                onClick={() => setSidebarOpen((open) => !open)}
                aria-label={sidebarOpen ? '收起会话历史' : '展开会话历史'}
                aria-expanded={sidebarOpen}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M4 7h16M4 12h16M4 17h10" />
                </svg>
              </button>
            )}
            <span className="chat-brand-orb" aria-hidden>
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2.6l2.5 6.5 6.5 2.4-6.5 2.4L12 20.4l-2.5-6.5L3 11.5l6.5-2.4L12 2.6z"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <div className="chat-brand-text">
              <strong>陈星星 · AI 分身</strong>
              <span className={`chat-mode-badge ${isOwner ? 'is-owner' : 'is-guest'}`}>
                {authStatus === 'checking' ? '确认登录态' : isOwner ? '本人模式' : '游客模式'}
              </span>
            </div>
          </div>

          <div className="chat-topbar-actions">
            <button
              type="button"
              className="chat-ghost-btn chat-new-header"
              onClick={() => void handleNewConversation()}
              disabled={streaming || authStatus === 'checking'}
            >
              新对话
            </button>
            <button type="button" className="chat-ghost-btn" onClick={() => navigate('/profile')}>
              个人简介
            </button>
            {isOwner ? (
              <div className="chat-owner-chip">
                <span className="chat-owner-name">
                  {formatOwnerGivenName(account?.displayName)}
                </span>
                <button
                  type="button"
                  className="chat-logout-btn"
                  onClick={() => void handleLogout()}
                  aria-label="退出登录"
                >
                  退出
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="chat-login-btn"
                onClick={() => setLoginOpen(true)}
                disabled={authStatus === 'checking'}
              >
                本人登录
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="chat-shell">
        {isOwner && (
          <ConversationSidebar
            open={sidebarOpen}
            conversations={conversations}
            activeId={conversationId}
            loading={loadingConversations}
            onSelect={(id) => void handleSelectConversation(id)}
            onNew={() => void handleNewConversation()}
            onClose={() => setSidebarOpen(false)}
          />
        )}

        <main className="chat-main">
          <div className="chat-scroll" ref={scrollRef} onScroll={handleScroll}>
            <div className="chat-scroll-inner">
              {messages.length === 0 ? (
                <WelcomeState
                  mode={isOwner ? 'owner' : 'guest'}
                  accountName={account?.displayName}
                  onPick={handleWelcomePick}
                />
              ) : (
                <MessageList
                  messages={messages}
                  streamingMessageId={streamingMessageId}
                  streamingDisplayed={displayed}
                  onRetry={handleRetry}
                />
              )}
            </div>
          </div>

          {!pinned && messages.length > 0 && (
            <button
              type="button"
              className="chat-scroll-bottom"
              onClick={() => {
                setPinnedState(true);
                scrollToBottom(true);
              }}
            >
              回到底部
            </button>
          )}

          <Composer
            mode={isOwner ? 'owner' : 'guest'}
            streaming={streaming}
            disabled={authStatus === 'checking'}
            onSend={handleSend}
          />
        </main>
      </div>

      {loginOpen && (
        <LoginModal open onClose={() => setLoginOpen(false)} onSuccess={handleLoginSuccess} />
      )}
    </div>
  );
};

export default ChatPage;
