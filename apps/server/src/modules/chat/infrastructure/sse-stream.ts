import type { Request, Response } from 'express';

/** SSE 写入器：设置流式响应头、发送事件、15 秒心跳、客户端断开时触发 AbortSignal */
export class SseStream {
  private readonly abortController = new AbortController();
  private closed = false;
  private readonly heartbeat: NodeJS.Timeout;

  constructor(
    private readonly res: Response,
    req: Request
  ) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    this.heartbeat = setInterval(() => {
      this.writeRaw(': ping\n\n');
    }, 15000);
    this.heartbeat.unref?.();

    const onClose = (): void => {
      this.handleDisconnect();
    };
    req.on('aborted', onClose);
    res.on('close', onClose);
  }

  get signal(): AbortSignal {
    return this.abortController.signal;
  }

  get isClosed(): boolean {
    return this.closed || this.res.writableEnded;
  }

  send(event: string, data: unknown): void {
    this.writeRaw(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    clearInterval(this.heartbeat);
    if (!this.res.writableEnded) {
      this.res.end();
    }
  }

  private writeRaw(chunk: string): void {
    if (this.closed || this.res.writableEnded) {
      return;
    }
    this.res.write(chunk);
  }

  private handleDisconnect(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    clearInterval(this.heartbeat);
    if (!this.abortController.signal.aborted) {
      this.abortController.abort();
    }
  }
}
