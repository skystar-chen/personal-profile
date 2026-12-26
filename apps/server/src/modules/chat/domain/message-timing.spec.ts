import { describe, expect, it } from 'vitest';

import { resolveRepliedAt, resolveSentAt } from './message-timing';

describe('消息发送时间与回复时间推导', () => {
  it('用户消息 sentAt 取 createdAt，repliedAt 为 null', () => {
    expect(resolveSentAt({ role: 'user', createdAt: 1798270380000 })).toBe(1798270380000);
    expect(
      resolveRepliedAt({
        role: 'user',
        status: 'completed',
        updatedAt: 1798270392000,
      })
    ).toBeNull();
  });

  it('助手 streaming 消息 repliedAt 为 null 且 sentAt 为 null', () => {
    expect(resolveSentAt({ role: 'assistant', createdAt: 1798270380001 })).toBeNull();
    expect(
      resolveRepliedAt({
        role: 'assistant',
        status: 'streaming',
        updatedAt: 1798270380001,
      })
    ).toBeNull();
  });

  it('助手 completed/aborted/failed 消息 repliedAt 取 updatedAt', () => {
    for (const status of ['completed', 'aborted', 'failed'] as const) {
      expect(
        resolveRepliedAt({
          role: 'assistant',
          status,
          updatedAt: 1798270392000,
        })
      ).toBe(1798270392000);
    }
  });

  it('未知角色不返回任何时间', () => {
    const unknownRole = 'system' as unknown as 'user';
    expect(resolveSentAt({ role: unknownRole, createdAt: 1798270380000 })).toBeNull();
    expect(
      resolveRepliedAt({
        role: unknownRole,
        status: 'completed',
        updatedAt: 1798270392000,
      })
    ).toBeNull();
  });
});
