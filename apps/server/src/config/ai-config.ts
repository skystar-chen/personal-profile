import fs from 'fs';
import path from 'path';

/** 联网搜索提供方配置项：auto 按密钥自动选择，off 关闭 */
export type WebSearchProviderMode = 'auto' | 'bing' | 'tavily' | 'off';

const WEB_SEARCH_PROVIDER_MODES: readonly WebSearchProviderMode[] = [
  'auto',
  'bing',
  'tavily',
  'off',
];

/** AI 运行时配置（全部来自环境变量，不在代码中硬编码密钥） */
export interface AiConfig {
  serverRoot: string;
  deepseekApiKey: string;
  deepseekBaseUrl: string;
  deepseekChatModel: string;
  deepseekFallbackChatModel: string;
  ownerUsername: string;
  ownerPassword: string;
  ownerDisplayName: string;
  ollamaBaseUrl: string;
  embeddingModel: string;
  embeddingDimension: number;
  aiDbPath: string;
  mediaRoot: string;
  wikiCompileCron: string;
  wikiCompileEnabled: boolean;
  /** 联网搜索提供方模式（本人模式 AI 工具使用） */
  webSearchProvider: WebSearchProviderMode;
  /** Tavily Search API Key（可选，仅 tavily 模式需要） */
  tavilyApiKey: string;
  tz: string;
  corsOrigin: string;
  nodeEnv: string;
}

/** 从编译产物目录向上查找包含 package.json 的 server 包根 */
export function findServerRoot(startDir: string = __dirname): string {
  let dir = startDir;
  while (!fs.existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) {
      return process.cwd();
    }
    dir = parent;
  }
  return dir;
}

function clean(value: string | undefined): string {
  return (value ?? '').trim();
}

function resolveFromRoot(root: string, value: string | undefined, fallback: string): string {
  const raw = clean(value) || fallback;
  return path.isAbsolute(raw) ? raw : path.resolve(root, raw);
}

/** 解析 WEB_SEARCH_PROVIDER：缺省为 auto，非法值回落 off 并告警 */
export function parseWebSearchProviderMode(
  raw: string | undefined,
  warn: (message: string) => void = console.warn
): WebSearchProviderMode {
  const value = clean(raw).toLowerCase();
  if (!value) {
    return 'auto';
  }
  if ((WEB_SEARCH_PROVIDER_MODES as readonly string[]).includes(value)) {
    return value as WebSearchProviderMode;
  }
  warn(`[config] WEB_SEARCH_PROVIDER=${value} 非法，已按 off 关闭联网搜索`);
  return 'off';
}

/**
 * 解析实际生效的搜索提供方：
 * - auto：配置了 TAVILY_API_KEY 用 tavily，否则用 bing
 * - bing / tavily：显式指定；tavily 缺密钥时回落 off（返回 null）并告警
 * - off 或非法值：返回 null（关闭联网）
 */
export function resolveWebSearchProviderKind(
  config: Pick<AiConfig, 'webSearchProvider' | 'tavilyApiKey'>,
  warn: (message: string) => void = console.warn
): 'bing' | 'tavily' | null {
  switch (config.webSearchProvider) {
    case 'auto':
      return config.tavilyApiKey ? 'tavily' : 'bing';
    case 'bing':
      return 'bing';
    case 'tavily':
      if (config.tavilyApiKey) {
        return 'tavily';
      }
      warn('[config] WEB_SEARCH_PROVIDER=tavily 但未配置 TAVILY_API_KEY，已关闭联网搜索');
      return null;
    case 'off':
      return null;
    default:
      warn('[config] WEB_SEARCH_PROVIDER 取值非法，已关闭联网搜索');
      return null;
  }
}

/** 读取 AI 配置；每次调用读取当前 process.env，便于测试注入 */
export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  const serverRoot = findServerRoot();
  const deepseekChatModel = clean(env.DEEPSEEK_CHAT_MODEL) || 'deepseek-flash';
  return {
    serverRoot,
    deepseekApiKey: clean(env.DEEPSEEK_API_KEY),
    deepseekBaseUrl: (clean(env.DEEPSEEK_BASE_URL) || 'https://api.deepseek.com').replace(
      /\/+$/,
      ''
    ),
    deepseekChatModel,
    // 主模型不可用时自动回退到 deepseek-chat；显式配置了其他备选模型时优先用配置值
    deepseekFallbackChatModel:
      clean(env.DEEPSEEK_FALLBACK_CHAT_MODEL) ||
      (deepseekChatModel === 'deepseek-chat' ? '' : 'deepseek-chat'),
    ownerUsername: clean(env.OWNER_USERNAME),
    ownerPassword: env.OWNER_PASSWORD ?? '',
    ownerDisplayName: clean(env.OWNER_DISPLAY_NAME) || '陈星星',
    ollamaBaseUrl: (clean(env.OLLAMA_BASE_URL) || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
    embeddingModel: clean(env.EMBEDDING_MODEL) || 'bge-m3',
    embeddingDimension: 1024,
    aiDbPath: resolveFromRoot(serverRoot, env.AI_DB_PATH, 'data/ai.db'),
    mediaRoot: resolveFromRoot(serverRoot, env.MEDIA_ROOT, 'data/media'),
    wikiCompileCron: clean(env.WIKI_COMPILE_CRON) || '0 3 * * 1',
    wikiCompileEnabled: clean(env.WIKI_COMPILE_ENABLED).toLowerCase() !== 'false',
    webSearchProvider: parseWebSearchProviderMode(env.WEB_SEARCH_PROVIDER),
    tavilyApiKey: clean(env.TAVILY_API_KEY),
    tz: clean(env.TZ) || 'Asia/Shanghai',
    corsOrigin: clean(env.CORS_ORIGIN),
    nodeEnv: clean(env.NODE_ENV) || 'development',
  };
}

/** 在主进程启动早期加载 apps/server/.env（存在时），使 initializeAiDatabase 可用环境变量 */
export function loadRuntimeEnvFile(): void {
  const envPath = path.join(findServerRoot(), '.env');
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // 忽略格式错误的 .env，由后续启动日志与接口降级暴露问题
    }
  }
}
