import { useEffect } from 'react';

/**
 * 将可视视口高度同步到 CSS 变量 --chat-viewport-height。
 *
 * 移动端浏览器地址栏伸缩、软键盘弹出与部分 WebView 对 100dvh 的计算偏差，
 * 会让固定高度的对话页超出可视区域，导致底部输入区被推到屏幕外。
 * visualViewport 在浏览器页面缩放（zoom != 100%）下可能返回未按缩放折算的高度，
 * 因此取 window.innerHeight 与 visualViewport.height 的较小值：既能在软键盘弹出时
 * 跟随缩小，也不会在缩放场景下把页面撑得比可视区域更高。
 */
export function useViewportHeight(): void {
  useEffect(() => {
    const root = document.documentElement;

    const update = (): void => {
      const layoutHeight = window.innerHeight;
      const visualHeight = window.visualViewport?.height ?? layoutHeight;
      const candidates = [layoutHeight, visualHeight].filter((value) => value > 0);
      if (candidates.length === 0) {
        return;
      }
      const height = Math.min(...candidates);
      root.style.setProperty('--chat-viewport-height', `${Math.round(height)}px`);
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
      root.style.removeProperty('--chat-viewport-height');
    };
  }, []);
}

export default useViewportHeight;
