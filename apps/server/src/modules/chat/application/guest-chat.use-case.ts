import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { GUEST_REFUSAL_TEXT, GUEST_SENSITIVE_REFUSAL_TEXT } from '@personal-profile/shared';

import { DeepSeekClient } from '../infrastructure/deepseek.client';
import { SseStream } from '../infrastructure/sse-stream';

import { BuildChatContextUseCase, type ChatHistoryTurn } from './build-chat-context.use-case';
import { GUEST_RATE_LIMITER } from './chat.tokens';
import { evaluateGuestSensitivity } from './guest-guard';

import type { SlidingWindowLimiter } from '../../../common/rate-limit/limiters';
import type { Request, Response } from 'express';

export interface GuestChatInput {
  message?: unknown;
  history?: unknown;
  attachmentIds?: unknown;
}

const MAX_FUTURE_TIMESTAMP_SKEW_MS = 60000;

/** 校验游客历史消息的可选时间字段：缺失返回 undefined，非法值（非正整数或过于超前）抛出 400 */
function parseOptionalHistoryTime(value: unknown, now: number): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value <= 0 ||
    value > now + MAX_FUTURE_TIMESTAMP_SKEW_MS
  ) {
    throw new BadRequestException('历史消息时间格式不正确');
  }
  return value;
}

export function parseGuestInput(input: GuestChatInput): {
  message: string;
  history: ChatHistoryTurn[];
} {
  if (input.attachmentIds !== undefined) {
    throw new BadRequestException('游客模式不支持上传附件');
  }
  if (typeof input.message !== 'string') {
    throw new BadRequestException('消息内容长度需为 1 至 2000 字符');
  }
  const message = input.message.trim();
  if (message.length < 1 || message.length > 2000) {
    throw new BadRequestException('消息内容长度需为 1 至 2000 字符');
  }

  const now = Date.now();
  const history: ChatHistoryTurn[] = [];
  if (input.history !== undefined) {
    if (!Array.isArray(input.history)) {
      throw new BadRequestException('历史消息格式不正确');
    }
    if (input.history.length > 20) {
      throw new BadRequestException('历史消息最多 20 条');
    }
    for (const item of input.history) {
      if (typeof item !== 'object' || item === null) {
        throw new BadRequestException('历史消息格式不正确');
      }
      const record = item as {
        role?: unknown;
        content?: unknown;
        sentAt?: unknown;
        repliedAt?: unknown;
      };
      if (record.role !== 'user' && record.role !== 'assistant') {
        throw new BadRequestException('历史消息角色不正确');
      }
      if (typeof record.content !== 'string' || record.content.length > 4000) {
        throw new BadRequestException('历史消息内容过长');
      }
      const sentAt = parseOptionalHistoryTime(record.sentAt, now);
      const repliedAt = parseOptionalHistoryTime(record.repliedAt, now);
      const turn: ChatHistoryTurn = { role: record.role, content: record.content };
      if (record.role === 'user' && sentAt !== undefined) {
        turn.sentAt = sentAt;
      }
      if (record.role === 'assistant' && repliedAt !== undefined) {
        turn.repliedAt = repliedAt;
      }
      history.push(turn);
    }
  }
  return { message, history };
}

/** 游客对话：纯文本、不落库、服务端范围门禁、流式输出 */
@Injectable()
export class GuestChatUseCase {
  constructor(
    @Inject(GUEST_RATE_LIMITER) private readonly limiter: SlidingWindowLimiter,
    private readonly deepseek: DeepSeekClient,
    private readonly context: BuildChatContextUseCase
  ) {}

  async execute(input: GuestChatInput, ip: string, req: Request, res: Response): Promise<void> {
    const { message, history } = parseGuestInput(input);

    if (!this.limiter.consume(`guest:${ip}`)) {
      throw new HttpException('对话太频繁，请稍后再试', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!this.deepseek.isConfigured()) {
      throw new ServiceUnavailableException('AI 服务未配置');
    }

    // 个人隐私与账号安全信息：公开资料已写明的属于公开内容可以回答；未写明的确定性拦截，不进入分类与回答
    let publicReferenceText: string | null = null;
    const readPublicReferenceText = (): string => {
      if (publicReferenceText === null) {
        publicReferenceText = this.context.getPublicReferenceText();
      }
      return publicReferenceText;
    };
    const sensitivity = evaluateGuestSensitivity(message, readPublicReferenceText);
    const classification = sensitivity.sensitive
      ? {
          allowed: false,
          sensitive: true,
          reason: `sensitive_info:${sensitivity.categories.join(',')}`,
        }
      : await this.deepseek.classifyGuestScope(readPublicReferenceText(), message);

    const sse = new SseStream(res, req);
    try {
      const refused = !classification.allowed || classification.sensitive;
      sse.send('meta', {
        createdAt: Date.now(),
        refused,
      });
      if (refused) {
        const refusalText = classification.sensitive
          ? GUEST_SENSITIVE_REFUSAL_TEXT
          : GUEST_REFUSAL_TEXT;
        sse.send('delta', { text: refusalText });
        sse.send('done', { finishedAt: Date.now() });
        return;
      }

      const messages = await this.context.buildGuest(message, history);
      try {
        await this.deepseek.streamChat(messages, sse.signal, (text) => {
          sse.send('delta', { text });
        });
        sse.send('done', { finishedAt: Date.now() });
      } catch (error) {
        if (sse.signal.aborted) {
          return;
        }
        console.warn(
          `[chat] 游客对话上游失败：${error instanceof Error ? error.message : 'unknown'}`
        );
        sse.send('error', {
          code: 'UPSTREAM_ERROR',
          message: 'AI 回复暂时不可用，请稍后重试',
        });
      }
    } finally {
      sse.close();
    }
  }
}
