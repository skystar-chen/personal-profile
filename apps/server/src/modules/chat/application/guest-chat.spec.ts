import { GUEST_REFUSAL_TEXT, GUEST_SENSITIVE_REFUSAL_TEXT } from '@personal-profile/shared';
import { describe, expect, it } from 'vitest';

import { DeepSeekClient } from '../infrastructure/deepseek.client';

import { parseGuestInput } from './guest-chat.use-case';

describe('游客对话输入校验', () => {
  it('固定拒绝文案与规格一致', () => {
    expect(GUEST_REFUSAL_TEXT).toBe('只能沟通与我有关的内容哟~');
    expect(GUEST_SENSITIVE_REFUSAL_TEXT).toBe(
      '涉及个人隐私与账号安全的信息，且小主未公开，我不能回答哟~'
    );
  });

  it('合法文本与历史通过校验', () => {
    const parsed = parseGuestInput({
      message: '  陈星星的工作经历有哪些  ',
      history: [{ role: 'user', content: '你好' }],
    });
    expect(parsed.message).toBe('陈星星的工作经历有哪些');
    expect(parsed.history).toHaveLength(1);
  });

  it('携带 attachmentIds 时拒绝', () => {
    expect(() => parseGuestInput({ message: '你好', attachmentIds: ['m1'] })).toThrow(
      '游客模式不支持上传附件'
    );
  });

  it('空消息与超长消息被拒绝', () => {
    expect(() => parseGuestInput({ message: '   ' })).toThrow('消息内容长度需为 1 至 2000 字符');
    expect(() => parseGuestInput({ message: '甲'.repeat(2001) })).toThrow(
      '消息内容长度需为 1 至 2000 字符'
    );
  });

  it('历史超过 20 条被拒绝', () => {
    const history = Array.from({ length: 21 }, () => ({ role: 'user', content: '你好' }));
    expect(() => parseGuestInput({ message: '你好', history })).toThrow('历史消息最多 20 条');
  });

  it('合法发送时间与回复时间被保留', () => {
    const sentAt = Date.now() - 60000;
    const repliedAt = Date.now() - 30000;
    const parsed = parseGuestInput({
      message: '现在有我的音乐偏好记录了吗',
      history: [
        { role: 'user', content: '我喜欢什么音乐', sentAt },
        { role: 'assistant', content: '资料里还没有记录', repliedAt },
      ],
    });
    expect(parsed.history).toEqual([
      { role: 'user', content: '我喜欢什么音乐', sentAt },
      { role: 'assistant', content: '资料里还没有记录', repliedAt },
    ]);
  });

  it('非法时间（负数、小数、字符串、超出未来 60 秒）返回 400', () => {
    const invalidTimes: unknown[] = [-1, 1.5, 'abc', Date.now() + 10 * 60 * 1000, null];
    for (const sentAt of invalidTimes) {
      expect(() =>
        parseGuestInput({
          message: '你好',
          history: [{ role: 'user', content: '你好', sentAt }],
        })
      ).toThrow('历史消息时间格式不正确');
    }
    expect(() =>
      parseGuestInput({
        message: '你好',
        history: [{ role: 'assistant', content: '你好', repliedAt: Date.now() + 10 * 60 * 1000 }],
      })
    ).toThrow('历史消息时间格式不正确');
  });

  it('旧客户端不带时间字段时历史通过校验且时间为 undefined', () => {
    const parsed = parseGuestInput({
      message: '你好',
      history: [
        { role: 'user', content: '你好' },
        { role: 'assistant', content: '你好呀' },
      ],
    });
    expect(parsed.history).toHaveLength(2);
    expect(parsed.history[0]?.sentAt).toBeUndefined();
    expect(parsed.history[0]?.repliedAt).toBeUndefined();
    expect(parsed.history[1]?.sentAt).toBeUndefined();
    expect(parsed.history[1]?.repliedAt).toBeUndefined();
  });

  it('角色与时间字段不匹配时忽略对应时间', () => {
    const now = Date.now() - 1000;
    const parsed = parseGuestInput({
      message: '你好',
      history: [
        { role: 'user', content: '你好', repliedAt: now },
        { role: 'assistant', content: '你好呀', sentAt: now },
      ],
    });
    expect(parsed.history).toEqual([
      { role: 'user', content: '你好' },
      { role: 'assistant', content: '你好呀' },
    ]);
  });
});

describe('游客范围分类器异常处理', () => {
  it('缺少 DeepSeek 密钥时按拒绝处理，不抛出异常', async () => {
    const original = process.env.DEEPSEEK_API_KEY;
    delete process.env.DEEPSEEK_API_KEY;
    try {
      const client = new DeepSeekClient();
      const result = await client.classifyGuestScope('陈星星资料', '今天深圳天气怎么样');
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe('classifier_error');
    } finally {
      if (original !== undefined) {
        process.env.DEEPSEEK_API_KEY = original;
      }
    }
  });
});
