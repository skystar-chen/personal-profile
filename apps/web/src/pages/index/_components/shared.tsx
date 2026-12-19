import { motion } from 'framer-motion';

import type { LineIconName } from './tokens';

/** 区块进场动效类型：不同区块使用不同入场方向/方式，避免全站统一「从下往上」的单调感 */
export type RevealVariant = 'up' | 'left' | 'right' | 'zoom' | 'blur' | 'tilt';

const REVEAL_INITIAL: Record<RevealVariant, Record<string, number | string>> = {
  up: { opacity: 0, y: 36 },
  left: { opacity: 0, x: -48 },
  right: { opacity: 0, x: 48 },
  zoom: { opacity: 0, scale: 0.94, y: 16 },
  blur: { opacity: 0, filter: 'blur(10px)', y: 14 },
  tilt: { opacity: 0, rotate: -1.4, y: 28, scale: 0.96 },
};

/** 只重置该变体用到的属性，避免给非 blur 变体残留 filter: blur(0px) 合成层 */
const REVEAL_SHOW: Record<RevealVariant, Record<string, number | string>> = {
  up: { opacity: 1, y: 0 },
  left: { opacity: 1, x: 0 },
  right: { opacity: 1, x: 0 },
  zoom: { opacity: 1, scale: 1, y: 0 },
  blur: { opacity: 1, filter: 'blur(0px)', y: 0 },
  tilt: { opacity: 1, rotate: 0, y: 0, scale: 1 },
};

/**
 * 区块进场动效统一封装（spec：滚动进场动效）：
 * 首次进入视口时按 variant 指定的方式渐显（上浮/左右滑入/缩放/模糊消散/轻微倾斜），
 * 各区块传入不同 variant，滚动时层次更丰富；viewport once 保证只触发一次。
 */
export function RevealSection({
  children,
  delay = 0,
  className,
  id,
  variant = 'up',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
  id?: string;
  variant?: RevealVariant;
}) {
  return (
    <motion.section
      id={id}
      className={`relative z-10 ${className ?? ''}`}
      initial={REVEAL_INITIAL[variant]}
      whileInView={REVEAL_SHOW[variant]}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.section>
  );
}

/** 区块标题统一样式 */
export function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="text-center mb-10 sm:mb-14">
      <h2
        className="text-3xl sm:text-4xl font-bold mb-3"
        style={{ color: 'var(--color-text-main)' }}
      >
        {title}
      </h2>
      <div
        className="w-14 h-1.5 rounded-full mx-auto mb-4"
        style={{ background: 'var(--color-primary)' }}
      />
      {subtitle && (
        <p className="text-sm sm:text-base" style={{ color: 'var(--color-text-sub)' }}>
          {subtitle}
        </p>
      )}
    </div>
  );
}

/** hover 时右上角淡入的天蓝柔光（需放在 group 容器内，配合 overflow-hidden） */
export function CardGlow() {
  return (
    <div
      aria-hidden
      className="absolute -top-12 -right-12 w-32 h-32 rounded-full pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-500"
      style={{
        background:
          'radial-gradient(circle, rgba(133, 211, 255, 0.5) 0%, rgba(133, 211, 255, 0) 70%)',
      }}
    />
  );
}

/** 天蓝浅渐变图标底框（36×36 圆角方框 + 线性图标） */
export function IconChip({
  name,
  className = 'w-[18px] h-[18px]',
}: {
  name: LineIconName;
  className?: string;
}) {
  return (
    <span
      className="shrink-0 flex h-9 w-9 items-center justify-center rounded-xl"
      style={{
        background: 'linear-gradient(135deg, var(--sky-50) 0%, var(--sky-100) 100%)',
        border: '1px solid rgba(181, 227, 255, 0.6)',
        color: 'var(--sky-600)',
      }}
    >
      <LineIcon name={name} className={className} />
    </span>
  );
}

/** 线性描边图标（24×24 视口，stroke 跟随 currentColor，与品牌星芒线性风格统一） */
export function LineIcon({ name, className }: { name: LineIconName; className?: string }) {
  const paths: Record<LineIconName, React.ReactNode> = {
    code: <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14" />,
    layers: (
      <>
        <path d="M12 3l9 5-9 5-9-5 9-5z" />
        <path d="M3 12l9 5 9-5" />
        <path d="M3 16.5l9 5 9-5" />
      </>
    ),
    chart: (
      <>
        <path d="M4 20h16" />
        <path d="M7 20v-5M12 20V9M17 20v-8" />
      </>
    ),
    sliders: (
      <>
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2" />
        <circle cx="8" cy="17" r="2" />
      </>
    ),
    devices: (
      <>
        <rect x="2" y="4" width="14" height="10" rx="2" />
        <path d="M5 18h8" />
        <rect x="17" y="8" width="5" height="11" rx="1.5" />
      </>
    ),
    briefcase: (
      <>
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
        <path d="M3 12.5h18" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18" />
        <path d="M8 3v4M16 3v4" />
      </>
    ),
    folder: (
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
    ),
    cap: (
      <>
        <path d="M3 9l9-4 9 4-9 4-9-4z" />
        <path d="M7 11.2V16c0 1.7 2.2 3 5 3s5-1.3 5-3v-4.8" />
        <path d="M21 9v5" />
      </>
    ),
    sparkle: <path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3z" />,
  };

  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {paths[name]}
    </svg>
  );
}
