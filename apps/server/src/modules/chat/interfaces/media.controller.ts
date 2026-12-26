import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  MAX_UPLOAD_BYTES,
  type MediaAssetView,
  type MediaUploadResponse,
  type OwnerAccountView,
} from '@personal-profile/shared';
import { diskStorage } from 'multer';

import { RequestedWithGuard } from '../../../common/guards/requested-with.guard';
import { loadAiConfig } from '../../../config/ai-config';
import { CurrentOwner } from '../../auth/interfaces/current-owner.decorator';
import { OptionalOwnerAuthGuard } from '../../auth/interfaces/optional-owner-auth.guard';
import { OwnerAuthGuard } from '../../auth/interfaces/owner-auth.guard';
import { type RequestWithOwner } from '../../auth/interfaces/request.types';
import { MediaService } from '../application/media.service';
import { parseRangeHeader } from '../application/range';

import type { Request, Response } from 'express';

const MEDIA_UPLOAD_OPTIONS = {
  storage: diskStorage({
    destination: (
      _req: Request,
      _file: Express.Multer.File,
      callback: (error: Error | null, destination: string) => void
    ): void => {
      const dir = path.join(loadAiConfig().mediaRoot, '.tmp');
      fs.mkdirSync(dir, { recursive: true });
      callback(null, dir);
    },
    filename: (
      _req: Request,
      file: Express.Multer.File,
      callback: (error: Error | null, filename: string) => void
    ): void => {
      const ext = path.extname(file.originalname).toLowerCase();
      callback(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
};

/** 媒体接口：本人上传（单文件 100MB 上限）与鉴权读取（支持 Range） */
@Controller('api/media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post('upload')
  @HttpCode(201)
  @UseGuards(RequestedWithGuard, OwnerAuthGuard)
  @UseInterceptors(FileInterceptor('file', MEDIA_UPLOAD_OPTIONS))
  async upload(
    @CurrentOwner() owner: OwnerAccountView,
    @UploadedFile() file?: Express.Multer.File
  ): Promise<MediaUploadResponse> {
    if (!file) {
      throw new BadRequestException('请选择要上传的文件');
    }
    const asset = await this.mediaService.finalizeUpload(owner, file);
    return { asset };
  }

  @Get(':id/meta')
  @UseGuards(OptionalOwnerAuthGuard)
  getMeta(@Param('id') id: string, @Req() req: Request): MediaAssetView {
    const ownerId = (req as RequestWithOwner).owner?.id ?? null;
    return this.mediaService.getMeta(ownerId, id);
  }

  @Get(':id')
  @UseGuards(OptionalOwnerAuthGuard)
  read(@Param('id') id: string, @Req() req: Request, @Res() res: Response): void {
    const ownerId = (req as RequestWithOwner).owner?.id ?? null;
    const { asset, filePath, size } = this.mediaService.resolveForRead(ownerId, id);
    const inline = asset.kind === 'image' || asset.kind === 'audio' || asset.kind === 'video';
    const encodedName = encodeURIComponent(asset.originalName);
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader(
      'Content-Disposition',
      inline
        ? `inline; filename*=UTF-8''${encodedName}`
        : `attachment; filename="file"; filename*=UTF-8''${encodedName}`
    );

    const range = parseRangeHeader(req.headers.range, size);
    if (range === 'invalid') {
      res.status(416);
      res.setHeader('Content-Range', `bytes */${size}`);
      res.end();
      return;
    }
    if (range) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
      res.setHeader('Content-Length', String(range.end - range.start + 1));
      const stream = fs.createReadStream(filePath, { start: range.start, end: range.end });
      stream.on('error', () => res.destroy());
      stream.pipe(res);
      return;
    }
    res.status(200);
    res.setHeader('Content-Length', String(size));
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }
}
