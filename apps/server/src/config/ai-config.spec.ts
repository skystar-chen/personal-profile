import { describe, expect, it, vi } from 'vitest';

import {
  loadAiConfig,
  parseWebSearchProviderMode,
  resolveWebSearchProviderKind,
} from './ai-config';

describe('联网搜索配置解析', () => {
  it('loadAiConfig 默认 auto 且无 Tavily 密钥', () => {
    const config = loadAiConfig({});
    expect(config.webSearchProvider).toBe('auto');
    expect(config.tavilyApiKey).toBe('');
  });

  it('loadAiConfig 读取 WEB_SEARCH_PROVIDER 与 TAVILY_API_KEY 并忽略大小写与空白', () => {
    const config = loadAiConfig({ WEB_SEARCH_PROVIDER: ' Bing ', TAVILY_API_KEY: ' tvly-key ' });
    expect(config.webSearchProvider).toBe('bing');
    expect(config.tavilyApiKey).toBe('tvly-key');
  });

  it('非法 WEB_SEARCH_PROVIDER 回落 off 并告警', () => {
    const warn = vi.fn();
    expect(parseWebSearchProviderMode('google', warn)).toBe('off');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('auto 无密钥选择 bing，有密钥选择 tavily', () => {
    expect(
      resolveWebSearchProviderKind({ webSearchProvider: 'auto', tavilyApiKey: '' }, vi.fn())
    ).toBe('bing');
    expect(
      resolveWebSearchProviderKind({ webSearchProvider: 'auto', tavilyApiKey: 'tvly-key' }, vi.fn())
    ).toBe('tavily');
  });

  it('显式 bing / tavily / off 解析正确', () => {
    expect(
      resolveWebSearchProviderKind({ webSearchProvider: 'bing', tavilyApiKey: '' }, vi.fn())
    ).toBe('bing');
    expect(
      resolveWebSearchProviderKind({ webSearchProvider: 'tavily', tavilyApiKey: 'k' }, vi.fn())
    ).toBe('tavily');
    expect(
      resolveWebSearchProviderKind({ webSearchProvider: 'off', tavilyApiKey: 'k' }, vi.fn())
    ).toBeNull();
  });

  it('显式指定 tavily 但缺少密钥时回落 null 并告警', () => {
    const warn = vi.fn();
    expect(
      resolveWebSearchProviderKind({ webSearchProvider: 'tavily', tavilyApiKey: '' }, warn)
    ).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('非法模式直接传入解析函数也回落 null 并告警', () => {
    const warn = vi.fn();
    expect(
      resolveWebSearchProviderKind(
        { webSearchProvider: 'google' as 'auto', tavilyApiKey: 'k' },
        warn
      )
    ).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
