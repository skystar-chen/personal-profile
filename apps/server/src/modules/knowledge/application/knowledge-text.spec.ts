import { describe, expect, it } from 'vitest';

import { RESUME_PROFILE } from '../../../database/resume-data';

import { formatProfileText } from './knowledge-text';

import type { ResumeProfile } from '@personal-profile/shared';

function cloneProfile(): ResumeProfile {
  return structuredClone(RESUME_PROFILE);
}

function educationSection(text: string): string {
  const start = text.indexOf('## 教育背景');
  const end = text.indexOf('## 自我评价');
  return text.slice(start, end);
}

describe('formatProfileText', () => {
  it('教育背景行包含学校、时间、专业与学历层次，课程为空时不输出主修课程片段', () => {
    const profile = cloneProfile();
    profile.education = {
      ...profile.education,
      courses: [],
    };

    const section = educationSection(formatProfileText(profile));
    expect(section).toContain('江西理工大学｜2023.02 - 2025.07｜软件工程｜本科');
    expect(section).not.toContain('主修课程');
  });

  it('简历文本不包含「专升本」字样', () => {
    const text = formatProfileText(cloneProfile());
    expect(text).not.toContain('专升本');
    expect(text).not.toContain('成人高考');
  });

  it('简历种子教育背景为江西理工大学本科并含 13 门主修课程', () => {
    expect(RESUME_PROFILE.education.courses).toHaveLength(13);
    const section = educationSection(formatProfileText(cloneProfile()));
    expect(section).toContain(
      '江西理工大学｜2023.02 - 2025.07｜软件工程｜本科；主修课程：C/C++程序设计、Java语言程序设计、数据结构、操作系统、数据库设计、编译原理、软件工程、Android开发、Linux系统编程、Web技术与应用、算法分析与设计、工程数学、离散数学'
    );
  });

  it('主修课程非空时追加课程片段', () => {
    const profile = cloneProfile();
    profile.education = {
      ...profile.education,
      courses: ['数据结构', '软件测试'],
    };

    const section = educationSection(formatProfileText(profile));
    expect(section).toContain('软件工程｜本科；主修课程：数据结构、软件测试');
  });
});
