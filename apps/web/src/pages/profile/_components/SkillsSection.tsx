import { motion } from 'framer-motion';

import { CardGlow, IconChip, RevealSection, SectionTitle } from './shared';
import {
  GLASS_CARD_HOVER,
  GLASS_CARD_STYLE,
  SKILL_DIMENSION_ICONS,
  SKILL_DIMENSION_LABELS,
} from './tokens';

import type { SkillItem } from '@personal-profile/shared';

/**
 * 专业技能区块（spec：专业技能区块）：
 * 15 条技能按五维度分组标签呈现，hover 高亮反馈。
 */
export function SkillsSection({ skills }: { skills: SkillItem[] }) {
  const groups = Object.entries(SKILL_DIMENSION_LABELS).map(([dimension, label]) => ({
    dimension,
    label,
    items: skills.filter((skill) => skill.dimension === dimension),
  }));

  return (
    <RevealSection id="skills" variant="left" className="section-py relative overflow-hidden">
      <div className="container relative">
        <SectionTitle title="专业技能" subtitle={`${skills.length} 条技能 · 五大维度`} />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 max-w-5xl mx-auto">
          {groups.map((group, groupIndex) => (
            <motion.div
              key={group.dimension}
              className="group relative rounded-2xl p-6 overflow-hidden flex flex-col"
              style={GLASS_CARD_STYLE}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, delay: groupIndex * 0.08, ease: 'easeOut' }}
              whileHover={GLASS_CARD_HOVER}
            >
              <CardGlow />

              <div className="relative flex items-center gap-3 mb-3">
                <IconChip name={SKILL_DIMENSION_ICONS[group.dimension]} />
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-bold leading-5" style={{ color: 'var(--sky-800)' }}>
                    {group.label}
                  </h3>
                </div>
                <span
                  className="text-xs font-medium px-2.5 py-0.5 rounded-full shrink-0"
                  style={{
                    background: 'linear-gradient(135deg, var(--sky-50), var(--sky-100))',
                    border: '1px solid rgba(181, 227, 255, 0.6)',
                    color: 'var(--sky-600)',
                  }}
                >
                  {group.items.length} 条
                </span>
              </div>

              <span
                aria-hidden
                className="relative block h-px mb-3"
                style={{ background: 'linear-gradient(90deg, var(--sky-200), transparent)' }}
              />

              <ul className="relative flex flex-col gap-2">
                {group.items.map((skill, i) => (
                  <motion.li
                    key={skill.text.slice(0, 12)}
                    className="flex items-start gap-2.5 text-sm leading-relaxed rounded-xl px-3 py-2.5 transition-colors cursor-default"
                    style={{ color: 'var(--color-text-main)' }}
                    initial={{ opacity: 0, x: -12 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true, amount: 0.5 }}
                    transition={{ duration: 0.35, delay: i * 0.06, ease: 'easeOut' }}
                    whileHover={{
                      x: 4,
                      backgroundColor: 'rgba(220, 241, 255, 0.55)',
                    }}
                  >
                    <span
                      aria-hidden
                      className="shrink-0 mt-[0.55em] w-1.5 h-1.5 rounded-full"
                      style={{ background: 'var(--sky-400)' }}
                    />
                    <span className="min-w-0">{skill.text}</span>
                  </motion.li>
                ))}
              </ul>
            </motion.div>
          ))}
        </div>
      </div>
    </RevealSection>
  );
}
