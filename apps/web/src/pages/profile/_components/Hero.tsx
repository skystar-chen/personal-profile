import { motion } from 'framer-motion';

import type { BasicInfo, JobIntention } from '@personal-profile/shared';

/**
 * Hero 首屏（spec：Hero 首屏）：
 * 姓名、求职意向、一句话概括、核心速览（工作年限/城市/联系方式入口）+ 首屏加载过渡动画。
 * 视觉：渐变强调词、姓名渐变文字、玻璃速览卡片、渐变 CTA 主按钮。
 */

/** 背景星芒粒子配置：位置/字号/动画周期/相位错开，形成自然漂浮感 */
const STARS = [
  { left: '12%', top: '18%', size: '14px', duration: 6.5, delay: 0 },
  { left: '22%', top: '62%', size: '10px', duration: 7.5, delay: 1.2 },
  { left: '32%', top: '30%', size: '8px', duration: 5.8, delay: 2.1 },
  { left: '68%', top: '22%', size: '12px', duration: 7.2, delay: 0.6 },
  { left: '78%', top: '56%', size: '9px', duration: 6.2, delay: 1.8 },
  { left: '88%', top: '34%', size: '14px', duration: 8, delay: 2.8 },
  { left: '56%', top: '74%', size: '8px', duration: 6.8, delay: 0.9 },
  { left: '42%', top: '12%', size: '10px', duration: 7.8, delay: 3.2 },
] as const;
export function Hero({
  basicInfo,
  jobIntention,
}: {
  basicInfo: BasicInfo;
  jobIntention: JobIntention;
}) {
  // 滚动定位：直接落到「基本信息」中的「联系方式」分组。
  // 用 offsetTop 链累加计算文档坐标（不受进场动画 transform/scale 影响，避免 scrollIntoView
  // 读到缩放中的瞬时位置而偏移），再让出固定顶栏高度与少量留白。
  const scrollToContact = () => {
    const target = document.getElementById('contact-info');
    if (!target) return;
    const headerHeight = document.querySelector('header')?.getBoundingClientRect().height ?? 64;
    let top = 0;
    let node: HTMLElement | null = target;
    while (node) {
      top += node.offsetTop;
      node = node.offsetParent as HTMLElement | null;
    }
    window.scrollTo({ top: Math.max(0, top - headerHeight - 24), behavior: 'smooth' });
  };

  // 出生年份：来自接口 birthYear 字段
  const birthYear = basicInfo.birthYear;

  const container = {
    hidden: {},
    show: { transition: { staggerChildren: 0.12, delayChildren: 0.1 } },
  };
  const item = {
    hidden: { opacity: 0, y: 24 },
    show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: 'easeOut' as const } },
  };

  return (
    <section
      id="hero"
      className="relative overflow-x-clip pt-28 sm:pt-32 pb-20 sm:pb-28"
      style={{
        // 单一 180° 垂直渐变：多段平滑过渡（加密中间色标削弱线性色带），
        // 末段渐隐到全透明，让页面级环境光自然透出，与下方区块无缝衔接
        background: [
          'linear-gradient(180deg, var(--sky-50) 0%, #e6f4ff 18%, var(--sky-100) 36%, #c9ebff 52%, var(--sky-200) 66%, rgba(181, 227, 255, 0.55) 82%, rgba(247, 251, 255, 0) 100%)',
        ].join(', '),
      }}
    >
      {/* 装饰性背景光斑：径向渐变软边（边缘自然消散，避免被区块边界裁出硬弧线），
          配合位移 + 缩放呼吸形成持续的漂浮动画 */}
      <motion.div
        aria-hidden
        className="absolute -top-24 -right-24 w-72 h-72 sm:w-96 sm:h-96 rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, 0.72) 38%, rgba(255, 255, 255, 0.28) 62%, rgba(255, 255, 255, 0) 78%)',
        }}
        animate={{ x: [0, -16, 0], y: [0, 20, 0], scale: [1, 1.07, 1] }}
        transition={{ repeat: Infinity, duration: 9, ease: 'easeInOut' }}
      />
      <motion.div
        aria-hidden
        className="absolute -bottom-24 -left-16 w-64 h-64 sm:w-80 sm:h-80 rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(255, 255, 255, 0.92) 0%, rgba(255, 255, 255, 0.68) 38%, rgba(255, 255, 255, 0.26) 62%, rgba(255, 255, 255, 0) 78%)',
        }}
        animate={{ x: [0, 16, 0], y: [0, -20, 0], scale: [1, 1.07, 1] }}
        transition={{ repeat: Infinity, duration: 11, ease: 'easeInOut' }}
      />
      {/* 天蓝柔光斑：中景漂浮，给渐变背景增加层次与动感 */}
      <motion.div
        aria-hidden
        className="absolute top-1/4 -left-28 w-56 h-56 sm:w-72 sm:h-72 rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(133, 211, 255, 0.55) 0%, rgba(133, 211, 255, 0.3) 42%, rgba(133, 211, 255, 0) 72%)',
        }}
        animate={{ x: [0, 24, 0], y: [0, -16, 0], scale: [1, 1.09, 1] }}
        transition={{ repeat: Infinity, duration: 13, ease: 'easeInOut' }}
      />
      {/* 网格纹理：低透明度天蓝点阵，增强质感 */}
      <div
        aria-hidden
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: 'radial-gradient(rgba(13, 132, 199, 0.10) 1px, transparent 1px)',
          backgroundSize: '26px 26px',
          maskImage: 'radial-gradient(ellipse 75% 65% at 50% 40%, black 30%, transparent 75%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 75% 65% at 50% 40%, black 30%, transparent 75%)',
        }}
      />

      {/* 背景漂浮的星芒粒子：极低透明度，缓慢升降 + 明暗呼吸 */}
      {STARS.map((star, index) => (
        <motion.span
          key={index}
          aria-hidden
          className="absolute pointer-events-none select-none"
          style={{
            left: star.left,
            top: star.top,
            fontSize: star.size,
            lineHeight: 1,
            color: 'rgba(255, 255, 255, 0.9)',
            textShadow: '0 0 8px rgba(133, 211, 255, 0.7)',
          }}
          animate={{ y: [0, -16, 0], opacity: [0.25, 0.85, 0.25], rotate: [0, 12, 0] }}
          transition={{
            repeat: Infinity,
            duration: star.duration,
            delay: star.delay,
            ease: 'easeInOut',
          }}
        >
          ✦
        </motion.span>
      ))}

      <motion.div
        className="container relative text-center flex flex-col items-center"
        variants={container}
        initial="hidden"
        animate="show"
      >
        {/* 求职意向玻璃胶囊 */}
        <motion.div
          variants={item}
          className="flex items-center gap-2.5 px-5 py-2 rounded-full mb-7 border"
          style={{
            background: 'rgba(255, 255, 255, 0.55)',
            borderColor: 'rgba(255, 255, 255, 0.6)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
          }}
        >
          <span className="relative flex h-2 w-2">
            {/* 呼吸光点 */}
            <motion.span
              className="absolute inline-flex h-full w-full rounded-full"
              style={{ background: 'var(--sky-400)' }}
              animate={{ scale: [1, 1.8], opacity: [0.7, 0] }}
              transition={{ repeat: Infinity, duration: 1.8, ease: 'easeOut' }}
            />
            <span
              className="relative inline-flex h-2 w-2 rounded-full"
              style={{ background: 'var(--sky-500)' }}
            />
          </span>
          <span className="text-sm font-medium" style={{ color: 'var(--sky-700)' }}>
            {jobIntention.position} · {jobIntention.city}
          </span>
        </motion.div>

        {/* 主标题：你好，我是 <渐变姓名> */}
        <motion.h1
          variants={item}
          className="text-5xl sm:text-6xl lg:text-7xl font-bold tracking-wide mb-6 leading-tight"
          style={{ color: 'var(--sky-900)' }}
        >
          你好，我是{' '}
          <span
            className="hero-name-gradient"
            style={{
              background:
                'linear-gradient(120deg, var(--sky-500) 0%, var(--sky-700) 45%, var(--sky-400) 80%)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              color: 'var(--sky-600)',
            }}
          >
            {basicInfo.name}
          </span>
        </motion.h1>

        {/* 一句话概括 */}
        <motion.p
          variants={item}
          className="max-w-2xl text-base sm:text-lg leading-relaxed mb-10"
          style={{ color: 'var(--color-text-sub)' }}
        >
          一名{' '}
          <span className="font-semibold" style={{ color: 'var(--sky-600)' }}>
            {basicInfo.workYears} 年
          </span>{' '}
          经验的前端开发工程师，热衷用技术打磨产品体验——从 PC
          端中后台到移动端、小程序，从数据可视化到工程化建设，都能独立高质量交付。
        </motion.p>

        {/* 核心速览：玻璃卡片与 CTA 同视觉语言 */}
        {/* 小屏换行时用等宽双列网格（两行卡片宽度一致），sm 起一行可容纳则恢复 flex 自适应居中 */}
        <motion.div
          variants={item}
          className="grid grid-cols-2 items-stretch gap-3.5 w-full max-w-sm sm:max-w-none sm:flex sm:flex-wrap sm:justify-center"
        >
          <QuickCard label="出生年份" value={birthYear} />
          <QuickCard label="坐标" value={basicInfo.address} />
          <QuickCard label="学历" value={basicInfo.education} />
          <QuickCard label="联系方式" value="与我取得联系" onClick={scrollToContact} />
        </motion.div>
      </motion.div>
    </section>
  );
}

