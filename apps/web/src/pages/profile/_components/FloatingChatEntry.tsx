import { useNavigate } from 'react-router-dom';

/** 个人简介页悬浮 AI 对话入口：桌面端胶囊、移动端圆形，点击返回进入前的对话页 */
const FloatingChatEntry = () => {
  const navigate = useNavigate();

  /** 有站内历史时回退（非 push），直接打开简介页时以替换方式进入对话页 */
  const handleOpenChat = () => {
    const historyState = window.history.state as { idx?: unknown } | null;
    const hasInAppHistory = typeof historyState?.idx === 'number' && historyState.idx > 0;
    if (hasInAppHistory) {
      navigate(-1);
      return;
    }
    navigate('/', { replace: true });
  };

  return (
    <button
      type="button"
      className="floating-ai"
      onClick={handleOpenChat}
      aria-label="打开 AI 对话"
    >
      <span className="floating-ai-spark" aria-hidden>
        <svg viewBox="0 0 24 24" fill="none">
          <path
            d="M12 2.6l2.5 6.5 6.5 2.4-6.5 2.4L12 20.4l-2.5-6.5L3 11.5l6.5-2.4L12 2.6z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
        <span className="floating-ai-dot" />
      </span>
      <span className="floating-ai-label">和 AI 聊聊</span>
    </button>
  );
};

export default FloatingChatEntry;
