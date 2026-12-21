import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';

/** 导航锚点定义：与页面各区块 id 一一对应 */
const NAV_ITEMS = [
  { id: 'hero', label: '首页' },
  { id: 'basic-info', label: '基本信息' },
  { id: 'skills', label: '技能' },
  { id: 'experience', label: '经验' },
  { id: 'projects', label: '项目' },
  { id: 'education', label: '教育' },
  { id: 'about', label: '关于我' },
];

/** 移动端菜单面板 id（供菜单按钮 aria-controls 关联） */
const MOBILE_MENU_ID = 'mobile-menu';

/** 移动端菜单项容器变体：展开时自上而下依次浮现 */
const menuListVariants = {
  closed: { transition: { staggerChildren: 0.03, staggerDirection: -1 } },
  open: { transition: { staggerChildren: 0.045, delayChildren: 0.06 } },
};

/** 移动端菜单项变体：左滑淡入 */
const menuItemVariants = {
  closed: { opacity: 0, x: -14 },
  open: { opacity: 1, x: 0, transition: { duration: 0.26, ease: 'easeOut' as const } },
};

/**
 * 顶部导航（spec：顶部导航与锚点滚动）：
 * - 点击平滑滚动到对应区块
 * - 滚动过程高亮当前区块
 * - 移动端收纳为可展开菜单（三线汉堡 ↔ 叉号形变按钮 + 悬浮玻璃卡片面板）
 */
