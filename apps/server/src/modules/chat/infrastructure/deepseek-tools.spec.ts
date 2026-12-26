import http from 'node:http';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  DeepSeekClient,
  ToolsUnsupportedError,
  type LlmMessage,
  type LlmToolDefinition,
} from './deepseek.client';

type Behavior =
  'tool-stream' | 'primary-unsupported' | 'all-unsupported' | 'regression' | 'wire-check';

interface CapturedRequest {
  model: string;
  messages: Array<Record<string, unknown>>;
  tools?: unknown;
  toolChoice?: unknown;
  stream?: boolean;
}

const TOOLS: LlmToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: '联网搜索',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query'],
      },
    },
  },
];

describe('DeepSeek 流式工具调用', () => {
  const requests: CapturedRequest[] = [];
  let behavior: Behavior = 'tool-stream';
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
          messages?: Array<Record<string, unknown>>;
          tools?: unknown;
          tool_choice?: unknown;
        };
        const model = body.model ?? '';
        requests.push({
          model,
          messages: body.messages ?? [],
          tools: body.tools,
          toolChoice: body.tool_choice,
          stream: body.stream,
        });
        const json = (status: number, payload: unknown): void => {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(payload));
        };
        const writeStream = (chunks: string[]): void => {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          for (const payload of chunks) {
            res.write(`data: ${payload}\n\n`);
          }
          res.write('data: [DONE]\n\n');
          res.end();
        };

        if (behavior === 'primary-unsupported') {
          if (model !== 'deepseek-chat') {
            json(400, { error: { message: 'tools are not supported by this model' } });
            return;
          }
          writeStream([JSON.stringify({ choices: [{ delta: { content: '备用模型回答' } }] })]);
          return;
        }
        if (behavior === 'all-unsupported') {
          json(400, { error: { message: 'function calling is not supported' } });
          return;
        }
        if (behavior === 'regression') {
          if (model !== 'deepseek-chat') {
            json(400, { error: { message: 'Model Not Exist' } });
            return;
          }
          writeStream([
            JSON.stringify({ choices: [{ delta: { content: '你好' } }] }),
            JSON.stringify({ choices: [{ delta: { content: '呀' } }] }),
          ]);
          return;
        }
        if (behavior === 'tool-stream') {
          writeStream([
            JSON.stringify({ choices: [{ delta: { content: '我先查一下' } }] }),
            JSON.stringify({
              choices: [
                {
                  delta: {
                    tool_calls: [
                      {
                        index: 0,
                        id: 'call_1',
                        type: 'function',
                        function: { name: 'web_', arguments: '{"que' },
                      },
                    ],
                  },
                },
              ],
            }),
            JSON.stringify({
              choices: [
                {
                  delta: {
                    tool_calls: [
                      { index: 0, function: { name: 'search', arguments: 'ry":"上海天气"}' } },
                    ],
                  },
                },
              ],
            }),
            JSON.stringify({
              choices: [
                {
                  delta: {
                    tool_calls: [
                      {
                        index: 1,
                        id: 'call_2',
                        type: 'function',
                        function: {
                          name: 'fetch_url',
                          arguments: '{"url":"https://example.com"}',
                        },
                      },
                    ],
                  },
                },
              ],
            }),
          ]);
          return;
        }
        writeStream([JSON.stringify({ choices: [{ delta: { content: 'ok' } }] })]);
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

  beforeEach(() => {
    requests.length = 0;
    behavior = 'tool-stream';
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

  it('流式累积文本增量并拼接分片的工具调用参数', async () => {
    const client = new DeepSeekClient();
    const deltas: string[] = [];
    const result = await client.streamChatWithTools(
      [{ role: 'user', content: '查一下上海天气' }],
      TOOLS,
      new AbortController().signal,
      (delta) => {
        deltas.push(delta);
      }
    );
    expect(deltas).toEqual(['我先查一下']);
    expect(result.content).toBe('我先查一下');
    expect(result.toolCalls).toEqual([
      { id: 'call_1', name: 'web_search', arguments: '{"query":"上海天气"}' },
      { id: 'call_2', name: 'fetch_url', arguments: '{"url":"https://example.com"}' },
    ]);
    expect(requests[0]?.stream).toBe(true);
    expect(requests[0]?.tools).toEqual(TOOLS);
    expect(requests[0]?.toolChoice).toBe('auto');
  });

  it('正确序列化 assistant tool_calls 与 tool 消息，并支持 tool_choice=none', async () => {
    behavior = 'wire-check';
    const client = new DeepSeekClient();
    const messages: LlmMessage[] = [
      { role: 'user', content: '查天气' },
      {
        role: 'assistant',
        content: '',
        tool_calls: [{ id: 'call_1', name: 'web_search', arguments: '{"query":"天气"}' }],
      },
      { role: 'tool', tool_call_id: 'call_1', content: '{"ok":true}' },
    ];
    const result = await client.streamChatWithTools(
      messages,
      TOOLS,
      new AbortController().signal,
      () => undefined,
      { toolChoice: 'none' }
    );
    expect(result).toEqual({ content: 'ok', toolCalls: [] });
    expect(requests[0]?.toolChoice).toBe('none');
    expect(requests[0]?.messages[1]).toEqual({
      role: 'assistant',
      content: null,
      tool_calls: [
        {
          id: 'call_1',
          type: 'function',
          function: { name: 'web_search', arguments: '{"query":"天气"}' },
        },
      ],
    });
    expect(requests[0]?.messages[2]).toEqual({
      role: 'tool',
      content: '{"ok":true}',
      tool_call_id: 'call_1',
    });
  });

  it('主模型不支持工具时切换备用模型继续携带工具请求', async () => {
    behavior = 'primary-unsupported';
    const client = new DeepSeekClient();
    const result = await client.streamChatWithTools(
      [{ role: 'user', content: '查天气' }],
      TOOLS,
      new AbortController().signal,
      () => undefined
    );
    expect(result).toEqual({ content: '备用模型回答', toolCalls: [] });
    expect(requests.map((item) => item.model)).toEqual(['deepseek-flash', 'deepseek-chat']);
    expect(requests[1]?.tools).toEqual(TOOLS);
  });

  it('全部候选模型都不支持工具时抛出 ToolsUnsupportedError', async () => {
    behavior = 'all-unsupported';
    const client = new DeepSeekClient();
    await expect(
      client.streamChatWithTools(
        [{ role: 'user', content: '查天气' }],
        TOOLS,
        new AbortController().signal,
        () => undefined
      )
    ).rejects.toBeInstanceOf(ToolsUnsupportedError);
    expect(requests.map((item) => item.model)).toEqual(['deepseek-flash', 'deepseek-chat']);
  });

  it('streamChat 回归：模型不可用回退备用模型并流式输出增量', async () => {
    behavior = 'regression';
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
  });
});
