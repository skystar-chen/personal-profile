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

/**
 * 顶部导航（spec：顶部导航与锚点滚动）：
 * - 点击平滑滚动到对应区块
 * - 滚动过程高亮当前区块
 * - 移动端收纳为可展开菜单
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

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    setMenuOpen(false);
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50">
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
          // 仅当移动端菜单收起时让玻璃层下缘渐隐；菜单展开时保持整块可读底
          maskImage: menuOpen
            ? undefined
            : 'linear-gradient(180deg, #000 0%, #000 58%, rgba(0, 0, 0, 0.6) 82%, transparent 100%)',
          WebkitMaskImage: menuOpen
            ? undefined
            : 'linear-gradient(180deg, #000 0%, #000 58%, rgba(0, 0, 0, 0.6) 82%, transparent 100%)',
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

        {/* 移动端菜单按钮 */}
        <button
          className="btn-glass-round md:hidden w-10 h-10 text-2xl leading-none"
          onClick={() => setMenuOpen((open) => !open)}
          aria-label={menuOpen ? '关闭菜单' : '打开菜单'}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={menuOpen ? 'close' : 'open'}
              initial={{ rotate: -90, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: 90, opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              {menuOpen ? '✕' : '☰'}
            </motion.span>
          </AnimatePresence>
        </button>
      </div>

      {/* 移动端菜单列表：玻璃面板 */}
      <AnimatePresence>
        {menuOpen && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="md:hidden overflow-hidden rounded-b-2xl"
            style={{
              background:
                'linear-gradient(180deg, rgba(255, 255, 255, 0.97) 0%, rgba(240, 248, 255, 0.94) 100%)',
              backdropFilter: 'blur(14px) saturate(1.15)',
              WebkitBackdropFilter: 'blur(14px) saturate(1.15)',
              boxShadow: '0 18px 32px -22px rgba(14, 88, 127, 0.35)',
            }}
          >
            <div className="container pt-3 pb-5 flex flex-col gap-1.5">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  onClick={() => scrollTo(item.id)}
                  className={`btn-glass-nav text-left ${activeId === item.id ? 'is-active' : ''}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
};

export default Header;