const Header = () => {
  const [activeId, setActiveId] = useState('hero');
  const [menuOpen, setMenuOpen] = useState(false);

  // 滚动高亮：监听滚动，取当前视口顶部最近的区块（setState 在事件回调中调用，非 effect 同步路径）
  useEffect(() => {
    const onScroll = () => {
      const offset = 120; // 导航高度 + 余量
      let current = NAV_ITEMS[0]!.id;
      for (const item of NAV_ITEMS) {
        const el = document.getElementById(item.id);
        if (el && el.getBoundingClientRect().top <= offset) {
          current = item.id;
        }
      }
      setActiveId(current);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // 菜单展开时：Escape 关闭；视口切到桌面端断点（≥768px）自动收起，避免菜单状态残留
  useEffect(() => {
    if (!menuOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    const desktopQuery = window.matchMedia('(min-width: 768px)');
    const onBreakpointChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMenuOpen(false);
    };

    window.addEventListener('keydown', onKeyDown);
    desktopQuery.addEventListener('change', onBreakpointChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      desktopQuery.removeEventListener('change', onBreakpointChange);
    };
  }, [menuOpen]);

  const scrollTo = (id: string) => {
    setMenuOpen(false);
    if (id === 'hero') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const target = document.getElementById(id);
    if (!target) return;

    // 用 offsetTop 链累加计算文档坐标（不受区块进场动画 transform/scale 影响，避免
    // scrollIntoView 读到缩放/倾斜中的瞬时位置而落点偏移），再让出顶栏高度与留白。
    // 顶栏高度取固定值（移动端 h-14=56px，≥640px h-16=64px），不读 header 实际高度——
    // 菜单展开/收起过渡期间 header 还包含菜单面板，会读到偏大的高度。
    let top = 0;
    let node: HTMLElement | null = target;
    while (node) {
      top += node.offsetTop;
      node = node.offsetParent as HTMLElement | null;
    }
    const barHeight = window.matchMedia('(min-width: 640px)').matches ? 64 : 56;
    window.scrollTo({ top: Math.max(0, top - barHeight - 16), behavior: 'smooth' });
  };

  return (
    <>
      {/* 移动端菜单遮罩：点击空白区域收起菜单 */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            key="menu-scrim"
            aria-hidden
            className="fixed inset-0 z-40 md:hidden"
            style={{
              background:
                'radial-gradient(ellipse at 50% 0%, rgba(14, 58, 84, 0.14) 0%, rgba(14, 58, 84, 0.34) 100%)',
              backdropFilter: 'blur(2px)',
              WebkitBackdropFilter: 'blur(2px)',
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onClick={() => setMenuOpen(false)}
          />
        )}
      </AnimatePresence>

      <header className="fixed top-0 left-0 right-0 z-50">
        <div className="relative">
          {/* 顶栏玻璃底：不再使用硬边框与整条底色，而是「纵向蒙版渐隐」的毛玻璃层——
              上半保持可读的磨砂白，下缘平滑溶解为透明，与内容区自然融合、无硬切换边界 */}
          <span
            aria-hidden
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(180deg, rgba(255, 255, 255, 0.78) 0%, rgba(240, 248, 255, 0.62) 55%, rgba(240, 248, 255, 0.42) 100%)',
              backdropFilter: 'blur(14px) saturate(1.15)',
              WebkitBackdropFilter: 'blur(14px) saturate(1.15)',
              // 玻璃层下缘始终渐隐为透明（菜单展开时同样保持，避免出现一条硬边色带）
              maskImage:
                'linear-gradient(180deg, #000 0%, #000 58%, rgba(0, 0, 0, 0.6) 82%, transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(180deg, #000 0%, #000 58%, rgba(0, 0, 0, 0.6) 82%, transparent 100%)',
            }}
          />
          <div className="container relative flex-between h-14 sm:h-16">
            <button
              onClick={() => scrollTo('hero')}
              className="btn-brand cursor-pointer"
              aria-label="回到顶部"
            >
              {/* 星芒点缀：渐变描边线性图标 */}
              <svg className="btn-brand-spark" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"
                  stroke="url(#spark-grad)"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <defs>
                  <linearGradient
                    id="spark-grad"
                    x1="4"
                    y1="3"
                    x2="20"
                    y2="19"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0" stopColor="#41d8ff" />
                    <stop offset="1" stopColor="#0b6aa1" />
                  </linearGradient>
                </defs>
              </svg>
              <span className="btn-brand-name">陈星星</span>
              <span className="btn-brand-role hidden sm:inline text-sm font-normal ml-2">
                · 个人简介
              </span>
            </button>

            {/* 桌面端导航 */}
            <nav className="hidden md:flex items-center gap-1.5">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  onClick={() => scrollTo(item.id)}
                  className={`btn-glass-nav ${activeId === item.id ? 'is-active' : ''}`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            {/* 移动端菜单按钮：玻璃圆钮 + 三线汉堡与叉号的弹性形变 */}
            <motion.button
              type="button"
              className={`btn-menu md:hidden${menuOpen ? ' is-open' : ''}`}
              onClick={() => setMenuOpen((open) => !open)}
              aria-label={menuOpen ? '关闭菜单' : '打开菜单'}
              aria-expanded={menuOpen}
              aria-controls={MOBILE_MENU_ID}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22 }}
            >
              <span className="btn-menu-icon" aria-hidden>
                <motion.span
                  className="btn-menu-line"
                  animate={menuOpen ? { y: 7, rotate: 45 } : { y: 0, rotate: 0 }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                />
                <motion.span
                  className="btn-menu-line is-mid"
                  animate={menuOpen ? { opacity: 0, scaleX: 0.2 } : { opacity: 1, scaleX: 1 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                />
                <motion.span
                  className="btn-menu-line"
                  animate={menuOpen ? { y: -7, rotate: -45 } : { y: 0, rotate: 0 }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                />
              </span>
            </motion.button>
          </div>
        </div>

        {/* 移动端菜单列表：悬浮玻璃卡片。
            高度过渡用 CSS grid-template-rows 0fr→1fr 实现，不用 framer-motion 的 height:auto——
            framer 测量 height 时会记录并回滚 window.scrollTo(0, suspendedScrollY)，
            会把菜单项点击触发的 scrollIntoView 平滑滚动直接顶回顶部（导致「点了没反应」） */}
        <div
          id={MOBILE_MENU_ID}
          className={`mobile-menu-shell md:hidden${menuOpen ? ' is-open' : ''}`}
          aria-hidden={!menuOpen}
          inert={!menuOpen}
        >
          <div className="overflow-hidden">
            <div className="px-3 pt-1.5 pb-3 sm:px-4">
              <motion.nav
                aria-label="移动端导航"
                className="mobile-menu-panel"
                variants={menuListVariants}
                initial="closed"
                animate={menuOpen ? 'open' : 'closed'}
              >
                <p className="mobile-menu-caption">
                  <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path
                      d="M12 3l2 5.6L19.5 10 14 12l-2 5.6L10 12 4.5 10 10 8.6z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                  </svg>
                  页面导航
                </p>
                {NAV_ITEMS.map((item) => (
                  <motion.button
                    key={item.id}
                    type="button"
                    variants={menuItemVariants}
                    onClick={() => scrollTo(item.id)}
                    className={`mobile-menu-item${activeId === item.id ? ' is-active' : ''}`}
                    aria-current={activeId === item.id ? 'true' : undefined}
                  >
                    <span className="mobile-menu-dot" aria-hidden />
                    <span>{item.label}</span>
                    <svg className="mobile-menu-arrow" viewBox="0 0 24 24" fill="none" aria-hidden>
                      <path
                        d="M9 6l6 6-6 6"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </motion.button>
                ))}
              </motion.nav>
            </div>
          </div>
        </div>
      </header>
    </>
  );
};

export default Header;
