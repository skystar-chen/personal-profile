import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';

import { CardGlow, IconChip, RevealSection, SectionTitle } from './shared';
import { GLASS_CARD_HOVER, GLASS_CARD_STYLE, GLASS_PILL_STYLE } from './tokens';

import type { ProjectExperience } from '@personal-profile/shared';

/** 移动端单列时的展示顺序（与数据顺序一致）；桌面端两列内按 lg:order-none 复位 */
const MOBILE_ORDER_CLASS = ['order-1', 'order-2', 'order-3', 'order-4', 'order-5', 'order-6'];

/**
 * 项目经历区块（spec：项目经历区块）：
 * 五个项目卡片（名称/简介/周期/模块/技术要点）；移动端技术详情默认收起、点击展开。
 */
export function ProjectsSection({ projects }: { projects: ProjectExperience[] }) {
  // 瀑布流：按序号交替分入左右两列，每列各自独立堆叠（卡片按自身高度自然排布）
  const columns = [0, 1].map((col) =>
    projects.map((project, index) => ({ project, index })).filter(({ index }) => index % 2 === col)
  );

  return (
    <RevealSection id="projects" variant="tilt" className="section-py relative overflow-hidden">
      <div className="container relative">
        <SectionTitle title="项目经历" subtitle={`${projects.length} 个代表性项目`} />

        <div className="flex flex-col lg:flex-row gap-5 max-w-5xl mx-auto">
          {columns.map((items, col) => (
            /* 移动端 display:contents 让卡片直接参与外层单列排布；桌面端成为独立列容器 */
            <div key={col} className="contents lg:flex lg:flex-1 lg:min-w-0 lg:flex-col lg:gap-5">
              {items.map(({ project, index }) => (
                <ProjectCard
                  key={project.name}
                  project={project}
                  index={index}
                  orderClass={MOBILE_ORDER_CLASS[index] ?? ''}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </RevealSection>
  );
}

/** 单个项目卡片 */
function ProjectCard({
  project,
  index,
  orderClass,
}: {
  project: ProjectExperience;
  index: number;
  orderClass: string;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <motion.article
      className={`group relative rounded-2xl p-6 overflow-hidden flex flex-col ${orderClass} lg:order-none`}
      style={GLASS_CARD_STYLE}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.5, delay: (index % 2) * 0.08, ease: 'easeOut' }}
      whileHover={GLASS_CARD_HOVER}
    >
      <CardGlow />

      <div className="relative flex-1 flex flex-col">
        <div className="mb-3">
          {/* 图标与项目名称同一行垂直居中；时间胶囊另起一行、与标题文字左对齐 */}
          <div className="flex items-center gap-3">
            <IconChip name="folder" />
            <h3
              className="text-lg font-bold leading-snug min-w-0 flex-1 m-0"
              style={{ color: 'var(--color-text-main)' }}
            >
              {project.name}
            </h3>
          </div>
          <span
            className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 mt-2 ml-12 rounded-full whitespace-nowrap"
            style={GLASS_PILL_STYLE}
          >
            <span style={{ color: 'var(--sky-700)' }}>{project.period}</span>
          </span>
        </div>

        <p className="text-sm leading-relaxed mb-3" style={{ color: 'var(--sky-700)' }}>
          {project.summary}
        </p>

        <p className="text-sm leading-relaxed mb-4" style={{ color: 'var(--color-text-sub)' }}>
          <span className="font-semibold" style={{ color: 'var(--color-text-main)' }}>
            负责模块：
          </span>
          {project.modules}
        </p>

        <span
          aria-hidden
          className="block h-px mb-4"
          style={{ background: 'linear-gradient(90deg, var(--sky-200), transparent)' }}
        />

        {/* 技术详情：移动端默认收起（spec：移动端展开收起场景）；桌面端始终展开 */}
        <div>
          <div className="hidden md:block">
            <TechList items={project.technologies} />
          </div>
          <div className="md:hidden">
            <button
              onClick={() => setExpanded((open) => !open)}
              className="w-full text-sm font-medium py-2.5 rounded-full cursor-pointer flex-center gap-1 transition-all hover:-translate-y-0.5"
              style={{
                background:
                  'linear-gradient(135deg, rgba(255, 255, 255, 0.9) 0%, rgba(220, 241, 255, 0.72) 100%)',
                color: 'var(--sky-700)',
                border: '1px solid rgba(181, 227, 255, 0.75)',
                boxShadow: '0 2px 10px rgba(30, 164, 232, 0.1)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
              }}
              aria-expanded={expanded}
            >
              {expanded ? '收起技术详情' : `展开技术详情（${project.technologies.length} 项）`}
              <motion.span animate={{ rotate: expanded ? 180 : 0 }}>▾</motion.span>
            </button>
            <AnimatePresence initial={false}>
              {expanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25, ease: 'easeOut' }}
                  className="overflow-hidden"
                >
                  <div className="pt-3">
                    <TechList items={project.technologies} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </motion.article>
  );
}

/** 技术要点列表 */
function TechList({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-col gap-1.5 list-none m-0 p-0" style={{ listStyle: 'none' }}>
      {items.map((tech) => (
        <li
          key={tech.slice(0, 16)}
          className="text-xs leading-relaxed pl-3 relative list-none [&::marker]:hidden"
          style={{ color: 'var(--color-text-sub)', listStyle: 'none' }}
        >
          <span
            className="absolute left-0 top-[0.55em] w-1.5 h-1.5 rounded-full"
            style={{ background: 'var(--sky-400)' }}
            aria-hidden
          />
          {tech}
        </li>
      ))}
    </ul>
  );
}
