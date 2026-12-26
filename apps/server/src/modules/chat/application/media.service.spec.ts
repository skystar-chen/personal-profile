import fs from 'fs';
import os from 'os';
import path from 'path';

import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { decodeUploadFilename, MediaService } from './media.service';

import type { ChatRepository, MediaAssetRecord } from '../domain/chat.models';

/** 模拟 busboy 按 latin1 解码 UTF-8 字节后的乱码文件名 */
function mojibake(name: string): string {
  return Buffer.from(name, 'utf8').toString('latin1');
}

describe('decodeUploadFilename', () => {
  it('还原被 latin1 误解码的中文文件名', () => {
    const original = '2023年项目总结报告.docx';
    expect(decodeUploadFilename(mojibake(original))).toBe(original);
  });

  it('还原中英文及符号混排文件名', () => {
    const original = 'SEAKOI测试（最终版）-v2.pptx';
    expect(decodeUploadFilename(mojibake(original))).toBe(original);
  });

  it('已正确解码的中文名保持不变', () => {
    expect(decodeUploadFilename('上传验证.txt')).toBe('上传验证.txt');
  });

  it('纯 ASCII 文件名保持不变', () => {
    expect(decodeUploadFilename('platform-tools-latest-windows.zip')).toBe(
      'platform-tools-latest-windows.zip'
    );
  });

  it('合法的 latin1 文本（非 UTF-8 字节）不被误改', () => {
    expect(decodeUploadFilename('café.txt')).toBe('café.txt');
  });

  it('空字符串原样返回', () => {
    expect(decodeUploadFilename('')).toBe('');
  });
});

function createMediaAsset(overrides: Partial<MediaAssetRecord> = {}): MediaAssetRecord {
  return {
    id: 'media-1',
    ownerId: 'owner-1',
    messageId: null,
    kind: 'image',
    originalName: 'avatar.png',
    mimeType: 'image/png',
    sizeBytes: 4,
    storageKey: '2026/12/avatar.png',
    sha256: 'sha',
    width: 1,
    height: 1,
    durationMs: null,
    visibility: 'public',
    createdAt: 1,
    ...overrides,
  };
}

function createMediaService(assets: MediaAssetRecord[]): MediaService {
  const repo = {
    findMediaById: (id: string) => assets.find((asset) => asset.id === id) ?? null,
  } as unknown as ChatRepository;
  return new MediaService(repo);
}

describe('MediaService 公开媒体读取', () => {
  let tempDir: string;
  const originalMediaRoot = process.env.MEDIA_ROOT;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-media-test-'));
    fs.mkdirSync(path.join(tempDir, '2026', '12'), { recursive: true });
    fs.writeFileSync(path.join(tempDir, '2026', '12', 'avatar.png'), 'data');
    process.env.MEDIA_ROOT = tempDir;
  });

  afterEach(() => {
    if (originalMediaRoot === undefined) {
      delete process.env.MEDIA_ROOT;
    } else {
      process.env.MEDIA_ROOT = originalMediaRoot;
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('公开媒体未登录可读', () => {
    const service = createMediaService([createMediaAsset({ visibility: 'public' })]);
    const resolved = service.resolveForRead(null, 'media-1');
    expect(resolved.asset.id).toBe('media-1');
    expect(resolved.size).toBe(4);
  });

  it('未登录读取 owner 媒体抛出 401', () => {
    const service = createMediaService([createMediaAsset({ visibility: 'owner' })]);
    expect(() => service.resolveForRead(null, 'media-1')).toThrow(UnauthorizedException);
  });

  it('非所属账号读取 owner 媒体抛出 404', () => {
    const service = createMediaService([createMediaAsset({ visibility: 'owner' })]);
    expect(() => service.resolveForRead('owner-2', 'media-1')).toThrow(NotFoundException);
  });

  it('所属本人读取 owner 媒体成功', () => {
    const service = createMediaService([createMediaAsset({ visibility: 'owner' })]);
    const resolved = service.resolveForRead('owner-1', 'media-1');
    expect(resolved.asset.id).toBe('media-1');
    expect(resolved.size).toBe(4);
  });

  it('媒体不存在或文件缺失抛出 404', () => {
    const service = createMediaService([createMediaAsset({ visibility: 'public' })]);
    expect(() => service.resolveForRead(null, 'missing')).toThrow(NotFoundException);
    expect(() => service.resolveForRead(null, 'media-1')).not.toThrow();
    fs.unlinkSync(path.join(tempDir, '2026', '12', 'avatar.png'));
    expect(() => service.resolveForRead(null, 'media-1')).toThrow(NotFoundException);
  });

  it('getMeta 返回公开媒体元数据且匿名可读', () => {
    const service = createMediaService([
      createMediaAsset({
        id: 'media-1',
        kind: 'audio',
        originalName: 'Kuroba-星茶会.mp3',
        mimeType: 'audio/mpeg',
        sizeBytes: 3149583,
        durationMs: 197000,
        visibility: 'public',
      }),
    ]);
    const meta = service.getMeta(null, 'media-1');
    expect(meta).toMatchObject({
      id: 'media-1',
      kind: 'audio',
      originalName: 'Kuroba-星茶会.mp3',
      mimeType: 'audio/mpeg',
      sizeBytes: 3149583,
      durationMs: 197000,
      path: '/api/media/media-1',
    });
  });

  it('getMeta 对 owner 媒体按登录态与归属判定权限', () => {
    const service = createMediaService([createMediaAsset({ id: 'media-3', visibility: 'owner' })]);
    expect(() => service.getMeta(null, 'media-3')).toThrow(UnauthorizedException);
    expect(service.getMeta('owner-1', 'media-3').path).toBe('/api/media/media-3');
    expect(() => service.getMeta('owner-2', 'media-3')).toThrow(NotFoundException);
    expect(() => service.getMeta('owner-1', 'media-missing')).toThrow(NotFoundException);
  });

  it('上传媒体默认写入 public 可见性', async () => {
    let capturedVisibility = '';
    const repo = {
      createMediaAsset: (input: Record<string, unknown>) => {
        capturedVisibility = String(input.storageVisibility);
        return {
          id: 'media-new',
          ownerId: input.ownerId,
          messageId: null,
          kind: input.kind,
          originalName: input.originalName,
          mimeType: input.mimeType,
          sizeBytes: input.sizeBytes,
          storageKey: input.storageKey,
          sha256: input.sha256,
          width: input.width,
          height: input.height,
          durationMs: input.durationMs,
          visibility: input.storageVisibility,
          createdAt: Date.now(),
        };
      },
    } as unknown as ChatRepository;
    const service = new MediaService(repo);
    const uploadPath = path.join(tempDir, 'upload.png');
    fs.writeFileSync(uploadPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const view = await service.finalizeUpload(
      { id: 'owner-1', displayName: '陈星星' } as never,
      { path: uploadPath, originalname: 'avatar.png', size: 8 } as Express.Multer.File
    );
    expect(capturedVisibility).toBe('public');
    expect(view.path).toBe('/api/media/media-new');
  });
});
