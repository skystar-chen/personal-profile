/** 通用审计字段：全部业务表统一包含，时间统一为毫秒时间戳 */
export interface AuditFields {
  id: string;
  createdById: string;
  createdByName: string;
  createdAt: number;
  updatedById: string;
  updatedByName: string;
  updatedAt: number;
}

/** 操作人（用于写入审计字段） */
export interface AuditActor {
  id: string;
  name: string;
}

/** 知识可见性：public 对游客与本人可见，owner 仅本人可见 */
export type Visibility = 'public' | 'owner';

/** 系统任务操作人 */
export const SYSTEM_ACTOR: AuditActor = { id: 'system', name: '系统' };

/** 游客范围门禁固定拒绝文案 */
export const GUEST_REFUSAL_TEXT = '只能沟通与我有关的内容哟~';

/** 游客询问个人敏感安全信息时的固定拒绝文案 */
export const GUEST_SENSITIVE_REFUSAL_TEXT =
  '涉及个人隐私与账号安全的信息，且小主未公开，我不能回答哟~';

/** 单文件上传上限：100MB */
export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

/** 单条消息关联附件上限 */
export const MAX_ATTACHMENTS_PER_MESSAGE = 5;

/** 单次批量选择附件上限 */
export const MAX_ATTACHMENTS_PER_BATCH = 5;
