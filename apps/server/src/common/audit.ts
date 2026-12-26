import { v7 as uuidv7 } from 'uuid';

import type { AuditActor, AuditFields } from '@personal-profile/shared';

/** 系统操作人：定时任务与启动初始化使用 */
export const SYSTEM_ACTOR: AuditActor = { id: 'system', name: '系统' };

/** 生成 UUIDv7 唯一标识 */
export function newId(): string {
  return uuidv7();
}

/** 当前毫秒时间戳 */
export function nowMs(): number {
  return Date.now();
}

/** 创建记录时的通用审计字段 */
export function createAuditFields(actor: AuditActor, now: number = nowMs()): AuditFields {
  return {
    id: newId(),
    createdById: actor.id,
    createdByName: actor.name,
    createdAt: now,
    updatedById: actor.id,
    updatedByName: actor.name,
    updatedAt: now,
  };
}

/** 更新记录时的通用审计字段（不包含 id 与 created*） */
export function updateAuditFields(
  actor: AuditActor,
  now: number = nowMs()
): Pick<AuditFields, 'updatedById' | 'updatedByName' | 'updatedAt'> {
  return {
    updatedById: actor.id,
    updatedByName: actor.name,
    updatedAt: now,
  };
}

/** 本人账号转审计操作人 */
export function ownerActor(account: { id: string; displayName: string }): AuditActor {
  return { id: account.id, name: account.displayName };
}
