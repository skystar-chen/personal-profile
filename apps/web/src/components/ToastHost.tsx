import { createPortal } from 'react-dom';

import { useToastStore, type ToastKind } from './toast';

import type { ReactNode } from 'react';

import './Toast.css';

function renderIcon(kind: ToastKind): ReactNode {
  if (kind === 'error') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5v5.5M12 16.2v.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'success') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M8.2 12.3l2.6 2.6 5-5.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 10.6V16M12 7.6v.3" strokeLinecap="round" />
    </svg>
  );
}

/** 全局轻提示容器：挂在 App 根部，通过 Portal 渲染到 body，位置固定不随页面滚动 */
const ToastHost = () => {
  const toasts = useToastStore((state) => state.toasts);
  if (toasts.length === 0) {
    return null;
  }
  return createPortal(
    <div className="ui-toast-host" aria-live="polite">
      {toasts.map((item) => (
        <div
          key={item.id}
          className={`ui-toast is-${item.kind}`}
          role={item.kind === 'error' ? 'alert' : 'status'}
        >
          <span className="ui-toast-icon" aria-hidden>
            {renderIcon(item.kind)}
          </span>
          <span className="ui-toast-text">{item.message}</span>
        </div>
      ))}
    </div>,
    document.body
  );
};

export default ToastHost;
