import { motion, useReducedMotion } from 'framer-motion';

import type { RequestError, RequestErrorKind } from '@/api/request';

/**
 * 首屏状态页（加载过渡 / 请求失败）：
 * 与首页就绪态共用同一套天蓝环境光背景与星芒氛围，切换时无跳色；
 * 加载页以「旋转天蓝弧环 + 呼吸品牌星芒」呈现，错误页按错误类型区分图标与标题。
 */

/** 页面级天蓝环境光背景：与就绪态首页一致，保证状态切换时背景连续 */
const STATUS_BG = [
  'radial-gradient(ellipse 64% 34% at 12% 14%, rgba(181, 227, 255, 0.32) 0%, rgba(181, 227, 255, 0) 70%)',
  'radial-gradient(ellipse 54% 30% at 88% 34%, rgba(133, 211, 255, 0.20) 0%, rgba(133, 211, 255, 0) 72%)',
  'radial-gradient(ellipse 58% 32% at 18% 58%, rgba(181, 227, 255, 0.26) 0%, rgba(181, 227, 255, 0) 72%)',
  'radial-gradient(ellipse 52% 30% at 84% 82%, rgba(133, 211, 255, 0.18) 0%, rgba(133, 211, 255, 0) 72%)',
  'var(--color-bg-page)',
].join(', ');

/** 背景漂浮星芒：位置 / 字号 / 周期 / 相位错开，呼应全站星芒氛围 */
const STATUS_STARS = [
  { left: '10%', top: '18%', size: 12, duration: 6.4, delay: 0 },
  { left: '22%', top: '66%', size: 8, duration: 7.6, delay: 1.1 },
  { left: '34%', top: '30%', size: 7, duration: 5.8, delay: 2.2 },
  { left: '66%', top: '24%', size: 10, duration: 7.2, delay: 0.7 },
  { left: '78%', top: '60%', size: 7, duration: 6.6, delay: 1.8 },
  { left: '90%', top: '38%', size: 12, duration: 8, delay: 2.6 },
  { left: '54%', top: '76%', size: 7, duration: 6.9, delay: 0.9 },
] as const;

/** 品牌星芒标志（与顶栏 / favicon 同款渐变描边星芒） */
function SparkMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <defs>
        <linearGradient
          id="status-spark-grad"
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
      <path
        d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"
        stroke="url(#status-spark-grad)"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 背景星芒粒子层（极低透明度缓慢明暗漂浮；减弱动态效果时保持静态） */
function StatusStars() {
  const reduceMotion = useReducedMotion();

  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none">
      {STATUS_STARS.map((star, index) => (
        <motion.span
          key={index}
          className="absolute select-none"
          style={{
            left: star.left,
            top: star.top,
            fontSize: `${star.size}px`,
            lineHeight: 1,
            color: 'rgba(133, 211, 255, 0.6)',
            textShadow: '0 0 8px rgba(133, 211, 255, 0.45)',
          }}
          animate={reduceMotion ? { opacity: 0.35 } : { opacity: [0.2, 0.65, 0.2], y: [0, -10, 0] }}
          transition={
            reduceMotion
              ? undefined
              : { repeat: Infinity, duration: star.duration, delay: star.delay, ease: 'easeInOut' }
          }
        >
          ✦
        </motion.span>
      ))}
    </div>
  );
}

/** 加载文案末尾的三点跳动（与文字基线对齐） */
function LoadingDots() {
  const reduceMotion = useReducedMotion();

  return (
    <span aria-hidden className="inline-flex items-end gap-1 ml-1">
      {[0, 1, 2].map((index) => (
        <motion.span
          key={index}
          className="inline-block w-1 h-1 rounded-full mb-[0.22em]"
          style={{ background: 'var(--sky-500)' }}
          animate={reduceMotion ? { opacity: 0.55 } : { opacity: [0.2, 1, 0.2], y: [0, -2, 0] }}
          transition={
            reduceMotion
              ? undefined
              : { repeat: Infinity, duration: 1.2, delay: index * 0.18, ease: 'easeInOut' }
          }
        />
      ))}
    </span>
  );
}

/**
 * 加载场景主体：旋转天蓝弧环围绕呼吸的品牌星芒徽标，下方为文案 + 三点跳动 + 流光进度条。
 * 首屏加载（PageLoading）与路由懒加载兜底（RouteLoading）共用，保证两处过渡视觉一致。
 */
