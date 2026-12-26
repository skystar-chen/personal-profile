import { describe, expect, it } from 'vitest';

import {
  SafeLinkFetcher,
  decodeHtmlBuffer,
  detectCharset,
  isPrivateAddress,
  selectPublicAddresses,
} from './safe-link-fetcher';

describe('isPrivateAddress', () => {
  it('拒绝回环、私网、链路本地与未指定地址', () => {
    for (const address of [
      '127.0.0.1',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.1.1',
      '169.254.169.254',
      '0.0.0.0',
      '::1',
      '::',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      '::ffff:127.0.0.1',
    ]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
  });

  it('放行公网地址', () => {
    for (const address of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700:4700::1111']) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });
});

describe('selectPublicAddresses', () => {
  it('公网地址按 IPv4 优先排序，保留全部地址供 all=true 的 lookup 返回数组', () => {
    const selected = selectPublicAddresses([
      { address: '2606:4700:10::6814:179a', family: 6 },
      { address: '104.20.23.154', family: 4 },
      { address: '172.66.147.243', family: 4 },
    ]);
    expect(selected).toEqual([
      { address: '104.20.23.154', family: 4 },
      { address: '172.66.147.243', family: 4 },
      { address: '2606:4700:10::6814:179a', family: 6 },
    ]);
  });

  it('解析结果为空或包含任一内网地址时返回 null', () => {
    expect(selectPublicAddresses([])).toBeNull();
    expect(
      selectPublicAddresses([
        { address: '104.20.23.154', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ])
    ).toBeNull();
    expect(selectPublicAddresses([{ address: '::1', family: 6 }])).toBeNull();
  });
});

describe('字符集识别与解码', () => {
  // 「深圳天气」的 GBK 字节
  const GBK_SAMPLE = Buffer.from([0xc9, 0xee, 0xdb, 0xda, 0xcc, 0xec, 0xc6, 0xf8]);

  it('优先读取 Content-Type 的 charset，其次读取 meta 声明，否则默认 utf-8', () => {
    const empty = Buffer.from('');
    expect(detectCharset(empty, 'text/html; charset=GBK')).toBe('gbk');
    expect(detectCharset(empty, 'text/html')).toBe('utf-8');
    const meta = Buffer.from('<html><head><meta charset="gb2312"></head></html>', 'latin1');
    expect(detectCharset(meta, 'text/html')).toBe('gb2312');
  });

  it('GBK/GB2312 页面按 GB18030 解码，不出现乱码', () => {
    expect(decodeHtmlBuffer(GBK_SAMPLE, 'text/html; charset=gbk')).toBe('深圳天气');
    const html = Buffer.concat([
      Buffer.from(
        '<html><head><meta http-equiv="Content-Type" content="text/html; charset=gbk"></head><body>',
        'latin1'
      ),
      GBK_SAMPLE,
      Buffer.from('</body></html>', 'latin1'),
    ]);
    expect(decodeHtmlBuffer(html, 'text/html')).toContain('深圳天气');
  });

  it('未知字符集回退 utf-8', () => {
    expect(decodeHtmlBuffer(Buffer.from('深圳天气', 'utf8'), 'text/html; charset=x-unknown')).toBe(
      '深圳天气'
    );
  });
});

describe('SafeLinkFetcher', () => {
  it('拒绝非 http/https 协议', async () => {
    const fetcher = new SafeLinkFetcher();
    await expect(fetcher.fetchPublicHtml('file:///etc/passwd')).rejects.toThrow(
      '仅支持 http 与 https 链接'
    );
  });

  it('拒绝回环地址，不发起真实请求', async () => {
    const fetcher = new SafeLinkFetcher();
    await expect(fetcher.fetchPublicHtml('http://127.0.0.1:9/secret')).rejects.toThrow(
      '禁止访问内网或回环地址'
    );
  });
});
