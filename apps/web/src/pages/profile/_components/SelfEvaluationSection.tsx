import { motion } from 'framer-motion';

import { RevealSection, SectionTitle } from './shared';

import type { BasicInfo } from '@personal-profile/shared';

/**
 * 自我评价区块（spec：自我评价区块）：简历自我评价全文完整呈现。
 * 视觉独立风格：「手记卡片」——暖白纸感底 + 巨型引号水印 + 分段呼吸感排版 +
 * 底部签名落款，像一封写给读者的短信，与前文的玻璃卡片区拉开节奏。
 */
export function SelfEvaluationSection({
  selfEvaluation,
  basicInfo,
}: {
  selfEvaluation: string;
  basicInfo?: BasicInfo;
}) {
  return (
    <RevealSection id="about" variant="right" className="section-py relative overflow-hidden">
      <div className="container relative">
        <SectionTitle title="关于我" subtitle="自我评价" />

        <motion.blockquote
          className="max-w-3xl mx-auto relative rounded-[1.75rem] px-7 pt-10 pb-8 sm:px-12 sm:pt-12 sm:pb-10"
          style={{
            background: 'linear-gradient(160deg, #ffffff 0%, #f4fbff 48%, #e8f5ff 100%)',
            border: '1px solid rgba(255, 255, 255, 0.95)',
            boxShadow: '0 16px 40px rgba(14, 88, 127, 0.09), 0 2px 6px rgba(14, 88, 127, 0.03)',
          }}
          initial={{ opacity: 0, y: 26, rotate: 0.6 }}
          whileInView={{ opacity: 1, y: 0, rotate: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          whileHover={{ y: -4, boxShadow: '0 24px 52px rgba(30, 164, 232, 0.16)' }}
        >
          {/* 顶部渐变细条：从中间向两侧渐变变淡（两端透明），左右内缩避开圆角 */}
          <span
            aria-hidden
            className="absolute top-0 left-8 right-8 sm:left-12 sm:right-12 h-[3px] rounded-full"
            style={{
              background:
                'linear-gradient(90deg, rgba(133, 211, 255, 0) 0%, rgba(77, 189, 247, 0.5) 25%, var(--sky-400) 50%, rgba(77, 189, 247, 0.5) 75%, rgba(133, 211, 255, 0) 100%)',
            }}
          />

          {/* 巨型引号水印：右上角，极淡天蓝 */}
          <span
            aria-hidden
            className="absolute -top-3 right-6 sm:right-10 text-[7rem] sm:text-[8.5rem] leading-none font-serif select-none pointer-events-none"
            style={{ color: 'rgba(77, 189, 247, 0.14)' }}
          >
            &rdquo;
          </span>

          {/* 左上角小装饰：三点 + 标题语 */}
          <div className="relative flex items-center gap-2 mb-6">
            <span className="flex gap-1" aria-hidden>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--sky-500)' }} />
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--sky-300)' }} />
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--sky-200)' }} />
            </span>
            <span
              className="text-xs font-semibold tracking-[0.2em] uppercase"
              style={{ color: 'var(--sky-600)' }}
            >
              Self Evaluation
            </span>
          </div>

          <p
            className="relative text-[15px] sm:text-base leading-[2] tracking-[0.01em] whitespace-pre-line"
            style={{ color: 'var(--color-text-main)' }}
          >
            {selfEvaluation}
          </p>

          {/* 底部签名落款 */}
          {basicInfo && (
            <div className="relative mt-8 pt-5 flex items-center justify-end gap-3">
              <span
                aria-hidden
                className="flex-1 h-px"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, var(--sky-200) 60%, var(--sky-300) 100%)',
                }}
              />
              <div className="text-right">
                <p
                  className="text-sm font-semibold"
                  style={{
                    background: 'linear-gradient(120deg, var(--sky-700), var(--sky-500))',
                    WebkitBackgroundClip: 'text',
                    backgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    color: 'var(--sky-700)',
                  }}
                >
                  {basicInfo.name}
                </p>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-sub)' }}>
                  {basicInfo.major} · {basicInfo.education}
                </p>
              </div>
              <span
                aria-hidden
                className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold"
                style={{
                  background: 'linear-gradient(135deg, var(--sky-400) 0%, var(--sky-600) 100%)',
                  color: '#fff',
                  boxShadow: '0 4px 12px rgba(30, 164, 232, 0.3)',
                }}
              >
                {basicInfo.name.slice(-1)}
              </span>
            </div>
          )}
        </motion.blockquote>
      </div>
    </RevealSection>
  );
}
