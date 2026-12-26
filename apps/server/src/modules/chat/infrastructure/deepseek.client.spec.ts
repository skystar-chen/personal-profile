import http from 'node:http';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DeepSeekClient } from './deepseek.client';

interface CapturedRequest {
  model: string;
  stream: boolean;
  messages: Array<{ role: string; content: string }>;
}

function captureMessages(body: {
  messages?: Array<{ role?: unknown; content?: unknown }>;
}): Array<{ role: string; content: string }> {
  if (!Array.isArray(body.messages)) {
    return [];
  }
  return body.messages
    .filter((message) => typeof message.role === 'string' && typeof message.content === 'string')
    .map((message) => ({ role: message.role as string, content: message.content as string }));
}

describe('DeepSeek 模型优先策略', () => {
  const requests: CapturedRequest[] = [];
  let server: http.Server;
  let baseUrl = '';
  const savedEnv: Record<string, string | undefined> = {};

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => {
        raw += chunk.toString();
      });
      req.on('end', () => {
        const body = JSON.parse(raw) as {
          model?: string;
          stream?: boolean;
          messages?: Array<{ role?: unknown; content?: unknown }>;
        };
        const model = body.model ?? '';
        const messages = captureMessages(body);
        requests.push({ model, stream: body.stream === true, messages });
        if (model !== 'deepseek-chat') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'Model Not Exist' } }));
          return;
        }
        if (body.stream) {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.write('data: {"choices":[{"delta":{"content":"你好"}}]}\n\n');
          res.write('data: {"choices":[{"delta":{"content":"呀"}}]}\n\n');
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }
        const isGuestClassification = messages.some((message) =>
          message.content.includes('访客问题：')
        );
        const content = isGuestClassification
          ? '{"allowed":true,"sensitive":false,"reason":"关于陈星星的喜好"}'
          : '{"ok":true}';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content } }] }));
      });
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address();
    if (typeof address === 'object' && address) {
      baseUrl = `http://127.0.0.1:${address.port}`;
    }
    savedEnv.DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
    savedEnv.DEEPSEEK_BASE_URL = process.env.DEEPSEEK_BASE_URL;
    savedEnv.DEEPSEEK_CHAT_MODEL = process.env.DEEPSEEK_CHAT_MODEL;
    savedEnv.DEEPSEEK_FALLBACK_CHAT_MODEL = process.env.DEEPSEEK_FALLBACK_CHAT_MODEL;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    process.env.DEEPSEEK_BASE_URL = baseUrl;
    delete process.env.DEEPSEEK_CHAT_MODEL;
    delete process.env.DEEPSEEK_FALLBACK_CHAT_MODEL;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('主模型 deepseek-flash 不可用时自动回退 deepseek-chat，并缓存可用模型', async () => {
    requests.length = 0;
    const client = new DeepSeekClient();
    const first = await client.completeJson<{ ok: boolean }>('sys', 'hi');
    expect(first.ok).toBe(true);
    expect(requests.map((item) => item.model)).toEqual(['deepseek-flash', 'deepseek-chat']);

    requests.length = 0;
    const second = await client.completeJson<{ ok: boolean }>('sys', 'again');
    expect(second.ok).toBe(true);
    expect(requests.map((item) => item.model)).toEqual(['deepseek-chat']);
  });

  it('流式问答同样在主模型不可用时回退', async () => {
    requests.length = 0;
    const client = new DeepSeekClient();
    const deltas: string[] = [];
    const text = await client.streamChat(
      [{ role: 'user', content: '你好' }],
      new AbortController().signal,
      (delta) => {
        deltas.push(delta);
      }
    );
    expect(text).toBe('你好呀');
    expect(deltas).toEqual(['你好', '呀']);
    expect(requests.map((item) => item.model)).toEqual(['deepseek-flash', 'deepseek-chat']);

    requests.length = 0;
    await client.streamChat(
      [{ role: 'user', content: '再来' }],
      new AbortController().signal,
      () => {
        // 无需处理增量
      }
    );
    expect(requests.map((item) => item.model)).toEqual(['deepseek-chat']);
  });

  it('分类器读取公开资料目录与超过前 2500 字的正文，并明确资料未记录也按话题放行', async () => {
    requests.length = 0;
    const client = new DeepSeekClient();
    const reference = [
      '【公开资料目录】',
      '- 长期记忆：我还喜欢听音乐，爱听的歌有：后来、此生不换',
      '',
      '简'.repeat(3000),
      '公开邮箱：test@example.com',
    ].join('\n');
    const result = await client.classifyGuestScope(reference, '你喜欢听什么歌？给我放一首');
    expect(result).toEqual({
      allowed: true,
      sensitive: false,
      reason: '关于陈星星的喜好',
    });
    const captured = requests.at(-1);
    expect(captured?.model).toBe('deepseek-chat');
    const systemPrompt =
      captured?.messages.find((message) => message.role === 'system')?.content ?? '';
    const userPrompt = captured?.messages.find((message) => message.role === 'user')?.content ?? '';
    expect(systemPrompt).toContain('不要求公开资料中已有记录');
    expect(systemPrompt).toContain('「你喜欢听什么歌」「给我放一首」');
    expect(systemPrompt).toContain('不是菜谱或音乐百科');
    expect(userPrompt).toContain('我还喜欢听音乐，爱听的歌有：后来、此生不换');
    expect(userPrompt).toContain('公开邮箱：test@example.com');
    expect(userPrompt).toContain('你喜欢听什么歌？给我放一首');
  });
});

