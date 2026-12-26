import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import './Tooltip.css';

type TooltipPlacement = 'top' | 'bottom';
type TooltipAlign = 'start' | 'center' | 'end';

interface TooltipProps {
  /** 气泡文案；支持换行自动折行 */
  content: string;
  placement?: TooltipPlacement;
  align?: TooltipAlign;
  className?: string;
  children: ReactNode;
}

const VIEWPORT_MARGIN = 8;
const GAP = 10;

/**
 * 全局气泡提示：替代原生 title。
 * 通过 Portal 挂到 body 并使用 fixed 定位，避免被 overflow 容器裁剪；
 * hover 或键盘聚焦时淡入，自动贴边避让且空间不足时翻到另一侧。
 */
const Tooltip = ({
  content,
  placement = 'top',
  align = 'start',
  className,
  children,
}: TooltipProps) => {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const hasContent = content.trim().length > 0;

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    const bubble = bubbleRef.current;
    if (!anchor || !bubble) {
      return;
    }
    let rect = anchor.getBoundingClientRect();
    // 子元素为 position: fixed 时包裹层自身尺寸为 0，回退取子元素矩形
    const child = anchor.firstElementChild as HTMLElement | null;
    if (child && rect.width === 0 && rect.height === 0) {
      rect = child.getBoundingClientRect();
    }
    const bubbleWidth = bubble.offsetWidth;
    const bubbleHeight = bubble.offsetHeight;

    let left = rect.left;
    if (align === 'center') {
      left = rect.left + rect.width / 2 - bubbleWidth / 2;
    } else if (align === 'end') {
      left = rect.right - bubbleWidth;
    }
    const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - bubbleWidth - VIEWPORT_MARGIN);
    left = Math.min(Math.max(left, VIEWPORT_MARGIN), maxLeft);

    let top = placement === 'bottom' ? rect.bottom + GAP : rect.top - bubbleHeight - GAP;
    const maxTop = Math.max(VIEWPORT_MARGIN, window.innerHeight - bubbleHeight - VIEWPORT_MARGIN);
    if (top > maxTop || top < VIEWPORT_MARGIN) {
      const flipped = placement === 'bottom' ? rect.top - bubbleHeight - GAP : rect.bottom + GAP;
      if (flipped >= VIEWPORT_MARGIN && flipped <= maxTop) {
        top = flipped;
      }
    }
    top = Math.min(Math.max(top, VIEWPORT_MARGIN), maxTop);
    setPosition({ left, top });
  }, [align, placement]);

  useLayoutEffect(() => {
    if (open) {
      updatePosition();
    }
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handleReposition = (): void => updatePosition();
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const show = (): void => {
    if (!hasContent) {
      return;
    }
    setPosition(null);
    setOpen(true);
  };
  const hide = (): void => setOpen(false);

  const handleFocus = (event: FocusEvent<HTMLSpanElement>): void => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    show();
  };
  const handleBlur = (event: FocusEvent<HTMLSpanElement>): void => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    hide();
  };

  return (
    <span
      ref={anchorRef}
      className={className ? `ui-tooltip ${className}` : 'ui-tooltip'}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {children}
      {open &&
        createPortal(
          <div
            ref={bubbleRef}
            role="tooltip"
            className="ui-tooltip-bubble"
            style={
              position
                ? { left: position.left, top: position.top }
                : { left: 0, top: 0, visibility: 'hidden' }
            }
          >
            {content}
          </div>,
          document.body
        )}
    </span>
  );
};

export default Tooltip;