/** 核心速览卡片：毛玻璃质感，hover 显露天蓝渐变描边；
 * 传 onClick 时作为可点击卡片：手型光标 + 更明显的悬停高亮（底色提亮、文字转天蓝、下划线滑出）+ 按压回弹 */
function QuickCard({
  label,
  value,
  onClick,
}: {
  label: string;
  value: string;
  onClick?: () => void;
}) {
  const clickable = Boolean(onClick);

  return (
    <motion.div
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      className={`group px-6 py-3 rounded-2xl border${
        clickable ? ' cursor-pointer select-none' : ''
      }`}
      style={{
        background: 'rgba(255, 255, 255, 0.55)',
        borderColor: 'rgba(255, 255, 255, 0.65)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
      }}
      onClick={onClick}
      onKeyDown={
        clickable
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
      whileHover={{
        scale: 1.05,
        y: -3,
        borderColor: clickable ? 'var(--sky-400)' : 'var(--sky-300)',
        backgroundColor: clickable ? 'rgba(255, 255, 255, 0.86)' : 'rgba(255, 255, 255, 0.6)',
        boxShadow: clickable
          ? '0 14px 30px rgba(30, 164, 232, 0.26)'
          : '0 10px 24px rgba(30, 164, 232, 0.16)',
      }}
      whileTap={clickable ? { scale: 0.96, y: 0 } : undefined}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
    >
      <p
        className={`text-xs mb-0.5 leading-4 transition-colors duration-200 ${
          clickable ? 'group-hover:text-[var(--sky-600)]' : ''
        }`}
        style={{ color: 'var(--color-text-sub)' }}
      >
        {label}
      </p>
      <p
        className="relative inline-block text-sm font-semibold leading-5"
        style={{
          background: 'linear-gradient(120deg, var(--sky-700), var(--sky-500))',
          WebkitBackgroundClip: 'text',
          backgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          color: 'var(--sky-800)',
        }}
      >
        {value}
        {/* 可点击卡片：hover 时底部下划线由左向右滑出，强化「可跳转」暗示 */}
        {clickable && (
          <span
            aria-hidden
            className="absolute left-0 -bottom-0.5 h-[1.5px] w-full origin-left scale-x-0 rounded-full transition-transform duration-300 group-hover:scale-x-100"
            style={{ background: 'linear-gradient(90deg, var(--sky-500), var(--sky-300))' }}
          />
        )}
      </p>
    </motion.div>
  );
}
