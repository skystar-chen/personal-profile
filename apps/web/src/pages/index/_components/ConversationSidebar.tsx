import dayjs from 'dayjs';

import type { ConversationSummary } from '@personal-profile/shared';

interface ConversationSidebarProps {
  open: boolean;
  conversations: ConversationSummary[];
  activeId: string | null;
  loading: boolean;
  onSelect: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
}

function formatTime(timestamp: number): string {
  const value = dayjs(timestamp);
  if (value.isSame(dayjs(), 'day')) {
    return value.format('HH:mm');
  }
  return value.format('MM-DD HH:mm');
}

/** 本人会话历史侧栏：桌面端固定列，移动端抽屉；按最近更新时间倒序 */
const ConversationSidebar = ({
  open,
  conversations,
  activeId,
  loading,
  onSelect,
  onNew,
  onClose,
}: ConversationSidebarProps) => {
  return (
    <>
      {open && (
        <button
          type="button"
          className="chat-sidebar-scrim"
          aria-label="关闭会话历史"
          onClick={onClose}
        />
      )}
      <aside className={`chat-sidebar${open ? ' is-open' : ''}`} aria-label="会话历史">
        <div className="chat-sidebar-head">
          <span className="chat-sidebar-title">对话记录</span>
          <button
            type="button"
            className="chat-icon-btn chat-sidebar-close"
            onClick={onClose}
            aria-label="收起会话历史"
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
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
        </div>

        <button type="button" className="chat-new-btn" onClick={onNew}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          新对话
        </button>

        <div className="chat-conversation-list">
          {loading && <p className="chat-sidebar-empty">正在加载对话记录…</p>}
          {!loading && conversations.length === 0 && (
            <p className="chat-sidebar-empty">还没有历史对话，发送第一条消息开始记录吧。</p>
          )}
          {!loading &&
            conversations.map((conversation) => (
              <button
                key={conversation.id}
                type="button"
                className={`chat-conversation-item${
                  conversation.id === activeId ? ' is-active' : ''
                }`}
                onClick={() => onSelect(conversation.id)}
              >
                <span className="chat-conversation-title">{conversation.title}</span>
                <span className="chat-conversation-meta">
                  {formatTime(conversation.lastMessageAt)} · {conversation.messageCount} 条
                </span>
              </button>
            ))}
        </div>
      </aside>
    </>
  );
};

export default ConversationSidebar;
