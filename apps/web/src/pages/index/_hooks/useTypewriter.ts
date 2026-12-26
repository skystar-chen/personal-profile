import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 流式码字队列：SSE 增量只入缓冲区，rAF 按「基础速度 + 积压追赶」逐字揭示；
 * prefers-reduced-motion 时直接展示完整文本。finish 后等待队列清空再触发回调。
 */
export function useTypewriter(reduceMotion: boolean) {
  const [displayed, setDisplayed] = useState('');
  const targetRef = useRef('');
  const shownRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef(0);
  const onDrainedRef = useRef<(() => void) | null>(null);

  const cancelLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastTsRef.current = 0;
  }, []);

  const tick = useCallback(function step(timestamp: number): void {
    const target = targetRef.current;
    const backlog = target.length - shownRef.current;
    if (backlog <= 0) {
      rafRef.current = null;
      lastTsRef.current = 0;
      const drained = onDrainedRef.current;
      onDrainedRef.current = null;
      drained?.();
      return;
    }
    const deltaMs = lastTsRef.current ? Math.min(timestamp - lastTsRef.current, 64) : 16;
    lastTsRef.current = timestamp;
    const speed = 45 + Math.min(backlog, 800) * 0.85;
    const stepSize = Math.max(1, Math.floor((deltaMs / 1000) * speed));
    shownRef.current = Math.min(target.length, shownRef.current + stepSize);
    setDisplayed(target.slice(0, shownRef.current));
    rafRef.current = requestAnimationFrame(step);
  }, []);

  const ensureLoop = useCallback(() => {
    if (rafRef.current === null) {
      lastTsRef.current = 0;
      rafRef.current = requestAnimationFrame(tick);
    }
  }, [tick]);

  const reset = useCallback(
    (initial = '') => {
      cancelLoop();
      targetRef.current = initial;
      shownRef.current = initial.length;
      onDrainedRef.current = null;
      setDisplayed(initial);
    },
    [cancelLoop]
  );

  const push = useCallback(
    (delta: string) => {
      targetRef.current += delta;
      if (reduceMotion) {
        shownRef.current = targetRef.current.length;
        setDisplayed(targetRef.current);
        return;
      }
      ensureLoop();
    },
    [ensureLoop, reduceMotion]
  );

  /** 服务端完成：等待码字队列清空后回调；减弱动效或已追平时立即回调 */
  const finish = useCallback(
    (onDrained: () => void) => {
      if (reduceMotion || shownRef.current >= targetRef.current.length) {
        shownRef.current = targetRef.current.length;
        setDisplayed(targetRef.current);
        onDrained();
        return;
      }
      onDrainedRef.current = onDrained;
      ensureLoop();
    },
    [ensureLoop, reduceMotion]
  );

  /** 立即展示缓冲区全部内容并停止动画（用于错误、中止、切换会话） */
  const flush = useCallback(() => {
    cancelLoop();
    shownRef.current = targetRef.current.length;
    setDisplayed(targetRef.current);
    onDrainedRef.current = null;
  }, [cancelLoop]);

  useEffect(() => cancelLoop, [cancelLoop]);

  return { displayed, reset, push, finish, flush };
}
