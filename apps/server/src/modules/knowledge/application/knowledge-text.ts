import type { ResumeProfile } from '@personal-profile/shared';

/** 规范化实体名：去首尾空白、合并连续空白、ASCII 转小写 */
export function normalizeEntityName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[A-Z]/g, (char) => char.toLowerCase());
}

/** 把简历聚合格式化为可读文本，用于知识库初始化、分类器摘要与上下文注入 */
export function formatProfileText(profile: ResumeProfile): string {
  const lines: string[] = [];
  const basic = profile.basicInfo;
  lines.push('## 基本信息');
  lines.push(
    `姓名：${basic.name}；性别：${basic.gender}；年龄：${basic.age}；出生年份：${basic.birthYear}；学历：${basic.education}；专业：${basic.major}；工作年限：${basic.workYears} 年；现住址：${basic.address}；籍贯：${basic.hometown}；邮箱：${basic.email}；联系电话：${basic.phone}`
  );
  lines.push('');
  lines.push('## 求职意向');
  lines.push(`意向岗位：${profile.jobIntention.position}；意向城市：${profile.jobIntention.city}`);
  lines.push('');
  lines.push('## 专业技能');
  for (const skill of profile.skills) {
    lines.push(`- [${skill.dimension}] ${skill.text}`);
  }
  lines.push('');
  lines.push('## 工作经验');
  for (const work of profile.workExperience) {
    lines.push(`- ${work.company}｜${work.position}｜${work.period}：${work.description}`);
  }
  lines.push('');
  lines.push('## 项目经历');
  for (const project of profile.projects) {
    lines.push(
      `- ${project.name}（${project.period}）：${project.summary}；负责模块：${project.modules}；技术：${project.technologies.join('、')}`
    );
  }
  lines.push('');
  lines.push('## 教育背景');
  const education = profile.education;
  const educationParts = [education.school, education.period, education.major, education.degree];
  const coursesSuffix =
    education.courses.length > 0 ? `；主修课程：${education.courses.join('、')}` : '';
  lines.push(`${educationParts.join('｜')}${coursesSuffix}`);
  lines.push('');
  lines.push('## 自我评价');
  lines.push(profile.selfEvaluation);
  return lines.join('\n');
}
