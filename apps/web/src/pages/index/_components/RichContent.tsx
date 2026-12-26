import {
  memo,
  useCallback,
  useEffect,
  isValidElement,
  useMemo,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import AudioPlayer from './AudioPlayer';

import type { MediaAssetView, MediaKind, MessageContentPart } from '@personal-profile/shared';

import { aiApi, resolveMediaUrl } from '@/api/ai-client';
import { useAuthStore } from '@/store/auth-store';

/** 仅允许 http/https/mailto 外链与站内 /api/media/ 地址可点击，其余协议按纯文本渲染 */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveMarkdownHref(href?: string): string | null {
  if (!href) {
    return null;
  }
  const trimmed = href.trim();
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/api/media/')) {
    return resolveMediaUrl(trimmed);
  }
  return null;
}

/** Markdown 图片地址：站内媒体转为完整 API 地址，外链与 data:image 保留，其余返回空串 */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveMarkdownImageSrc(src?: string): string {
  if (!src) {
    return '';
  }
  const trimmed = src.trim();
  if (trimmed.startsWith('/api/media/')) {
    return resolveMediaUrl(trimmed);
  }
  if (/^(https?:\/\/|data:image\/)/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

const MEDIA_PATH_PATTERN = /^\/api\/media\/([A-Za-z0-9_-]+)$/;
const REMARK_PLUGINS = [remarkGfm];

/** 解析站内媒体 Markdown 链接地址为媒体 ID，非标准媒体路径返回 null */
// eslint-disable-next-line react-refresh/only-export-components
export function parseMediaPath(href?: string): string | null {
  if (!href) {
    return null;
  }
  const match = MEDIA_PATH_PATTERN.exec(href.trim());
  return match?.[1] ?? null;
}

/** 左键点击外链时显式新开窗口；弹窗被拦截（如内嵌预览容器）时退回当前窗口打开，保证可跳转 */
function openExternalLink(event: MouseEvent<HTMLAnchorElement>, href: string): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  const opened = window.open(href, '_blank');
  if (opened) {
    opened.opener = null;
  } else {
    window.location.assign(href);
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function nodeToText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map((item) => nodeToText(item)).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return nodeToText(node.props.children);
  }
  return '';
}

/** 媒体元数据请求缓存：按「登录态:媒体ID」隔离，成功结果缓存、失败不缓存，并发请求合并为一次 */
const mediaMetaCache = new Map<string, MediaAssetView>();
const mediaMetaRequests = new Map<string, Promise<MediaAssetView | null>>();

function loadMediaMeta(cacheKey: string, mediaId: string): Promise<MediaAssetView | null> {
  const cached = mediaMetaCache.get(cacheKey);
  if (cached) {
    return Promise.resolve(cached);
  }
  const pending = mediaMetaRequests.get(cacheKey);
  if (pending) {
    return pending;
  }
  const request = aiApi
    .getMediaMeta(mediaId)
    .then((meta) => {
      mediaMetaCache.set(cacheKey, meta);
      return meta;
    })
    .catch(() => null)
    .finally(() => {
      mediaMetaRequests.delete(cacheKey);
    });
  mediaMetaRequests.set(cacheKey, request);
  return request;
}

interface MediaMetaState {
  status: 'loading' | 'ready' | 'error';
  meta: MediaAssetView | null;
}

function useMediaMeta(mediaId: string): MediaMetaState {
  const authStatus = useAuthStore((state) => state.status);
  const cacheKey = `${authStatus}:${mediaId}`;
  const [result, setResult] = useState<{ key: string; meta: MediaAssetView | null } | null>(null);

  useEffect(() => {
    if (authStatus === 'checking' || mediaMetaCache.has(cacheKey)) {
      return;
    }
    let cancelled = false;
    void loadMediaMeta(cacheKey, mediaId).then((meta) => {
      if (!cancelled) {
        setResult({ key: cacheKey, meta });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authStatus, cacheKey, mediaId]);

  if (authStatus === 'checking') {
    return { status: 'loading', meta: null };
  }
  const cached = mediaMetaCache.get(cacheKey);
  if (cached) {
    return { status: 'ready', meta: cached };
  }
  if (result && result.key === cacheKey) {
    return result.meta ? { status: 'ready', meta: result.meta } : { status: 'error', meta: null };
  }
  return { status: 'loading', meta: null };
}

interface MediaAssetCardProps {
  kind: MediaKind;
  path: string;
  originalName: string;
  mimeType: string;
  sizeBytes?: number;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  onPreview: (url: string, name: string) => void;
}

function FileGlyph({ kind }: { kind: MediaKind }) {
  const paths: Record<string, string> = {
    image: 'M4 5h16v14H4zM4 15l5-4 4 3 3-2 4 3',
    audio: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zm10-2a3 3 0 1 1-3-3 3 3 0 0 1 3 3z',
    video: 'M4 6h12v12H4zM16 10l4-2v8l-4-2',
    file: 'M7 3h7l4 4v14H7zM14 3v5h4M10 13h5M10 17h5',
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[kind] ?? paths.file} />
    </svg>
  );
}

/** 上传消息与 AI 回复共用的媒体卡片：图片缩略图、音频播放条、视频播放器、文件下载卡片 */
function MediaAssetCard({
  kind,
  path,
  originalName,
  mimeType,
  sizeBytes,
  onPreview,
}: MediaAssetCardProps) {
  const url = resolveMediaUrl(path);
  if (kind === 'image') {
    return (
      <button
        type="button"
        className="chat-media-image"
        onClick={() => onPreview(url, originalName)}
        aria-label={`预览图片 ${originalName}`}
      >
        <img src={url} alt={originalName} loading="lazy" />
      </button>
    );
  }
  if (kind === 'audio') {
    return (
      <div className="chat-media-block">
        <AudioPlayer url={url} title={originalName} />
      </div>
    );
  }
  if (kind === 'video') {
    return (
      <div className="chat-media-block">
        <video controls preload="metadata" playsInline src={url} />
        <div className="chat-media-meta">
          <FileGlyph kind="video" />
          <span>{originalName}</span>
        </div>
      </div>
    );
  }
  return (
    <a
      className="chat-file-card"
      href={url}
      download={originalName}
      target="_blank"
      rel="noopener noreferrer"
    >
      <span className="chat-file-icon">
        <FileGlyph kind="file" />
      </span>
      <span className="chat-file-info">
        <strong>{originalName}</strong>
        <small>
          {mimeType}
          {typeof sizeBytes === 'number' ? ` · ${formatBytes(sizeBytes)}` : ''}
        </small>
      </span>
      <span className="chat-file-action">下载</span>
    </a>
  );
}

function MarkdownMediaLink({
  mediaId,
  label,
  onPreview,
}: {
  mediaId: string;
  label: string;
  onPreview: (url: string, name: string) => void;
}) {
  const { status, meta } = useMediaMeta(mediaId);
  if (status !== 'ready' || !meta) {
    return <span>{label || '媒体'}</span>;
  }
  return (
    <span className="mt-2 block max-w-full">
      <MediaAssetCard
        kind={meta.kind}
        path={meta.path}
        originalName={meta.originalName}
        mimeType={meta.mimeType}
        sizeBytes={meta.sizeBytes}
        width={meta.width}
        height={meta.height}
        durationMs={meta.durationMs}
        onPreview={onPreview}
      />
    </span>
  );
}

function MarkdownText({
  text,
  onPreview,
}: {
  text: string;
  onPreview: (url: string, name: string) => void;
}) {
  // 组件映射必须保持稳定引用：每次渲染新建内联组件会让 React 判定类型变化而卸载重挂，
  // 导致消息中的音频/视频在滚动重渲染时暂停并重新加载
  const components = useMemo<Components>(
    () => ({
      a: ({ children, href }) => {
        const mediaId = parseMediaPath(href);
        if (mediaId) {
          const label = nodeToText(children).trim() || '媒体';
          return <MarkdownMediaLink mediaId={mediaId} label={label} onPreview={onPreview} />;
        }
        const clickableHref = resolveMarkdownHref(href);
        if (!clickableHref) {
          return <span>{children}</span>;
        }
        return (
          <a
            href={clickableHref}
            target="_blank"
            rel="noopener noreferrer"
            title={`打开链接：${clickableHref}`}
            onClick={(event) => openExternalLink(event, clickableHref)}
          >
            {children}
          </a>
        );
      },
      table: ({ children }) => (
        <div className="chat-table-wrap">
          <table>{children}</table>
        </div>
      ),
      img: ({ src, alt }) => {
        const resolvedSrc = resolveMarkdownImageSrc(typeof src === 'string' ? src : undefined);
        if (!resolvedSrc) {
          return null;
        }
        return (
          <button
            type="button"
            className="chat-media-image"
            onClick={() => onPreview(resolvedSrc, alt ?? '图片')}
            aria-label={`预览图片 ${alt ?? '图片'}`}
          >
            <img src={resolvedSrc} alt={alt ?? '图片'} loading="lazy" />
          </button>
        );
      },
    }),
    [onPreview]
  );
  return (
    <div className="chat-markdown">
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}

function MediaPart({
  part,
  onPreview,
}: {
  part: Extract<MessageContentPart, { mediaId: string }>;
  onPreview: (url: string, name: string) => void;
}) {
  return (
    <MediaAssetCard
      kind={part.type}
      path={part.path}
      originalName={part.originalName}
      mimeType={part.mimeType}
      sizeBytes={part.sizeBytes}
      width={part.width}
      height={part.height}
      durationMs={part.durationMs}
      onPreview={onPreview}
    />
  );
}

/** 富消息渲染器：用户与 AI 共用，支持 Markdown、表格、图片、音频、视频、附件与链接卡片 */
const RichContent = memo(function RichContent({
  parts,
  fallbackText = '',
}: {
  parts: MessageContentPart[];
  fallbackText?: string;
}) {
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);

  useEffect(() => {
    if (!preview) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setPreview(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preview]);

  const effectiveParts: MessageContentPart[] =
    parts.length > 0 ? parts : fallbackText ? [{ type: 'text', text: fallbackText }] : [];
  const handlePreview = useCallback((url: string, name: string): void => {
    setPreview({ url, name });
  }, []);

  return (
    <div className="chat-rich">
      {effectiveParts.map((part, index) => {
        if (part.type === 'text') {
          return part.text ? (
            <MarkdownText key={index} text={part.text} onPreview={handlePreview} />
          ) : null;
        }
        if (part.type === 'link') {
          return (
            <a
              key={index}
              className="chat-link-card"
              href={part.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="chat-link-domain">{part.domain ?? '网页链接'}</span>
              <strong>{part.title ?? part.url}</strong>
              <small>{part.url}</small>
            </a>
          );
        }
        if (part.type === 'table') {
          return (
            <div key={index} className="chat-table-wrap">
              <table>
                <thead>
                  <tr>
                    {part.columns.map((column, columnIndex) => (
                      <th key={columnIndex}>{column}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {part.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return <MediaPart key={index} part={part} onPreview={handlePreview} />;
      })}
      {preview &&
        createPortal(
          <div
            className="chat-image-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={`图片预览 ${preview.name}`}
            onClick={() => setPreview(null)}
          >
            <button
              type="button"
              className="chat-lightbox-close"
              onClick={(event) => {
                event.stopPropagation();
                setPreview(null);
              }}
              aria-label="关闭图片预览"
            >
              ×
            </button>
            <img
              src={preview.url}
              alt={preview.name}
              onClick={(event) => event.stopPropagation()}
            />
          </div>,
          document.body
        )}
    </div>
  );
});

export default RichContent;
