import { motion } from 'framer-motion';

import { IconChip, RevealSection, SectionTitle } from './shared';

import type { Education } from '@personal-profile/shared';

/**
 * 教育背景区块（spec：教育背景区块）：学校、时间、专业与学历层次，主修课程非空时呈现标签云。
 * 视觉独立风格：横向「证书卡片」——左侧天蓝渐变竖带 + 学校/专业主信息，
 * 右侧课程标签云；与前面的毛玻璃网格卡片区分开，收束整页视觉节奏。
 */
export function EducationSection({ education }: { education: Education }) {
  const hasCourses = education.courses.length > 0;
  return (
    <RevealSection id="education" variant="blur" className="section-py relative overflow-hidden">
      <div className="container relative">
        <SectionTitle title="教育背景" subtitle="学历背景与专业方向" />

        <motion.div
          className="max-w-4xl mx-auto relative rounded-[1.75rem] overflow-hidden"
          style={{
            background:
              'linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(240, 249, 255, 0.9) 55%, rgba(224, 243, 255, 0.82) 100%)',
            border: '1px solid rgba(255, 255, 255, 0.95)',
            boxShadow: '0 18px 44px rgba(14, 88, 127, 0.10), 0 2px 6px rgba(14, 88, 127, 0.04)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
          }}
          initial={{ opacity: 0, y: 26 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          whileHover={{ y: -5, boxShadow: '0 26px 56px rgba(30, 164, 232, 0.18)' }}
        >
          {/* 左侧渐变竖带：从校名到课程贯穿卡片高度 */}
          <div
            aria-hidden
            className="absolute left-0 top-0 bottom-0 w-1.5 sm:w-2"
            style={{
              background:
                'linear-gradient(180deg, var(--sky-400) 0%, var(--sky-600) 55%, var(--sky-300) 100%)',
            }}
          />
          {/* 右上角装饰：淡天蓝大圆环 + 柔光 */}
          <div
            aria-hidden
            className="absolute -top-24 -right-20 w-56 h-56 sm:w-72 sm:h-72 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(133, 211, 255, 0.32) 0%, rgba(133, 211, 255, 0.10) 46%, rgba(133, 211, 255, 0) 70%)',
            }}
          />
          <div
            aria-hidden
            className="absolute -bottom-16 -left-10 w-40 h-40 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(255, 255, 255, 0.85) 0%, rgba(255, 255, 255, 0) 70%)',
            }}
          />

          <div className="relative pl-7 pr-6 py-7 sm:pl-10 sm:pr-9 sm:py-9">
            {/* 顶部：学校 + 时间段；主修课程为空时不保留底部间距 */}
            <div
              className={`flex items-start justify-between gap-4 flex-wrap ${hasCourses ? 'mb-5' : ''}`}
            >
              <div>
                {/* 图标与学校名称同一行垂直居中；专业另起一行、与标题文字左对齐 */}
                <div className="flex items-center gap-3">
                  <IconChip name="cap" className="w-5 h-5" />
                  <h3
                    className="text-xl sm:text-2xl font-bold leading-snug tracking-tight m-0"
                    style={{ color: 'var(--color-text-main)' }}
                  >
                    {education.school}
                  </h3>
                </div>
                <p
                  className="text-sm font-medium mt-2 ml-12 flex items-center gap-1.5"
                  style={{ color: 'var(--sky-600)' }}
                >
                  <span
                    aria-hidden
                    className="inline-block w-1.5 h-1.5 rounded-full"
                    style={{ background: 'var(--sky-400)' }}
                  />
                  {education.major} · {education.degree}
                </p>
              </div>

              <span
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-1.5 rounded-full shrink-0"
                style={{
                  background:
                    'linear-gradient(135deg, rgba(255, 255, 255, 0.92) 0%, rgba(181, 227, 255, 0.55) 100%)',
                  border: '1px solid rgba(181, 227, 255, 0.85)',
                  color: 'var(--sky-700)',
                  boxShadow: '0 4px 14px rgba(30, 164, 232, 0.12)',
                }}
              >
                <svg
                  className="w-3.5 h-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <rect x="3" y="5" width="18" height="16" rx="2" />
                  <path d="M3 10h18" />
                  <path d="M8 3v4M16 3v4" />
                </svg>
                {education.period}
              </span>
            </div>

            {/* 主修课程：仅在有课程时呈现分割线、标题与标签云 */}
            {hasCourses && (
              <>
                <span
                  aria-hidden
                  className="block h-px mb-5"
                  style={{
                    background:
                      'linear-gradient(90deg, var(--sky-300) 0%, var(--sky-200) 35%, transparent 100%)',
                  }}
                />

                <div className="flex items-center gap-2 mb-3.5">
                  <span
                    aria-hidden
                    className="h-3.5 w-1 rounded-full"
                    style={{
                      background: 'linear-gradient(180deg, var(--sky-400), var(--sky-600))',
                    }}
                  />
                  <p
                    className="text-xs font-semibold tracking-[0.12em]"
                    style={{ color: 'var(--sky-800)' }}
                  >
                    主修课程
                  </p>
                  <span className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
                    · {education.courses.length} 门
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {education.courses.map((course, index) => (
                    <motion.span
                      key={course}
                      className="text-xs sm:text-[13px] px-3.5 py-1.5 rounded-full cursor-default"
                      style={{
                        background: 'rgba(255, 255, 255, 0.8)',
                        border: '1px solid rgba(181, 227, 255, 0.75)',
                        color: 'var(--sky-800)',
                        boxShadow: '0 1px 4px rgba(14, 88, 127, 0.04)',
                      }}
                      initial={{ opacity: 0, scale: 0.86, y: 8 }}
                      whileInView={{ opacity: 1, scale: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.5 }}
                      transition={{ duration: 0.32, delay: index * 0.04, ease: 'easeOut' }}
                      whileHover={{
                        scale: 1.06,
                        backgroundColor: 'var(--sky-100)',
                        borderColor: 'var(--sky-400)',
                        color: 'var(--sky-700)',
                      }}
                    >
                      {course}
                    </motion.span>
                  ))}
                </div>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </RevealSection>
  );
}
