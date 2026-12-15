import {
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  type ArgumentsHost,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import type { Request, Response } from 'express';

interface ErrorResponse {
  statusCode: number;
  message: string;
  path: string;
  timestamp: string;
}

/** 全局异常过滤器：HTTP 异常与未知异常统一输出同构 JSON 错误响应（见 server-runtime spec） */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(@InjectPinoLogger(AllExceptionsFilter.name) private readonly logger: PinoLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const statusCode =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const message =
      exception instanceof HttpException ? exception.message : 'Internal server error';

    if (!(exception instanceof HttpException)) {
      const detail =
        exception instanceof Error
          ? `${exception.message}\n${exception.stack ?? ''}`
          : String(exception);
      this.logger.error(detail);
    }

    const body: ErrorResponse = {
      statusCode,
      message,
      path: request.url,
      timestamp: new Date().toISOString(),
    };
    response.status(statusCode).json(body);
  }
}
