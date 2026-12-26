import { describe, expect, it } from 'vitest';

import {
  containsSensitivePersonalData,
  requestsPrivateVisibility,
  resolveContentVisibility,
} from './personal-sensitive';

describe('个人敏感信息与上传可见性判定', () => {
  it('普通头像、音频、视频说明默认公开', () => {
    expect(resolveContentVisibility({ text: '这是我经常用的头像照片' })).toBe('public');
    expect(
      resolveContentVisibility({ text: '这首歌我挺喜欢听的', fileName: 'Kuroba-星茶会.mp3' })
    ).toBe('public');
    expect(
      resolveContentVisibility({
        text: '这是我网上随便下载的一个关于照相机的视频',
        fileName: '15265709_3840_2160_60fps.mp4',
      })
    ).toBe('public');
  });

  it('明确说明不公开时标记 owner', () => {
    for (const text of [
      '这张照片不公开',
      '仅自己可见',
      '这份资料要保密',
      '不要外传，内部资料',
      '别公开这个附件',
    ]) {
      expect(requestsPrivateVisibility(text)).toBe(true);
      expect(resolveContentVisibility({ text })).toBe('owner');
    }
  });

  it('说明或正文包含手机号、邮箱、证件、银行卡、账号密码等敏感值标记 owner', () => {
    for (const text of [
      '我的手机号是 13800138000',
      '联系邮箱 test@example.com',
      '身份证号 110101199001011234',
      '银行卡 6222021234567890123',
      '微信号：skystar_chen',
      'QQ 号 123456789',
      '密码：Passw0rd!',
    ]) {
      expect(containsSensitivePersonalData(text)).toBe(true);
      expect(resolveContentVisibility({ text })).toBe('owner');
    }
  });

  it('敏感证件与隐私材料文件名或抽取正文标记 owner', () => {
    for (const fileName of [
      '身份证正面.png',
      '2023年个人所得税纳税申报表.doc',
      '教育部学籍在线验证报告.pdf',
      'authenticator.txt',
    ]) {
      expect(resolveContentVisibility({ text: '这是资料', fileName })).toBe('owner');
    }
    expect(
      resolveContentVisibility({
        text: '附件上传验证',
        fileName: 'report.pdf',
        extractedText: '本人联系电话：0755-12345678',
      })
    ).toBe('owner');
  });

  it('验证码与微信简写同样判定为敏感', () => {
    expect(containsSensitivePersonalData('验证码：123456')).toBe(true);
    expect(resolveContentVisibility({ text: '验证码：123456' })).toBe('owner');
    expect(containsSensitivePersonalData('微信：skystar_chen')).toBe(true);
    expect(resolveContentVisibility({ text: '微信：skystar_chen' })).toBe('owner');
  });

  it('疑似普通文件名与说明不会误判为敏感', () => {
    expect(
      resolveContentVisibility({ text: '附件上传验证', fileName: 'sales-order-template.xlsx' })
    ).toBe('public');
    expect(resolveContentVisibility({ text: '我的大学是深圳职业技术大学' })).toBe('public');
  });
});
