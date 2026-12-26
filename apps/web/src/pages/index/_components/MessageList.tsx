import dayjs from 'dayjs';

import RichContent from './RichContent';

import type { UiMessage } from '@/store/chat-store';

interface MessageListProps {
  messages: UiMessage[];
  streamingMessageId: string | null;
  streamingDisplayed: string;
  onRetry?: (message: UiMessage) => void;
}

/** 查找指定助手消息之前最近一条用户消息的发送时间，用于计算回复用时 */
function findPreviousUserSentAt(messages: UiMessage[], index: number): number | null {
  for (let i = index - 1; i >= 0; i -= 1) {
    const item = messages[i];
    if (item?.role === 'user') {
      return item.sentAt ?? item.createdAt;
    }
  }
  return null;
}

function formatTime(timestamp: number): string {
  const value = dayjs(timestamp);
  return value.isSame(dayjs(), 'day') ? value.format('HH:mm') : value.format('MM-DD HH:mm');
}

/** 格式化回复用时：1 秒内显示毫秒，10 秒内保留一位小数，更长显示整秒或分秒 */
function formatReplyDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return '';
  }
  if (durationMs < 1000) {
    return `${Math.max(1, Math.round(durationMs))} 毫秒`;
  }
  const seconds = durationMs / 1000;
  if (seconds < 10) {
    return `${seconds.toFixed(1)} 秒`;
  }
  if (seconds < 60) {
    return `${Math.round(seconds)} 秒`;
  }
  const totalSeconds = Math.round(seconds);
  const minutes = Math.floor(totalSeconds / 60);
  const remainSeconds = totalSeconds % 60;
  return remainSeconds > 0 ? `${minutes} 分 ${remainSeconds} 秒` : `${minutes} 分`;
}

function SparkAvatar() {
  return (
    <span className="chat-avatar chat-avatar-ai" aria-hidden>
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
  );
}

function UserAvatar() {
  return (
    <span className="chat-avatar chat-avatar-user" aria-hidden>
      <svg viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="8.5" r="3.5" stroke="currentColor" strokeWidth="1.7" />
        <path
          d="M5 20c.7-3.4 3.6-5.5 7-5.5s6.3 2.1 7 5.5"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

/** 消息列表：AI 与用户气泡、思考动效、失败重试与富内容 */
const MessageList = ({
  messages,
  streamingMessageId,
  streamingDisplayed,
  onRetry,
}: MessageListProps) => {
  return (
    <div className="chat-message-list" aria-live="polite">
      {messages.map((message, index) => {
        const isStreaming = message.id === streamingMessageId && message.status === 'streaming';
        const isAssistant = message.role === 'assistant';
        const previousUserSentAt = isAssistant ? findPreviousUserSentAt(messages, index) : null;
        const displayedText = isStreaming ? streamingDisplayed : message.text;
        const effectiveParts =
          isStreaming && streamingDisplayed
            ? [{ type: 'text' as const, text: streamingDisplayed }]
            : message.contentParts;
        const toolStatus = isAssistant && isStreaming ? (message.toolStatus ?? null) : null;
        const hasVisibleContent = displayedText.length > 0 || effectiveParts.length > 0;
        const showThinking =
          isStreaming &&
          !toolStatus &&
          streamingDisplayed.length === 0 &&
          message.text.length === 0;
        // 失败 / 中止时若没有任何可展示内容，不渲染空气泡，仅展示错误行（或已停止提示）
        const hasContent =
          showThinking ||
          Boolean(toolStatus) ||
          isStreaming ||
          effectiveParts.length > 0 ||
          displayedText.trim().length > 0 ||
          message.text.trim().length > 0;
        const displayTime = isAssistant
          ? (message.repliedAt ?? message.createdAt)
          : (message.sentAt ?? message.createdAt);
        const replyDuration =
          isAssistant && typeof message.repliedAt === 'number' && previousUserSentAt !== null
            ? formatReplyDuration(message.repliedAt - previousUserSentAt)
            : '';

        return (
          <article
            key={message.id}
            className={`chat-message ${isAssistant ? 'is-assistant' : 'is-user'}${
              message.status === 'failed' ? ' is-failed' : ''
            }`}
          >
            {isAssistant && <SparkAvatar />}
            <div className="chat-message-body">
              {hasContent ? (
                <div className="chat-bubble">
                  {toolStatus && (
                    <div className="chat-tool-status" role="status">
                      <span className="chat-tool-status-dot" aria-hidden />
                      <span className="chat-tool-status-text">{toolStatus}</span>
                    </div>
                  )}
                  {showThinking ? (
                    <div className="chat-thinking" role="status" aria-label="AI 正在思考">
                      <span className="chat-thinking-dots" aria-hidden>
                        <i />
                        <i />
                        <i />
                      </span>
                      <span>正在思考</span>
                    </div>
                  ) : (
                    <>
                      {hasVisibleContent && (
                        <RichContent parts={effectiveParts} fallbackText={displayedText} />
                      )}
                    </>
                  )}
                  {message.status === 'aborted' && <p className="chat-message-note">已停止生成</p>}
                </div>
              ) : (
                message.status === 'aborted' && <p className="chat-message-note">已停止生成</p>
              )}
              {message.status === 'failed' && (
                <div className="chat-message-error" role="alert">
                  <span>{message.error ?? 'AI 回复暂时不可用'}</span>
                  {onRetry && (
                    <button
                      type="button"
                      onClick={() => onRetry(message)}
                      className="chat-retry-btn"
                    >
                      重试
                    </button>
                  )}
                </div>
              )}
              <div className="chat-message-meta">
                <span>{isAssistant ? 'AI 分身' : '我'}</span>
                <span>{formatTime(displayTime)}</span>
                {replyDuration && <span>用时 {replyDuration}</span>}
              </div>
            </div>
            {!isAssistant && <UserAvatar />}
          </article>
        );
      })}
    </div>
  );
};

export default MessageList;
