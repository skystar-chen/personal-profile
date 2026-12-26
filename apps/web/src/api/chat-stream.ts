import { AiApiError, resolveAiApiBaseUrl } from './ai-client';

import type {
  ChatDoneEvent,
  ChatErrorEvent,
  ChatMetaEvent,
  ChatToolEvent,
  GuestChatRequest,
  OwnerChatRequest,
} from '@personal-profile/shared';

export interface ChatStreamHandlers {
  onMeta: (event: ChatMetaEvent) => void;
  onDelta: (text: string) => void;
  onDone: (event: ChatDoneEvent) => void;
  onError: (event: ChatErrorEvent) => void;
  onTool?: (event: ChatToolEvent) => void;
}

interface RawSseEvent {
  event: string;
  data: string;
}

/** 把 SSE 文本缓冲区按空行切分为完整事件块，返回事件与剩余缓冲 */
export function extractSseEvents(buffer: string): { events: RawSseEvent[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: RawSseEvent[] = [];
  for (const block of blocks) {
    if (!block.trim() || block.startsWith(':')) {
      continue;
    }
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length > 0) {
      events.push({ event, data: dataLines.join('\n') });
    }
  }
  return { events, rest };
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { message?: string | string[] };
    if (Array.isArray(data.message)) {
      return data.message.join('；');
    }
    if (typeof data.message === 'string' && data.message) {
      return data.message;
    }
  } catch {
    // 非 JSON 错误响应使用兜底文案
  }
  return response.status >= 500 ? '服务暂时不可用，请稍后重试' : '请求未能完成，请稍后重试';
}

async function streamChat(
  path: '/chat/guest/stream' | '/chat/owner/stream',
  body: GuestChatRequest | OwnerChatRequest,
  handlers: ChatStreamHandlers,
  signal: AbortSignal
): Promise<void> {
  const response = await fetch(`${resolveAiApiBaseUrl()}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(body),
    signal,
  }).catch((error: unknown) => {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new AiApiError('网络异常，请稍后重试', null);
  });

  if (!response.ok || !response.body) {
    throw new AiApiError(await readErrorMessage(response), response.status);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let sawTerminal = false;

  const dispatch = (raw: RawSseEvent): void => {
    try {
      const payload = JSON.parse(raw.data) as Record<string, unknown>;
      if (raw.event === 'meta') {
        handlers.onMeta(payload as unknown as ChatMetaEvent);
      } else if (raw.event === 'delta') {
        if (typeof payload.text === 'string') {
          handlers.onDelta(payload.text);
        }
      } else if (raw.event === 'done') {
        sawTerminal = true;
        handlers.onDone(payload as unknown as ChatDoneEvent);
      } else if (raw.event === 'error') {
        sawTerminal = true;
        handlers.onError(payload as unknown as ChatErrorEvent);
      } else if (raw.event === 'tool') {
        handlers.onTool?.(payload as unknown as ChatToolEvent);
      }
    } catch {
      // 忽略无法解析的事件块
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const { events, rest } = extractSseEvents(buffer);
    buffer = rest;
    events.forEach(dispatch);
  }
  if (buffer.trim()) {
    const { events } = extractSseEvents(`${buffer}\n\n`);
    events.forEach(dispatch);
  }
  if (!sawTerminal) {
    handlers.onError({ code: 'STREAM_INTERRUPTED', message: '连接中断，请重试' });
  }
}

export function streamGuestChat(
  body: GuestChatRequest,
  handlers: ChatStreamHandlers,
  signal: AbortSignal
): Promise<void> {
  return streamChat('/chat/guest/stream', body, handlers, signal);
}

export function streamOwnerChat(
  body: OwnerChatRequest,
  handlers: ChatStreamHandlers,
  signal: AbortSignal
): Promise<void> {
  return streamChat('/chat/owner/stream', body, handlers, signal);
}
