import { motion } from 'framer-motion';
import { useState } from 'react';

import { CardGlow, RevealSection, SectionTitle } from './shared';
import { GLASS_CARD_HOVER, GLASS_CARD_STYLE, GLASS_PILL_STYLE } from './tokens';

import type { BasicInfo, JobIntention } from '@personal-profile/shared';

/** 线性描边图标名 */
type IconName =
  | 'user'
  | 'gender'
  | 'age'
  | 'education'
  | 'major'
  | 'work'
  | 'pin'
  | 'home'
  | 'mail'
  | 'phone'
  | 'target'
  | 'copy'
  | 'check';

/** 线性描边图标（24×24 视口，stroke 跟随 currentColor，与品牌星芒线性风格统一） */
function FieldIcon({ name, className }: { name: IconName; className?: string }) {
  const paths: Record<IconName, React.ReactNode> = {
    user: (
      <>
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5 20c0-3.3 3.1-6 7-6s7 2.7 7 6" />
      </>
    ),
    gender: (
      <>
        <circle cx="10" cy="14" r="5" />
        <path d="M14 10l6-6M15 4h5v5" />
      </>
    ),
    age: (
      <>
        <path d="M4 20h16" />
        <path d="M5 20v-6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6" />
        <path d="M9 12V9M15 12V9M12 12V9" />
        <path d="M9 5.5v2M15 5.5v2M12 4v2" />
      </>
    ),
    education: (
      <>
        <path d="M3 9l9-4 9 4-9 4-9-4z" />
        <path d="M7 11.2V16c0 1.7 2.2 3 5 3s5-1.3 5-3v-4.8" />
        <path d="M21 9v5" />
      </>
    ),
    major: (
      <>
        <path d="M12 6c-1.8-1.3-4.2-2-7-2v14c2.8 0 5.2.7 7 2 1.8-1.3 4.2-2 7-2V4c-2.8 0-5.2.7-7 2z" />
        <path d="M12 6v14" />
      </>
    ),
    work: (
      <>
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
        <path d="M3 12.5h18" />
      </>
    ),
    pin: (
      <>
        <path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    home: (
      <>
        <path d="M4 11l8-7 8 7" />
        <path d="M6 9.5V20h12V9.5" />
        <path d="M10 20v-6h4v6" />
      </>
    ),
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3.5 7.5l8.5 6 8.5-6" />
      </>
    ),
    phone: (
      <path d="M6.5 3.5h3l1.5 4-2 1.5a12 12 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4.5 5.7 2 2 0 0 1 6.5 3.5z" />
    ),
    target: (
      <>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="12" cy="12" r="0.8" />
      </>
    ),
    copy: (
      <>
        <rect x="9" y="9" width="11" height="11" rx="2" />
        <path d="M5 15V6a2 2 0 0 1 2-2h9" />
      </>
    ),
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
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

/** 字段卡片数据 */
interface FieldItem {
  label: string;
  value: string;
  icon: IconName;
  copyable?: boolean;
}

/**
 * 基本信息区块（spec：基本信息区块 + 求职意向独立信息条）：
 * 求职意向以毛玻璃信息条独立呈现；十个字段分为「个人概况」「联系方式」两组卡片，
 * 每张卡片配线性图标；电话与邮箱支持一键复制并反馈。
 */
export function BasicInfoSection({
  basicInfo,
  jobIntention,
}: {
  basicInfo: BasicInfo;
  jobIntention: JobIntention;
}) {
  const profileFields: FieldItem[] = [
    { label: '姓名', value: basicInfo.name, icon: 'user' },
    { label: '性别', value: basicInfo.gender, icon: 'gender' },
    { label: '年龄', value: `${basicInfo.age} 岁`, icon: 'age' },
    { label: '学历', value: basicInfo.education, icon: 'education' },
    { label: '专业', value: basicInfo.major, icon: 'major' },
    { label: '工作年限', value: `${basicInfo.workYears} 年`, icon: 'work' },
  ];

  const contactFields: FieldItem[] = [
    { label: '现住址', value: basicInfo.address, icon: 'pin' },
    { label: '籍贯', value: basicInfo.hometown, icon: 'home' },
    { label: '邮箱', value: basicInfo.email, icon: 'mail', copyable: true },
    { label: '联系电话', value: basicInfo.phone, icon: 'phone', copyable: true },
  ];

  return (
    <RevealSection id="basic-info" variant="zoom" className="section-py relative overflow-hidden">
      <div className="container relative">
        <SectionTitle title="基本信息" subtitle="联系方式与个人概况" />

        {/* 求职意向信息条：毛玻璃胶囊，独立呈现 */}
        <motion.div
          className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 mb-10 px-6 py-3 rounded-full mx-auto w-fit"
          style={GLASS_PILL_STYLE}
          whileHover={{ y: -2, boxShadow: '0 12px 28px rgba(30, 164, 232, 0.18)' }}
          transition={{ type: 'spring', stiffness: 300, damping: 22 }}
        >
          <span className="flex items-center gap-2 text-sm" style={{ color: 'var(--sky-700)' }}>
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full"
              style={{ background: 'rgba(30, 164, 232, 0.12)', color: 'var(--sky-600)' }}
            >
              <FieldIcon name="target" className="w-3.5 h-3.5" />
            </span>
            意向岗位
          </span>
          <span
            className="text-base font-bold"
            style={{
              background: 'linear-gradient(120deg, var(--sky-700) 0%, var(--sky-500) 100%)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              color: 'var(--sky-700)',
            }}
          >
            {jobIntention.position}
          </span>
          <span aria-hidden className="w-px h-4" style={{ background: 'var(--sky-200)' }} />
          <span
            className="flex items-center gap-1 text-sm"
            style={{ color: 'var(--color-text-sub)' }}
          >
            <FieldIcon name="pin" className="w-3.5 h-3.5" />
            {jobIntention.city}
          </span>
        </motion.div>

        <div className="max-w-4xl mx-auto flex flex-col gap-9">
          <FieldGroup title="个人概况" fields={profileFields} columns={3} />
          <FieldGroup id="contact-info" title="联系方式" fields={contactFields} columns={2} />
        </div>
      </div>
    </RevealSection>
  );
}

/** 字段分组：分组标题 + 字段卡片网格 */
function FieldGroup({
  id,
  title,
  fields,
  columns,
}: {
  id?: string;
  title: string;
  fields: FieldItem[];
  columns: 2 | 3;
}) {
  return (
    <div id={id}>
      <div className="flex items-center gap-2.5 mb-4">
        <span
          aria-hidden
          className="h-4 w-1 rounded-full"
          style={{ background: 'linear-gradient(180deg, var(--sky-400), var(--sky-600))' }}
        />
        <h3 className="text-sm font-semibold tracking-wide" style={{ color: 'var(--sky-800)' }}>
          {title}
        </h3>
        <span
          className="flex-1 h-px"
          aria-hidden
          style={{ background: 'linear-gradient(90deg, var(--sky-200), transparent)' }}
        />
      </div>

      <div
        className={`grid grid-cols-1 gap-4 ${
          columns === 3 ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2'
        }`}
      >
        {fields.map((field, index) => (
          <FieldCard key={field.label} field={field} index={index} />
        ))}
      </div>
    </div>
  );
}

/** 字段卡片：线性图标 + 字段名 + 值；电话与邮箱支持一键复制 */
function FieldCard({ field, index }: { field: FieldItem; index: number }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // 剪贴板不可用时静默失败（如非安全上下文）
    }
  };

  return (
    <motion.div
      className="group relative rounded-2xl p-5 overflow-hidden"
      style={GLASS_CARD_STYLE}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.45, delay: index * 0.05, ease: 'easeOut' }}
      whileHover={GLASS_CARD_HOVER}
    >
      <CardGlow />

      <div className="relative flex items-start gap-3.5">
        <span
          className="shrink-0 flex h-9 w-9 items-center justify-center rounded-xl"
          style={{
            background: 'linear-gradient(135deg, var(--sky-50) 0%, var(--sky-100) 100%)',
            border: '1px solid rgba(181, 227, 255, 0.6)',
            color: 'var(--sky-600)',
          }}
        >
          <FieldIcon name={field.icon} className="w-[18px] h-[18px]" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-xs leading-4 mb-1.5" style={{ color: 'var(--color-text-sub)' }}>
            {field.label}
          </p>
          <div className="flex items-center justify-between gap-2">
            <p
              className="text-[15px] font-semibold leading-6 break-all"
              style={{ color: 'var(--color-text-main)' }}
            >
              {field.value}
            </p>
            {field.copyable && (
              <motion.button
                onClick={copy}
                className={`btn-glass-round shrink-0 flex items-center gap-1 px-2.5 py-1 text-xs whitespace-nowrap ${
                  copied ? 'is-copied' : ''
                }`}
                whileTap={{ scale: 0.94 }}
                aria-label={`复制${field.label}`}
              >
                <FieldIcon name={copied ? 'check' : 'copy'} className="w-3 h-3" />
                {copied ? '已复制' : '复制'}
              </motion.button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
