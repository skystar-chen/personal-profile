const SUGGESTIONS = [
  '介绍一下你自己',
  '你的工作经历有哪些？',
  '你最擅长哪些技术？',
  '你平时有什么爱好？',
] as const;

interface WelcomeStateProps {
  mode: 'guest' | 'owner';
  accountName?: string;
  onPick: (question: string) => void;
}

/** 空状态：AI 分身欢迎区与 4 个建议问题 */
const WelcomeState = ({ mode, accountName, onPick }: WelcomeStateProps) => {
  return (
    <div className="chat-welcome">
      <div className="chat-orb" aria-hidden>
        <span className="chat-orb-ring" />
        <span className="chat-orb-core">
          <svg viewBox="0 0 24 24" fill="none">
            <path
              d="M12 2.6l2.5 6.5 6.5 2.4-6.5 2.4L12 20.4l-2.5-6.5L3 11.5l6.5-2.4L12 2.6z"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
        </span>
      </div>

      <h1 className="chat-welcome-title">
        {mode === 'owner' ? `${accountName ?? '陈星星'}，欢迎回来` : '你好，我是陈星星的 AI 分身'}
      </h1>
      <p className="chat-welcome-subtitle">
        {mode === 'owner'
          ? '把想法、经历、爱好与生活日志告诉我，我会把它们写进长期记忆，让更多人认识你。'
          : '我了解陈星星的简历、经历、技能与公开记忆，问我任何关于他的问题吧。'}
      </p>

      <div className="chat-suggestions" aria-label="建议问题">
        {SUGGESTIONS.map((question) => (
          <button
            key={question}
            type="button"
            className="chat-suggestion"
            onClick={() => onPick(question)}
          >
            <span className="chat-suggestion-spark" aria-hidden>
              ✦
            </span>
            {question}
          </button>
        ))}
      </div>

      <p className="chat-welcome-note">
        {mode === 'owner'
          ? '当前为本人模式：输入内容会先保存会话，再录入知识库；文字与媒体抽取内容默认对游客可见。'
          : '当前为游客模式：对话只保存在本机浏览器，不会录入知识库；只能聊与陈星星有关的内容。'}
      </p>
    </div>
  );
};

export default WelcomeState;
