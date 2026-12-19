import type { BasicInfo } from '@personal-profile/shared';

/* ===== 全站统一视觉语言（与基本信息区块一致） ===== */

/** 毛玻璃卡片静态样式：微渐变白底 + 白描边 + 轻阴影 */
export const GLASS_CARD_STYLE: React.CSSProperties = {
  background:
    'linear-gradient(150deg, rgba(255, 255, 255, 0.95) 0%, rgba(240, 248, 255, 0.82) 100%)',
  border: '1px solid rgba(255, 255, 255, 0.9)',
  boxShadow: '0 2px 10px rgba(14, 88, 127, 0.05)',
  backdropFilter: 'blur(8px)',
  WebkitBackdropFilter: 'blur(8px)',
};

/** 毛玻璃卡片 hover 反馈：上浮 + 天蓝描边与投影 */
export const GLASS_CARD_HOVER = {
  y: -4,
  borderColor: 'var(--sky-200)',
  boxShadow: '0 14px 30px rgba(30, 164, 232, 0.16)',
};

/** 毛玻璃胶囊样式（时间标签 / 意向条等） */
export const GLASS_PILL_STYLE: React.CSSProperties = {
  background:
    'linear-gradient(135deg, rgba(255, 255, 255, 0.9) 0%, rgba(220, 241, 255, 0.72) 100%)',
  border: '1px solid rgba(255, 255, 255, 0.9)',
  boxShadow: '0 2px 10px rgba(30, 164, 232, 0.08)',
  backdropFilter: 'blur(8px)',
  WebkitBackdropFilter: 'blur(8px)',
};

/** 线性描边图标名 */
export type LineIconName =
  | 'code'
  | 'layers'
  | 'chart'
  | 'sliders'
  | 'devices'
  | 'briefcase'
  | 'calendar'
  | 'folder'
  | 'cap'
  | 'sparkle';

/** 技能维度中文映射（spec：专业技能五维度分组） */
export const SKILL_DIMENSION_LABELS: Record<string, string> = {
  language: '语言基础',
  framework: '框架生态',
  visualization: '可视化与文档',
  engineering: '工程化',
  'multi-platform': '多端与全栈',
};

/** 技能维度配套线性图标 */
export const SKILL_DIMENSION_ICONS: Record<string, LineIconName> = {
  language: 'code',
  framework: 'layers',
  visualization: 'chart',
  engineering: 'sliders',
  'multi-platform': 'devices',
};

/** 从 BasicInfo 提取展示字段对 */
export function basicInfoPairs(basicInfo: BasicInfo): Array<[string, string]> {
  return [
    ['姓名', basicInfo.name],
    ['性别', basicInfo.gender],
    ['年龄', `${basicInfo.age} 岁`],
    ['学历', basicInfo.education],
    ['专业', basicInfo.major],
    ['工作年限', `${basicInfo.workYears} 年`],
    ['现住址', basicInfo.address],
    ['籍贯', basicInfo.hometown],
    ['邮箱', basicInfo.email],
    ['联系电话', basicInfo.phone],
  ];
}
