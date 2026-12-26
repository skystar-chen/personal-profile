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

interface MulterLikeError {
  name?: string;
  code?: string;
  message?: string;
}

/** 全局异常过滤器：HTTP 异常、Multer 上传错误与未知异常统一输出同构 JSON 错误响应 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(@InjectPinoLogger(AllExceptionsFilter.name) private readonly logger: PinoLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (
        typeof exceptionResponse === 'object' &&
        exceptionResponse !== null &&
        'message' in exceptionResponse
      ) {
        const rawMessage = (exceptionResponse as { message?: unknown }).message;
        if (Array.isArray(rawMessage)) {
          message = rawMessage.map(String).join('；');
        } else if (typeof rawMessage === 'string') {
          message = rawMessage;
        } else {
          message = exception.message;
        }
      } else {
        message = exception.message;
      }
      if (statusCode === HttpStatus.PAYLOAD_TOO_LARGE) {
        message = '单个文件不能超过 100MB';
      }
    } else {
      const multerError = exception as MulterLikeError;
      if (multerError?.name === 'MulterError') {
        if (multerError.code === 'LIMIT_FILE_SIZE') {
          statusCode = HttpStatus.PAYLOAD_TOO_LARGE;
          message = '单个文件不能超过 100MB';
        } else {
          statusCode = HttpStatus.BAD_REQUEST;
          message = '文件上传失败，请检查文件后重试';
        }
      } else {
        const detail =
          exception instanceof Error
            ? `${exception.message}\n${exception.stack ?? ''}`
            : String(exception);
        this.logger.error(detail);
      }
    }

    if (response.headersSent) {
      response.end();
      return;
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
