import type { ChatMessageStatus, ChatRole } from '@personal-profile/shared';

/** 助手消息的终态：进入这些状态后 updatedAt 即为回复完成/终止时刻 */
const TERMINAL_ASSISTANT_STATUSES: readonly ChatMessageStatus[] = [
  'completed',
  'aborted',
  'failed',
];

/** 推导用户消息发送时间：仅用户消息取 createdAt，其他角色返回 null */
export function resolveSentAt(input: { role: ChatRole; createdAt: number }): number | null {
  return input.role === 'user' && Number.isFinite(input.createdAt) ? input.createdAt : null;
}

/** 推导助手消息回复时间：仅助手消息且处于终态时取 updatedAt，流式生成中返回 null */
export function resolveRepliedAt(input: {
  role: ChatRole;
  status: ChatMessageStatus;
  updatedAt: number;
}): number | null {
  if (input.role !== 'assistant' || !TERMINAL_ASSISTANT_STATUSES.includes(input.status)) {
    return null;
  }
  return Number.isFinite(input.updatedAt) ? input.updatedAt : null;
}
