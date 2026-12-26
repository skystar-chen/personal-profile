/**
 * Footer（RULE-001 备案信息保留规范）：
 * 备案号文本、跳转链接、公安备案徽标三要素不可删除、不可修改；样式布局可自由调整。
 * 品牌区「星星之火」+ 版权行为用户指定的展示内容。
 *
 * 视觉风格：深天蓝夜幕底 + 顶部柔光过渡带 + 星芒点缀，与上方浅色区块形成收束感。
 */
const STARS = [
  { left: '8%', top: '28%', size: 10, delay: 0 },
  { left: '18%', top: '62%', size: 6, delay: 1.4 },
  { left: '28%', top: '38%', size: 5, delay: 2.2 },
  { left: '72%', top: '30%', size: 8, delay: 0.8 },
  { left: '82%', top: '58%', size: 5, delay: 1.9 },
  { left: '91%', top: '36%', size: 10, delay: 2.8 },
  { left: '56%', top: '70%', size: 5, delay: 1.1 },
] as const;

const Footer = () => {
  return (
    <footer
      className="relative overflow-hidden pt-14 sm:pt-16 pb-9"
      style={{
        background: [
          'radial-gradient(ellipse 60% 55% at 50% 0%, rgba(77, 189, 247, 0.16) 0%, rgba(77, 189, 247, 0) 70%)',
          'linear-gradient(180deg, #0e3a54 0%, #0b2c40 55%, #08202f 100%)',
        ].join(', '),
      }}
    >
      {/* 顶部柔和过渡带：浅色页面底 → 深色页脚，用渐变光带弱化硬边 */}
      <div
        aria-hidden
        className="absolute top-0 left-0 right-0 h-20 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(247, 251, 255, 0.14) 0%, rgba(247, 251, 255, 0) 100%)',
        }}
      />
      {/* 顶部细光线：中间亮两端淡 */}
      <div
        className="absolute top-0 left-0 right-0 h-px"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(133, 211, 255, 0.35) 25%, rgba(181, 227, 255, 0.9) 50%, rgba(133, 211, 255, 0.35) 75%, transparent 100%)',
        }}
        aria-hidden
      />

      {/* 星芒点缀：低透明度缓慢闪烁，呼应「星星之火」品牌 */}
      {STARS.map((star, index) => (
        <span
          key={index}
          aria-hidden
          className="footer-star absolute select-none pointer-events-none"
          style={{
            left: star.left,
            top: star.top,
            fontSize: `${star.size}px`,
            lineHeight: 1,
            color: 'rgba(181, 227, 255, 0.55)',
            animationDelay: `${star.delay}s`,
          }}
        >
          ✦
        </span>
      ))}

      <div className="container relative flex flex-col items-center gap-6">
        {/* 品牌区：星星之火 · SPARK OF STARS（毛玻璃胶囊承载） */}
        <div
          className="flex-center flex-wrap gap-x-3 gap-y-1 px-7 py-3 rounded-full"
          style={{
            background:
              'linear-gradient(135deg, rgba(255, 255, 255, 0.10) 0%, rgba(255, 255, 255, 0.04) 55%, rgba(133, 211, 255, 0.10) 100%)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            boxShadow: '0 6px 24px rgba(0, 0, 0, 0.18)',
          }}
        >
          <span className="text-xs sm:text-[13px]" style={{ color: '#ffffff' }}>
            星星之火
          </span>
          <span
            className="hidden sm:block w-1 h-1 rounded-full"
            style={{ background: 'var(--sky-300)' }}
            aria-hidden
          />
          <span
            className="text-xs sm:text-[13px] tracking-[0.18em]"
            style={{ color: 'var(--sky-300)' }}
          >
            SPARK OF STARS
          </span>
        </div>

        {/* 版权行 */}
        <p
          className="text-xs sm:text-[13px] text-center leading-relaxed"
          style={{ color: 'rgba(255, 255, 255, 0.6)' }}
        >
          Copyright © 2026 - 2027 陈星星 Personal Profile. All rights reserved
        </p>

        {/* 渐隐分割线：把版权与备案区分开 */}
        <span
          aria-hidden
          className="w-full max-w-xs h-px"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(133, 211, 255, 0.28) 50%, transparent 100%)',
          }}
        />

        {/* 备案信息行（三要素，RULE-001 内容不可动）：简洁单行 */}
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <a
            href="https://beian.mps.gov.cn/#/query/webSearch?code=36073202360998"
            target="_blank"
            rel="noopener noreferrer"
            className="footer-beian-link flex items-center gap-2 text-xs"
          >
            <img
              src="/src/assets/police_logo.png"
              alt="公安备案徽标"
              className="w-4 h-4 shrink-0"
            />
            <span className="footer-beian-text">赣公网安备36073202360998号</span>
          </a>

          <span
            className="hidden sm:block w-1 h-1 rounded-full"
            style={{ background: 'rgba(255, 255, 255, 0.28)' }}
            aria-hidden
          />

          <a
            href="https://beian.miit.gov.cn/#/Integrated/index"
            target="_blank"
            rel="noopener noreferrer"
            className="footer-beian-link text-xs"
          >
            <span className="footer-beian-text">赣ICP备2026009725号-1</span>
          </a>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