function LoadingScene({ label }: { label: string }) {
  const reduceMotion = useReducedMotion();

  return (
    <>
      <StatusStars />

      {/* 中央加载徽标：旋转弧环 + 柔光 + 呼吸星芒 */}
      <div className="relative flex-center w-32 h-32">
        <span
          aria-hidden
          className="absolute w-24 h-24 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(133, 211, 255, 0.42) 0%, rgba(133, 211, 255, 0) 70%)',
          }}
        />
        <span
          aria-hidden
          className="absolute w-28 h-28 rounded-full"
          style={{ border: '1px solid rgba(181, 227, 255, 0.55)' }}
        />
        <motion.span
          aria-hidden
          className="absolute w-28 h-28 rounded-full"
          style={{
            background:
              'conic-gradient(from 0deg, rgba(133, 211, 255, 0) 0deg, rgba(133, 211, 255, 0.12) 80deg, var(--sky-300) 220deg, var(--sky-600) 320deg, rgba(133, 211, 255, 0) 360deg)',
            WebkitMaskImage:
              'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))',
            maskImage:
              'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))',
          }}
          animate={reduceMotion ? undefined : { rotate: 360 }}
          transition={
            reduceMotion ? undefined : { repeat: Infinity, duration: 1.7, ease: 'linear' }
          }
        />
        <motion.div
          className="relative w-14 h-14 rounded-full flex-center"
          style={{
            background:
              'linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(220, 241, 255, 0.88) 100%)',
            border: '1px solid rgba(255, 255, 255, 0.95)',
            boxShadow:
              '0 10px 28px rgba(30, 164, 232, 0.2), inset 0 0 0 1px rgba(181, 227, 255, 0.4)',
          }}
          animate={reduceMotion ? undefined : { scale: [1, 1.07, 1] }}
          transition={
            reduceMotion ? undefined : { repeat: Infinity, duration: 2.2, ease: 'easeInOut' }
          }
        >
          <SparkMark className="w-7 h-7" />
        </motion.div>
      </div>

      <div className="relative flex flex-col items-center gap-3.5">
        <p
          className="flex items-center text-base font-medium tracking-wide"
          style={{ color: 'var(--sky-700)' }}
        >
          {label}
          <LoadingDots />
        </p>
        <span
          aria-hidden
          className="relative block w-44 h-1 rounded-full overflow-hidden"
          style={{ background: 'rgba(181, 227, 255, 0.4)' }}
        >
          {!reduceMotion && (
            <motion.span
              className="absolute inset-y-0 w-1/2 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, rgba(133, 211, 255, 0) 0%, var(--sky-500) 50%, rgba(133, 211, 255, 0) 100%)',
              }}
              animate={{ x: ['-110%', '220%'] }}
              transition={{ repeat: Infinity, duration: 1.3, ease: 'easeInOut' }}
            />
          )}
        </span>
        <span
          className="text-[11px] tracking-[0.32em]"
          style={{ color: 'rgba(11, 106, 161, 0.42)' }}
        >
          SPARK OF STARS
        </span>
      </div>
    </>
  );
}

/**
 * 首屏加载过渡（spec：数据加载与呈现 / 加载过渡）：
 * 整屏天蓝环境光背景上呈现加载场景，文案「正在加载个人简介」。
 */
export function PageLoading() {
  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-label="正在加载个人简介"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.2, ease: 'easeOut' } }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="relative min-h-screen overflow-hidden flex-center flex-col gap-7 px-6"
      style={{ background: STATUS_BG }}
    >
      <LoadingScene label="正在加载个人简介" />
    </motion.div>
  );
}

/**
 * 路由懒加载兜底（Suspense fallback）：
 * 与首屏加载共用同一套天蓝环境光与加载场景，文案改为「页面加载中」，避免页面切换时闪白。
 */
export function RouteLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="页面加载中"
      className="relative min-h-screen overflow-hidden flex-center flex-col gap-7 px-6"
      style={{ background: STATUS_BG }}
    >
      <LoadingScene label="页面加载中" />
    </div>
  );
}

/** 错误类型 → 标题 / 提示 / 图标 / 兜底徽标 */
type ErrorIconName = 'search' | 'client' | 'server' | 'timeout' | 'network';

interface ErrorMeta {
  title: string;
  hint: string;
  icon: ErrorIconName;
  badge: string;
}

const ERROR_META: Record<RequestErrorKind, ErrorMeta> = {
  'not-found': {
    title: '内容走丢了',
    hint: '没有找到对应的简历数据，可能已被移除',
    icon: 'search',
    badge: '资源不存在',
  },
  client: {
    title: '请求未能完成',
    hint: '请求参数似乎有问题，请稍后重试',
    icon: 'search',
    badge: '请求异常',
  },
  server: {
    title: '服务开小差了',
    hint: '稍等片刻再试试，或点击下方按钮重新加载',
    icon: 'server',
    badge: '服务异常',
  },
  timeout: {
    title: '响应超时',
    hint: '请求等待时间过长，稍后重试即可',
    icon: 'timeout',
    badge: '请求超时',
  },
  network: {
    title: '网络连接异常',
    hint: '暂时无法连接到服务器，请检查网络设置',
    icon: 'network',
    badge: '网络异常',
  },
};

