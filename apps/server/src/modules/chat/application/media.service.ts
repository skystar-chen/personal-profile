import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  MAX_UPLOAD_BYTES,
  type AuditActor,
  type MediaAssetView,
  type MediaKind,
  type OwnerAccountView,
} from '@personal-profile/shared';
import { imageSize } from 'image-size';
import * as mm from 'music-metadata';

import { loadAiConfig } from '../../../config/ai-config';
import { toMediaView } from '../application/owner-chat.use-case';
import { CHAT_REPOSITORY, type ChatRepository, type MediaAssetRecord } from '../domain/chat.models';

interface MediaTypeInfo {
  kind: MediaKind;
  mime: string;
}

const MEDIA_TYPES: Record<string, MediaTypeInfo> = {
  '.jpg': { kind: 'image', mime: 'image/jpeg' },
  '.jpeg': { kind: 'image', mime: 'image/jpeg' },
  '.png': { kind: 'image', mime: 'image/png' },
  '.gif': { kind: 'image', mime: 'image/gif' },
  '.webp': { kind: 'image', mime: 'image/webp' },
  '.mp3': { kind: 'audio', mime: 'audio/mpeg' },
  '.wav': { kind: 'audio', mime: 'audio/wav' },
  '.m4a': { kind: 'audio', mime: 'audio/mp4' },
  '.ogg': { kind: 'audio', mime: 'audio/ogg' },
  '.mp4': { kind: 'video', mime: 'video/mp4' },
  '.webm': { kind: 'video', mime: 'video/webm' },
  '.mov': { kind: 'video', mime: 'video/quicktime' },
  '.pdf': { kind: 'file', mime: 'application/pdf' },
  '.doc': { kind: 'file', mime: 'application/msword' },
  '.docx': {
    kind: 'file',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  '.xls': { kind: 'file', mime: 'application/vnd.ms-excel' },
  '.xlsx': {
    kind: 'file',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  '.ppt': { kind: 'file', mime: 'application/vnd.ms-powerpoint' },
  '.pptx': {
    kind: 'file',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
  '.txt': { kind: 'file', mime: 'text/plain; charset=utf-8' },
  '.md': { kind: 'file', mime: 'text/markdown; charset=utf-8' },
  '.csv': { kind: 'file', mime: 'text/csv; charset=utf-8' },
  '.zip': { kind: 'file', mime: 'application/zip' },
};

function startsWithBytes(head: Buffer, bytes: number[], offset = 0): boolean {
  return bytes.every((byte, index) => head[offset + index] === byte);
}

function startsWithAscii(head: Buffer, text: string, offset = 0): boolean {
  return head.subarray(offset, offset + text.length).toString('ascii') === text;
}

/** 按扩展名检查文件头魔数 */
export function validateMagicBytes(head: Buffer, ext: string): boolean {
  switch (ext) {
    case '.jpg':
    case '.jpeg':
      return startsWithBytes(head, [0xff, 0xd8, 0xff]);
    case '.png':
      return startsWithBytes(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case '.gif':
      return startsWithAscii(head, 'GIF87a') || startsWithAscii(head, 'GIF89a');
    case '.webp':
      return startsWithAscii(head, 'RIFF') && startsWithAscii(head, 'WEBP', 8);
    case '.pdf':
      return startsWithAscii(head, '%PDF');
    case '.zip':
    case '.docx':
    case '.xlsx':
    case '.pptx':
      return (
        startsWithBytes(head, [0x50, 0x4b, 0x03, 0x04]) ||
        startsWithBytes(head, [0x50, 0x4b, 0x05, 0x06])
      );
    case '.doc':
    case '.xls':
    case '.ppt':
      return startsWithBytes(head, [0xd0, 0xcf, 0x11, 0xe0]);
    case '.wav':
      return startsWithAscii(head, 'RIFF') && startsWithAscii(head, 'WAVE', 8);
    case '.ogg':
      return startsWithAscii(head, 'OggS');
    case '.mp3':
      return startsWithAscii(head, 'ID3') || (head[0] === 0xff && (head[1]! & 0xe0) === 0xe0);
    case '.mp4':
    case '.m4a':
    case '.mov':
      return startsWithAscii(head, 'ftyp', 4);
    case '.webm':
      return startsWithBytes(head, [0x1a, 0x45, 0xdf, 0xa3]);
    case '.txt':
    case '.md':
    case '.csv':
      return true;
    default:
      return false;
  }
}

/**
 * 还原 multipart 上传的文件名编码：
 * multer（busboy）默认按 latin1 解码 Content-Disposition 的 filename，浏览器实际发送 UTF-8 字节，
 * 中文等非 ASCII 文件名会变成「ä¸æ–‡」式乱码。这里仅在「纯 latin1 且可无损按 UTF-8 还原」时转回，
 * 已经正确解码的名称（含 > 0xFF 字符，如 filename* 形式）保持原样。
 */
export function decodeUploadFilename(raw: string): string {
  if (!raw) {
    return raw;
  }
  let hasHighByte = false;
  for (const char of raw) {
    const code = char.codePointAt(0) ?? 0;
    if (code > 0xff) {
      return raw;
    }
    if (code >= 0x80) {
      hasHighByte = true;
    }
  }
  if (!hasHighByte) {
    return raw;
  }
  const decoded = Buffer.from(raw, 'latin1').toString('utf8');
  if (decoded.includes('\uFFFD')) {
    return raw;
  }
  if (Buffer.from(decoded, 'utf8').toString('latin1') !== raw) {
    return raw;
  }
  return decoded;
}

function sanitizeOriginalName(name: string, ext: string): string {
  const rawBase = path.basename(name);
  let cleaned = '';
  for (const char of rawBase) {
    const code = char.charCodeAt(0);
    if (code >= 32 && code !== 127) {
      cleaned += char;
    }
  }
  const base = cleaned.trim();
  if (!base) {
    return `file${ext}`;
  }
  return base.slice(0, 200);
}

function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

/** 媒体上传落盘与鉴权读取：单文件不超过 100MB，随机 UUID 文件名，元数据写入 media_asset */
@Injectable()
export class MediaService {
  constructor(@Inject(CHAT_REPOSITORY) private readonly chat: ChatRepository) {}

  async finalizeUpload(
    owner: OwnerAccountView,
    file: Express.Multer.File
  ): Promise<MediaAssetView> {
    try {
      if (!file) {
        throw new BadRequestException('请选择要上传的文件');
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        throw new PayloadTooLargeException('单个文件不能超过 100MB');
      }
      const decodedName = decodeUploadFilename(file.originalname);
      const ext = path.extname(decodedName).toLowerCase();
      const typeInfo = MEDIA_TYPES[ext];
      if (!typeInfo) {
        throw new BadRequestException('不支持的文件类型');
      }
      const fd = fs.openSync(file.path, 'r');
      const head = Buffer.alloc(32);
      try {
        fs.readSync(fd, head, 0, 32, 0);
      } finally {
        fs.closeSync(fd);
      }
      if (!validateMagicBytes(head, ext)) {
        throw new BadRequestException('文件内容与扩展名不匹配');
      }

      const config = loadAiConfig();
      const now = new Date();
      const year = String(now.getFullYear());
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const storageKey = `${year}/${month}/${crypto.randomUUID()}.${ext.slice(1)}`;
      const targetPath = path.join(config.mediaRoot, storageKey);
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      this.moveFile(file.path, targetPath);

      const originalName = sanitizeOriginalName(decodedName, ext);
      const sha256 = await sha256File(targetPath);
      let width: number | null = null;
      let height: number | null = null;
      let durationMs: number | null = null;

      if (typeInfo.kind === 'image') {
        try {
          const dimensions = imageSize(fs.readFileSync(targetPath));
          width = dimensions.width ?? null;
          height = dimensions.height ?? null;
        } catch {
          width = null;
          height = null;
        }
      }
      if (typeInfo.kind === 'audio') {
        try {
          const metadata = await mm.parseFile(targetPath);
          durationMs = metadata.format.duration
            ? Math.round(metadata.format.duration * 1000)
            : null;
        } catch {
          durationMs = null;
        }
      }

      const actor: AuditActor = { id: owner.id, name: owner.displayName };
      const asset = this.chat.createMediaAsset(
        {
          ownerId: owner.id,
          kind: typeInfo.kind,
          originalName,
          mimeType: typeInfo.mime,
          sizeBytes: file.size,
          storageKey,
          sha256,
          width,
          height,
          durationMs,
          storageVisibility: 'public',
        },
        actor
      );
      return toMediaView(asset);
    } catch (error) {
      if (file?.path && fs.existsSync(file.path)) {
        try {
          fs.unlinkSync(file.path);
        } catch {
          // 清理临时文件失败不覆盖原始错误
        }
      }
      if (error instanceof PayloadTooLargeException || error instanceof BadRequestException) {
        throw error;
      }
      throw error;
    }
  }

  /** 按当前登录态与媒体可见性解析可读媒体：公开媒体免登录，owner 媒体需所属本人读取 */
  private resolveReadableAsset(ownerId: string | null, id: string): MediaAssetRecord {
    const asset = this.chat.findMediaById(id);
    if (!asset) {
      throw new NotFoundException('媒体不存在');
    }
    if (asset.visibility === 'owner') {
      if (ownerId === null) {
        throw new UnauthorizedException('未登录或登录已过期');
      }
      if (asset.ownerId !== ownerId) {
        throw new NotFoundException('媒体不存在');
      }
    }
    return asset;
  }

  /** 读取媒体元数据视图：权限判定与文件读取一致，不返回文件内容 */
  getMeta(ownerId: string | null, id: string): MediaAssetView {
    return toMediaView(this.resolveReadableAsset(ownerId, id));
  }

  resolveForRead(
    ownerId: string | null,
    id: string
  ): { asset: MediaAssetRecord; filePath: string; size: number } {
    const asset = this.resolveReadableAsset(ownerId, id);
    const root = path.resolve(loadAiConfig().mediaRoot);
    const filePath = path.resolve(root, asset.storageKey);
    if (!filePath.startsWith(`${root}${path.sep}`) || !fs.existsSync(filePath)) {
      throw new NotFoundException('媒体不存在');
    }
    const stat = fs.statSync(filePath);
    return { asset, filePath, size: stat.size };
  }

  private moveFile(source: string, target: string): void {
    try {
      fs.renameSync(source, target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EXDEV') {
        fs.copyFileSync(source, target);
        fs.unlinkSync(source);
        return;
      }
      throw error;
    }
  }
}
