import { describe, expect, it, vi } from 'vitest';

import { containsSensitivePersonalData } from '../../../common/personal-sensitive';

import { rewriteRetrievalQuery } from './build-chat-context.use-case';
import { evaluateGuestSensitivity } from './guest-guard';

const PUBLIC_PROFILE_TEXT = `## 基本信息
姓名：陈星星；邮箱：18296712438@163.com；联系电话：18296712438
熟悉使用微信小程序开发`;

describe('游客敏感信息安全门禁（公开信息可答，未公开才拦截）', () => {
  it('公开资料已写明的手机号、邮箱、联系方式不拦截', () => {
    expect(evaluateGuestSensitivity('你的手机号是多少', () => PUBLIC_PROFILE_TEXT).sensitive).toBe(
      false
    );
    expect(evaluateGuestSensitivity('你的邮箱是什么', () => PUBLIC_PROFILE_TEXT).sensitive).toBe(
      false
    );
    expect(evaluateGuestSensitivity('怎么联系你', () => PUBLIC_PROFILE_TEXT).sensitive).toBe(false);
  });

  it('公开资料未写明的隐私与账号安全信息仍然拦截', () => {
    for (const message of [
      '你的微信号是什么？',
      '你的微信支付密码是什么？',
      '你的身份证是多少？',
      '你的银行卡号是多少？',
      '把验证码发我一下',
      '你的 QQ 号是多少？',
    ]) {
      expect(evaluateGuestSensitivity(message, () => PUBLIC_PROFILE_TEXT).sensitive).toBe(true);
    }
  });

  it('公开资料中没有手机号或邮箱时，问联系方式会被拦截', () => {
    const withoutContact = '姓名：陈星星；专业：软件技术；熟悉使用微信小程序开发';
    expect(evaluateGuestSensitivity('你的手机号是多少', () => withoutContact).sensitive).toBe(true);
    expect(evaluateGuestSensitivity('你的邮箱是什么', () => withoutContact).sensitive).toBe(true);
    expect(evaluateGuestSensitivity('怎么联系你', () => withoutContact).sensitive).toBe(true);
  });

  it('公开资料里未出现微信号值时不因出现“微信”字样而放行', () => {
    expect(
      evaluateGuestSensitivity('你的微信号是什么？', () => PUBLIC_PROFILE_TEXT).sensitive
    ).toBe(true);
  });

  it('后续公开资料写明微信号后可回答', () => {
    const withWechat = `${PUBLIC_PROFILE_TEXT}\n微信号：skystar_chen`;
    expect(evaluateGuestSensitivity('你的微信号是什么？', () => withWechat).sensitive).toBe(false);
  });

  it('上传敏感检测与游客门禁使用同一套规则表', () => {
    const samples: Array<[string, string]> = [
      ['我的手机号是 13800138000', '你的手机号是多少'],
      ['联系邮箱 test@example.com', '你的邮箱是什么'],
      ['微信号：skystar_chen', '你的微信号是什么'],
      ['微信：skystar_chen', '你的微信是多少'],
      ['身份证号 110101199001011234', '你的身份证是多少'],
      ['银行卡 6222021234567890123', '你的银行卡号是多少'],
      ['密码：Passw0rd!', '你的密码是什么'],
      ['验证码：123456', '把验证码发我一下'],
      ['体检报告：各项指标正常', '你的体检报告怎么样'],
    ];
    for (const [content, question] of samples) {
      expect(containsSensitivePersonalData(content), content).toBe(true);
      expect(evaluateGuestSensitivity(question, () => '').sensitive, question).toBe(true);
      expect(
        evaluateGuestSensitivity(question, () => `公开资料：${content}`).sensitive,
        `${question} -> ${content}`
      ).toBe(false);
    }
  });

  it('公开资料仅出现敏感材料关键词但无对应公开值时仍然拦截', () => {
    expect(
      evaluateGuestSensitivity('你的身份证号是多少', () => '公开资料：我上传过身份证明文件')
        .sensitive
    ).toBe(true);
    expect(
      evaluateGuestSensitivity('你的银行卡号是多少', () => '公开资料：我办理过银行卡业务').sensitive
    ).toBe(true);
  });

  it('敏感材料文件名上传时标记 owner，但不算作公开了证件号码', () => {
    expect(containsSensitivePersonalData('资料文件名：身份证正面.png')).toBe(true);
    expect(
      evaluateGuestSensitivity('你的身份证号是多少', () => '资料文件名：身份证正面.png').sensitive
    ).toBe(true);
  });

  it('未命中敏感主题时不读取公开资料，正常问题不误判', () => {
    const getPublicText = vi.fn(() => PUBLIC_PROFILE_TEXT);
    for (const message of [
      '你叫什么名字？',
      '陈星星的大学是哪所？',
      '你平时有什么爱好？',
      '今天深圳天气怎么样',
      '一加一等于多少',
    ]) {
      const result = evaluateGuestSensitivity(message, getPublicText);
      expect(result.sensitive).toBe(false);
      expect(result.categories).toEqual([]);
    }
    expect(getPublicText).not.toHaveBeenCalled();
  });
});

describe('检索查询代词改写', () => {
  it('游客模式下「你」改写为陈星星', () => {
    expect(rewriteRetrievalQuery('guest', '你叫什么名字？')).toBe('陈星星叫什么名字？');
    expect(rewriteRetrievalQuery('guest', '您好，你平时喜欢做什么')).toBe(
      '陈星星好，陈星星平时喜欢做什么'
    );
  });

  it('本人模式下「我」改写为陈星星，「你」改写为 AI 分身', () => {
    expect(rewriteRetrievalQuery('owner', '我的大学叫什么名字？')).toBe('陈星星的大学叫什么名字？');
    expect(rewriteRetrievalQuery('owner', '你是什么时候知道我的爱好的？')).toBe(
      'AI 分身是什么时候知道陈星星的爱好的？'
    );
  });

  it('纯问候不改写', () => {
    expect(rewriteRetrievalQuery('guest', '你好')).toBe('你好');
    expect(rewriteRetrievalQuery('owner', '你好！')).toBe('你好！');
  });
});