/** 错误场景线性图标（24×24 视口，stroke 跟随 currentColor） */
function ErrorGlyph({ name, className }: { name: ErrorIconName; className?: string }) {
  const paths: Record<ErrorIconName, React.ReactNode> = {
    search: (
      <>
        <path d="M7 3.5h7l4 4V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z" />
        <path d="M14 3.5V8h4" />
        <path d="M9.6 12.2a2.4 2.4 0 1 1 3.6 2.1c-.7.4-1.2.9-1.2 1.7" />
        <circle cx="12" cy="18.4" r="0.6" fill="currentColor" stroke="none" />
      </>
    ),
    client: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v5" />
        <circle cx="12" cy="16.2" r="0.6" fill="currentColor" stroke="none" />
      </>
    ),
    server: (
      <>
        <rect x="3.5" y="4.5" width="17" height="6" rx="2" />
        <rect x="3.5" y="13.5" width="17" height="6" rx="2" />
        <path d="M7 7.5h.01M7 16.5h.01" />
        <path d="M14.5 7.5h3M14.5 16.5h3" />
      </>
    ),
    timeout: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 7.5V12l3 1.8" />
      </>
    ),
    network: (
      <>
        <path d="M7 18.5h9.2a3.8 3.8 0 0 0 .8-7.5A5.6 5.6 0 0 0 6.2 10 4.2 4.2 0 0 0 7 18.5z" />
        <path d="M4 4l16 16" />
      </>
    ),
  };

  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {paths[name]}
    </svg>
  );
}

/** 重试按钮内的刷新图标 */
function RefreshIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M20 11a8 8 0 1 0-2.3 6.1" />
      <path d="M20 5v6h-6" />
    </svg>
  );
}

/**
 * 请求失败错误态（spec：接口请求失败场景）：
 * 毛玻璃卡片 + 错误类型图标徽章 + 标题 / 统一文案 / 引导语 + 状态码徽标 + 重试按钮。
 */
export function PageError({ error, onRetry }: { error: RequestError; onRetry: () => void }) {
  const reduceMotion = useReducedMotion();
  const meta = ERROR_META[error.kind] ?? ERROR_META.network;
  const badgeText = error.status !== null ? `HTTP ${error.status}` : meta.badge;

  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.2, ease: 'easeOut' } }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="relative min-h-screen overflow-hidden flex-center px-5 py-16"
      style={{ background: STATUS_BG }}
    >
      <StatusStars />

      {/* 卡片背后柔和玫红晕光：与天蓝环境光叠出温暖但不刺眼的错误氛围 */}
      <span
        aria-hidden
        className="absolute w-[26rem] h-[26rem] rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(255, 170, 182, 0.22) 0%, rgba(255, 170, 182, 0) 68%)',
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-md rounded-[1.75rem] px-7 sm:px-9 py-9 text-center overflow-hidden"
        style={{
          background:
            'linear-gradient(150deg, rgba(255, 255, 255, 0.96) 0%, rgba(240, 248, 255, 0.9) 100%)',
          border: '1px solid rgba(255, 255, 255, 0.95)',
          boxShadow: '0 24px 60px rgba(14, 88, 127, 0.14), 0 2px 8px rgba(14, 88, 127, 0.05)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
        }}
      >
        {/* 顶部细光线：中间亮两端淡 */}
        <span
          aria-hidden
          className="absolute top-0 left-0 right-0 h-px"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(133, 211, 255, 0.85) 50%, transparent 100%)',
          }}
        />

        {/* 错误类型图标徽章：柔和玫红玻璃底 + 轻微上下浮动 */}
        <motion.div
          className="mx-auto mb-5 w-16 h-16 rounded-2xl flex-center"
          style={{
            background:
              'linear-gradient(135deg, rgba(255, 241, 243, 0.98) 0%, rgba(255, 226, 232, 0.9) 100%)',
            border: '1px solid rgba(255, 255, 255, 0.95)',
            boxShadow:
              '0 10px 24px rgba(224, 90, 109, 0.16), inset 0 0 0 1px rgba(255, 214, 221, 0.6)',
            color: 'var(--color-danger)',
          }}
          animate={reduceMotion ? undefined : { y: [0, -4, 0] }}
          transition={
            reduceMotion ? undefined : { repeat: Infinity, duration: 3.2, ease: 'easeInOut' }
          }
        >
          <ErrorGlyph name={meta.icon} className="w-7 h-7" />
        </motion.div>

        <h1 className="text-xl font-bold mb-2" style={{ color: 'var(--color-text-main)' }}>
          {meta.title}
        </h1>
        <p className="text-sm leading-relaxed mb-1.5" style={{ color: 'var(--color-text-sub)' }}>
          {error.message}
        </p>
        <p className="text-xs leading-relaxed mb-6" style={{ color: 'rgba(74, 101, 114, 0.72)' }}>
          {meta.hint}
        </p>

        {/* 状态徽标：有 HTTP 状态码时展示状态码，否则展示错误类型 */}
        <div className="flex items-center justify-center mb-7">
          <span
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full"
            style={{
              background: 'rgba(240, 248, 255, 0.9)',
              border: '1px solid rgba(181, 227, 255, 0.7)',
              color: 'var(--sky-700)',
            }}
          >
            <span
              aria-hidden
              className="w-1.5 h-1.5 rounded-full"
              style={{ background: 'var(--sky-400)' }}
            />
            {badgeText}
          </span>
        </div>

        <motion.button
          whileHover={{ scale: 1.03, y: -1 }}
          whileTap={{ scale: 0.97 }}
          onClick={onRetry}
          className="btn-primary px-9"
        >
          <RefreshIcon className="w-4 h-4" />
          重新加载
        </motion.button>
      </motion.div>
    </motion.div>
  );
}