describe('DeepSeek JSON 输出截断与非法 JSON 重试', () => {
  interface MockResponseBody {
    finish_reason: string;
    content: string;
  }

  let server: http.Server;
  let baseUrl = '';
  const budgets: number[] = [];
  let queuedResponses: MockResponseBody[] = [];
  const savedEnv: Record<string, string | undefined> = {};

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => {
        raw += chunk.toString();
      });
      req.on('end', () => {
        const body = JSON.parse(raw) as { max_tokens?: number };
        budgets.push(body.max_tokens ?? 0);
        const next = queuedResponses.shift() ?? {
          finish_reason: 'stop',
          content: '{"ok":true}',
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [{ finish_reason: next.finish_reason, message: { content: next.content } }],
          })
        );
      });
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address();
    if (typeof address === 'object' && address) {
      baseUrl = `http://127.0.0.1:${address.port}`;
    }
    savedEnv.DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
    savedEnv.DEEPSEEK_BASE_URL = process.env.DEEPSEEK_BASE_URL;
    savedEnv.DEEPSEEK_CHAT_MODEL = process.env.DEEPSEEK_CHAT_MODEL;
    savedEnv.DEEPSEEK_FALLBACK_CHAT_MODEL = process.env.DEEPSEEK_FALLBACK_CHAT_MODEL;
    process.env.DEEPSEEK_API_KEY = 'test-key';
    process.env.DEEPSEEK_BASE_URL = baseUrl;
    delete process.env.DEEPSEEK_CHAT_MODEL;
    delete process.env.DEEPSEEK_FALLBACK_CHAT_MODEL;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('finish_reason=length 时提升 max_tokens 重试并成功返回', async () => {
    budgets.length = 0;
    queuedResponses = [
      { finish_reason: 'length', content: '{"ok":' },
      { finish_reason: 'stop', content: '{"ok":true}' },
    ];
    const client = new DeepSeekClient();
    const result = await client.completeJson<{ ok: boolean }>('sys', '截断重试');
    expect(result).toEqual({ ok: true });
    expect(budgets).toEqual([2000, 4000]);
  });

  it('首次非法 JSON 时提升 max_tokens 重试成功', async () => {
    budgets.length = 0;
    queuedResponses = [
      { finish_reason: 'stop', content: '{"ok":' },
      { finish_reason: 'stop', content: '{"ok":true}' },
    ];
    const client = new DeepSeekClient();
    const result = await client.completeJson<{ ok: boolean }>('sys', '非法 JSON');
    expect(result).toEqual({ ok: true });
    expect(budgets).toEqual([2000, 4000]);
  });

  it('连续 3 次截断时抛出包含截断原因的错误', async () => {
    budgets.length = 0;
    queuedResponses = [
      { finish_reason: 'length', content: '' },
      { finish_reason: 'length', content: '{"ok":' },
      { finish_reason: 'length', content: '{"ok":' },
    ];
    const client = new DeepSeekClient();
    await expect(client.completeJson('sys', '持续截断')).rejects.toThrow('输出被截断');
    expect(budgets).toEqual([2000, 4000, 8000]);
  });

  it('连续 3 次非法 JSON 时抛出包含非法 JSON 原因的错误', async () => {
    budgets.length = 0;
    queuedResponses = [
      { finish_reason: 'stop', content: 'not-json' },
      { finish_reason: 'stop', content: 'not-json' },
      { finish_reason: 'stop', content: 'not-json' },
    ];
    const client = new DeepSeekClient();
    await expect(client.completeJson('sys', '持续非法')).rejects.toThrow('非法 JSON');
    expect(budgets).toEqual([2000, 4000, 8000]);
  });
});
