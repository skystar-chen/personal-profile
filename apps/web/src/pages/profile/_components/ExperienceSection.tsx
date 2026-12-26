import { motion } from 'framer-motion';

import { CardGlow, IconChip, RevealSection, SectionTitle } from './shared';
import { GLASS_CARD_HOVER, GLASS_CARD_STYLE, GLASS_PILL_STYLE } from './tokens';

import type { WorkExperience } from '@personal-profile/shared';

/**
 * 工作经验区块（spec：工作经验区块）：
 * 三段经历时间倒序时间线呈现。
 */
export function ExperienceSection({ workExperience }: { workExperience: WorkExperience[] }) {
  return (
    <RevealSection id="experience" variant="right" className="section-py relative overflow-hidden">
      <div className="container relative">
        <SectionTitle
          title="工作经验"
          subtitle={`${workExperience.length} 段经历 · 五年前端一线`}
        />

        <div className="max-w-3xl mx-auto relative">
          {/* 时间线竖线：天蓝渐变，两端淡出 */}
          <div
            className="absolute left-4 sm:left-1/2 top-0 bottom-0 w-px sm:-translate-x-px"
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, var(--sky-300) 12%, var(--sky-300) 88%, transparent 100%)',
            }}
            aria-hidden
          />

          <div className="flex flex-col gap-8">
            {workExperience.map((exp, index) => (
              <TimelineCard key={exp.company} exp={exp} index={index} />
            ))}
          </div>
        </div>
      </div>
    </RevealSection>
  );
}

/** 单段经历时间线卡片：桌面端左右交错、移动端左对齐 */
function TimelineCard({ exp, index }: { exp: WorkExperience; index: number }) {
  const isLeft = index % 2 === 0;

  return (
    <motion.div
      className={`relative pl-12 sm:pl-0 sm:w-[calc(50%-2rem)] ${isLeft ? 'sm:mr-auto' : 'sm:ml-auto'}`}
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.5, delay: index * 0.1, ease: 'easeOut' }}
    >
      {/* 时间线节点：白色玻璃圆点 + 天蓝描边 + 柔和光晕
          移动端贴左侧竖线；桌面端压在中线：左卡节点在右缘外 2rem、右卡节点在左缘外 2rem */}
      <div
        className={`absolute top-6 left-[0.5625rem] w-3.5 h-3.5 rounded-full bg-white ${
          isLeft ? 'sm:left-auto sm:-right-8 sm:translate-x-1/2' : 'sm:-left-8 sm:-translate-x-1/2'
        }`}
        style={{
          border: '3px solid var(--sky-500)',
          boxShadow: '0 0 0 4px rgba(181, 227, 255, 0.55), 0 0 12px rgba(30, 164, 232, 0.35)',
        }}
        aria-hidden
      />

      <motion.div
        className="group relative rounded-2xl p-6 overflow-hidden"
        style={GLASS_CARD_STYLE}
        whileHover={GLASS_CARD_HOVER}
      >
        <CardGlow />

        <div className="relative">
          <div className="mb-3">
            {/* 图标与公司名称同一行垂直居中；时间胶囊另起一行、与标题文字左对齐 */}
            <div className="flex items-center gap-3">
              <IconChip name="briefcase" />
              <h3
                className="text-lg font-bold leading-snug min-w-0 flex-1 m-0"
                style={{ color: 'var(--color-text-main)' }}
              >
                {exp.company}
              </h3>
            </div>
            <span
              className="inline-flex w-fit items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 mt-2 ml-12 rounded-full"
              style={GLASS_PILL_STYLE}
            >
              <span style={{ color: 'var(--sky-700)' }}>{exp.period}</span>
            </span>
          </div>
          <p className="text-sm font-medium mb-3" style={{ color: 'var(--sky-600)' }}>
            {exp.position}
          </p>

          <span
            aria-hidden
            className="block h-px mb-3"
            style={{ background: 'linear-gradient(90deg, var(--sky-200), transparent)' }}
          />

          <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-sub)' }}>
            {exp.description}
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}
