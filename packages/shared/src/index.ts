/**
 * 前后端共享的领域与传输类型。
 *
 * 约束：本包只放纯类型 / 枚举 / 常量，禁止引入任何运行时依赖，
 * 保持 web（浏览器）与 server（Node）两侧均可安全消费。
 */

/** 基本信息字段 */
export interface BasicInfo {
  /** 姓名 */
  name: string;
  /** 性别 */
  gender: string;
  /** 年龄 */
  age: number;
  /** 出生年份 */
  birthYear: string;
  /** 学历 */
  education: string;
  /** 专业 */
  major: string;
  /** 工作年限（年） */
  workYears: number;
  /** 现住址 */
  address: string;
  /** 籍贯 */
  hometown: string;
  /** 邮箱 */
  email: string;
  /** 联系电话 */
  phone: string;
}

/** 求职意向 */
export interface JobIntention {
  /** 意向岗位 */
  position: string;
  /** 意向城市 */
  city: string;
}

/** 技能维度分组 */
export type SkillDimension =
  'language' | 'framework' | 'visualization' | 'engineering' | 'multi-platform';

/** 专业技能条目 */
export interface SkillItem {
  /** 技能描述原文 */
  text: string;
  /** 所属维度分组 */
  dimension: SkillDimension;
}

/** 工作经历 */
export interface WorkExperience {
  /** 公司名 */
  company: string;
  /** 职位 */
  position: string;
  /** 起止时间（如 2024.06-2024.12） */
  period: string;
  /** 工作内容描述 */
  description: string;
}

/** 项目经历 */
export interface ProjectExperience {
  /** 项目名称 */
  name: string;
  /** 项目简介 */
  summary: string;
  /** 项目周期 */
  period: string;
  /** 负责模块 */
  modules: string;
  /** 应用技术要点 */
  technologies: string[];
}

/** 教育背景 */
export interface Education {
  /** 学校 */
  school: string;
  /** 起止时间 */
  period: string;
  /** 专业 */
  major: string;
  /** 学历层次（如 本科） */
  degree: string;
  /** 主修课程（可为空数组） */
  courses: string[];
}

/** 简历聚合——GET /api/profile 响应体 */
export interface ResumeProfile {
  /** 基本信息 */
  basicInfo: BasicInfo;
  /** 求职意向 */
  jobIntention: JobIntention;
  /** 专业技能（15 条） */
  skills: SkillItem[];
  /** 工作经验（3 段，倒序） */
  workExperience: WorkExperience[];
  /** 项目经历（5 个） */
  projects: ProjectExperience[];
  /** 教育背景 */
  education: Education;
  /** 自我评价 */
  selfEvaluation: string;
}

export * from './common';
export * from './ai-auth';
export * from './ai-media';
export * from './ai-chat';
export * from './ai-knowledge';
