/**
 * 前后端共享的领域与传输类型。
 *
 * 约束：本包只放纯类型 / 枚举 / 常量，禁止引入任何运行时依赖，
 * 保持 web（浏览器）与 server（Node）两侧均可安全消费。
 */

/** 个人简介摘要 */
export interface ProfileSummary {
  name: string;
  title: string;
  bio: string;
  location: string;
}

/** 服务/能力项 */
export interface ServiceItem {
  key: string;
  title: string;
  description: string;
}

/** 联系渠道 */
export type ContactChannel = 'email' | 'github' | 'wechat';

/** 联系方式 */
export interface ContactInfo {
  channel: ContactChannel;
  label: string;
  value: string;
}

/** GET /api/profile 响应体 */
export interface ProfileResponse {
  summary: ProfileSummary;
  services: ServiceItem[];
  contacts: ContactInfo[];
}
