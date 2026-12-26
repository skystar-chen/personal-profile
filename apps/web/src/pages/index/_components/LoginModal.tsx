import { useEffect, useRef, useState, type FormEvent } from 'react';

import type { OwnerAccountView } from '@personal-profile/shared';

import { AiApiError, aiApi } from '@/api/ai-client';
import { prehashLoginPassword } from '@/utils/password';

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (account: OwnerAccountView) => void;
}

/** 本人登录弹窗：账号密码登录，错误展示服务端「账号或密码错误」 */
const LoginModal = ({ open, onClose, onSuccess }: LoginModalProps) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usernameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => usernameRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, submitting]);

  if (!open) {
    return null;
  }

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (submitting) {
      return;
    }
    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setError('请输入账号和密码');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const passwordDigest = await prehashLoginPassword(password);
      const result = await aiApi.login({ username: trimmedUsername, password: passwordDigest });
      onSuccess(result.account);
    } catch (loginError) {
      setError(loginError instanceof AiApiError ? loginError.message : '登录失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="chat-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        className="chat-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-modal-title"
      >
        <button
          type="button"
          className="chat-modal-close"
          onClick={onClose}
          disabled={submitting}
          aria-label="关闭登录弹窗"
        >
          ×
        </button>
        <div className="chat-modal-badge" aria-hidden>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="5" y="10.5" width="14" height="10" rx="3" />
            <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2.5" />
          </svg>
        </div>
        <h2 id="login-modal-title" className="chat-modal-title">
          本人登录
        </h2>
        <p className="chat-modal-subtitle">登录后可上传附件、记录会话并写入长期记忆</p>

        <form className="chat-login-form" onSubmit={(event) => void submit(event)}>
          <label className="chat-field">
            <span>账号</span>
            <input
              ref={usernameRef}
              type="text"
              value={username}
              autoComplete="username"
              placeholder="请输入账号"
              onChange={(event) => setUsername(event.target.value)}
              disabled={submitting}
            />
          </label>
          <label className="chat-field">
            <span>密码</span>
            <div className="chat-password-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                autoComplete="current-password"
                placeholder="请输入密码"
                onChange={(event) => setPassword(event.target.value)}
                disabled={submitting}
              />
              <button
                type="button"
                className="chat-password-toggle"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                tabIndex={-1}
              >
                {showPassword ? '隐藏' : '显示'}
              </button>
            </div>
          </label>

          {error && (
            <div className="chat-login-error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="chat-login-submit" disabled={submitting}>
            {submitting ? '登录中…' : '登录'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default LoginModal;
