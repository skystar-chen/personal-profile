import {
  MAX_ATTACHMENTS_PER_BATCH,
  MAX_UPLOAD_BYTES,
  type MediaAssetView,
} from '@personal-profile/shared';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';

import { AiApiError, aiApi } from '@/api/ai-client';
import { toast } from '@/components/toast';
import Tooltip from '@/components/Tooltip';

interface ComposerProps {
  mode: 'guest' | 'owner';
  streaming: boolean;
  disabled?: boolean;
  onSend: (text: string, attachments: MediaAssetView[]) => void | Promise<void>;
}

interface AttachmentDraft {
  key: string;
  /** 发送前仅保存在本地，点击发送时才上传 */
  file: File;
  name: string;
  size: number;
  progress: number;
  status: 'pending' | 'uploading' | 'done' | 'error';
  asset?: MediaAssetView;
  error?: string;
}

type UploadOutcome =
  { ok: true; asset: MediaAssetView } | { ok: false; aborted: boolean; message?: string };

const ACCEPT_EXTENSIONS =
  '.jpg,.jpeg,.png,.gif,.webp,.mp3,.wav,.m4a,.ogg,.mp4,.webm,.mov,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.csv,.zip';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 底部输入区：附件本地暂存（发送时上传）、自动增高文本域、Enter 发送与 Shift+Enter 换行（含输入法组合态保护） */
const Composer = ({ mode, streaming, disabled = false, onSend }: ComposerProps) => {
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState<AttachmentDraft[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composingRef = useRef(false);
  const controllersRef = useRef(new Map<string, AbortController>());
  const mountedRef = useRef(true);

  const isOwner = mode === 'owner';
  const uploading = drafts.some((draft) => draft.status === 'uploading');
  const busy = streaming || uploading;
  const canSend =
    !disabled && !streaming && !uploading && (text.trim().length > 0 || drafts.length > 0);

  useEffect(() => {
    mountedRef.current = true;
    const controllers = controllersRef.current;
    return () => {
      mountedRef.current = false;
      controllers.forEach((controller) => controller.abort());
      controllers.clear();
    };
  }, []);

  const updateDraft = (key: string, patch: Partial<AttachmentDraft>): void => {
    setDrafts((previous) =>
      previous.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft))
    );
  };

  const autoGrow = (): void => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  };

  const handleFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!isOwner || uploading || files.length === 0) {
      return;
    }
    if (drafts.length + files.length > MAX_ATTACHMENTS_PER_BATCH) {
      toast.error(`一次最多上传 ${MAX_ATTACHMENTS_PER_BATCH} 个附件`);
      return;
    }
    const oversized = files.filter((file) => file.size > MAX_UPLOAD_BYTES);
    const valid = files.filter((file) => file.size <= MAX_UPLOAD_BYTES);
    if (oversized.length > 0) {
      toast.error('单个文件不能超过 100MB');
    }
    if (valid.length === 0) {
      return;
    }
    const added: AttachmentDraft[] = valid.map((file) => ({
      key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      name: file.name,
      size: file.size,
      progress: 0,
      status: 'pending',
    }));
    setDrafts((previous) => [...previous, ...added]);
  };

  const removeDraft = (key: string): void => {
    if (uploading) {
      return;
    }
    setDrafts((previous) => previous.filter((draft) => draft.key !== key));
  };

  const uploadDraft = async (draft: AttachmentDraft): Promise<UploadOutcome> => {
    if (draft.status === 'done' && draft.asset) {
      return { ok: true, asset: draft.asset };
    }
    const controller = new AbortController();
    controllersRef.current.set(draft.key, controller);
    try {
      const { asset } = await aiApi.uploadMedia(
        draft.file,
        (percent) => {
          if (mountedRef.current && !controller.signal.aborted) {
            updateDraft(draft.key, { progress: percent });
          }
        },
        controller.signal
      );
      if (mountedRef.current) {
        updateDraft(draft.key, { status: 'done', progress: 100, asset, error: undefined });
      }
      return { ok: true, asset };
    } catch (uploadError: unknown) {
      if (controller.signal.aborted) {
        return { ok: false, aborted: true };
      }
      const message =
        uploadError instanceof AiApiError ? uploadError.message : '附件上传失败，请重试';
      if (mountedRef.current) {
        updateDraft(draft.key, { status: 'error', progress: 0, error: message });
      }
      return { ok: false, aborted: false, message };
    } finally {
      controllersRef.current.delete(draft.key);
    }
  };

  const submit = async (): Promise<void> => {
    if (!canSend) {
      return;
    }
    const content = text.trim();
    const snapshot = drafts;
    const needUpload = snapshot.some((draft) => draft.status !== 'done');

    if (!needUpload) {
      const assets = snapshot
        .map((draft) => draft.asset)
        .filter((asset): asset is MediaAssetView => Boolean(asset));
      setText('');
      setDrafts([]);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
      void onSend(content, assets);
      return;
    }

    // 发送时才真正上传：逐个并行上传，保留进度与失败原因
    setDrafts((previous) =>
      previous.map((draft) =>
        draft.status === 'done'
          ? draft
          : { ...draft, status: 'uploading', progress: 0, error: undefined }
      )
    );
    const outcomes = await Promise.all(snapshot.map((draft) => uploadDraft(draft)));
    if (!mountedRef.current) {
      return;
    }
    const failures = outcomes.filter(
      (outcome): outcome is Extract<UploadOutcome, { ok: false }> => !outcome.ok && !outcome.aborted
    );
    if (failures.length > 0) {
      toast.error(
        failures.length === 1
          ? (failures[0]?.message ?? '附件上传失败，请重试')
          : '部分附件上传失败，请重试'
      );
      return;
    }
    if (outcomes.some((outcome) => !outcome.ok)) {
      // 上传被取消（如组件卸载），不继续发送
      return;
    }
    const assets: MediaAssetView[] = [];
    for (const outcome of outcomes) {
      if (outcome.ok) {
        assets.push(outcome.asset);
      }
    }
    setText('');
    setDrafts([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    void onSend(content, assets);
  };

  const handleSubmit = (event: FormEvent): void => {
    event.preventDefault();
    void submit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    const native = event.nativeEvent as KeyboardEvent['nativeEvent'] & { isComposing?: boolean };
    if (event.key === 'Enter' && !event.shiftKey && !composingRef.current && !native.isComposing) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div className="chat-composer-wrap">
      {drafts.length > 0 && (
        <div className="chat-draft-list" aria-label="待发送附件">
          {drafts.map((draft) => (
            <Tooltip key={draft.key} content={draft.error ?? draft.name}>
              <div className={`chat-draft is-${draft.status}`}>
                <span className="chat-draft-name">{draft.name}</span>
                <span className="chat-draft-size">
                  {draft.status === 'uploading'
                    ? `${draft.progress}%`
                    : draft.status === 'error'
                      ? '失败'
                      : formatBytes(draft.size)}
                </span>
                {draft.status === 'uploading' && (
                  <span className="chat-draft-progress" aria-hidden>
                    <i style={{ width: `${draft.progress}%` }} />
                  </span>
                )}
                <button
                  type="button"
                  className="chat-draft-remove"
                  onClick={() => removeDraft(draft.key)}
                  disabled={uploading}
                  aria-label={`移除附件 ${draft.name}`}
                >
                  ×
                </button>
              </div>
            </Tooltip>
          ))}
        </div>
      )}

      <form className="chat-composer" onSubmit={handleSubmit}>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPT_EXTENSIONS}
          className="chat-file-input"
          onChange={handleFiles}
          aria-label="选择附件"
          tabIndex={-1}
        />
        <Tooltip
          content={isOwner ? '上传附件（单文件不超过 100MB，最多 5 个）' : '本人登录后可上传附件'}
        >
          <button
            type="button"
            className="chat-attach-btn"
            disabled={
              !isOwner ||
              disabled ||
              streaming ||
              uploading ||
              drafts.length >= MAX_ATTACHMENTS_PER_BATCH
            }
            aria-label={isOwner ? '上传附件' : '本人登录后可上传附件'}
            onClick={() => fileInputRef.current?.click()}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.2-8.2a3.4 3.4 0 0 1 4.8 4.8l-8.1 8.1a1.8 1.8 0 0 1-2.5-2.5l7.3-7.3" />
            </svg>
          </button>
        </Tooltip>

        <textarea
          ref={textareaRef}
          className="chat-textarea"
          rows={1}
          value={text}
          readOnly={uploading}
          maxLength={isOwner ? 20000 : 2000}
          placeholder={isOwner ? '你想让我帮你记或聊什么~' : '问问关于我的事'}
          onChange={(event) => {
            setText(event.target.value);
            autoGrow();
          }}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
          aria-label="输入消息"
        />

        <Tooltip
          content={uploading ? '正在上传附件' : streaming ? '正在生成回复' : '发送'}
          align="end"
        >
          <button
            type="submit"
            className="chat-send-btn"
            disabled={!canSend}
            aria-label={uploading ? '正在上传附件' : streaming ? '正在生成回复' : '发送消息'}
          >
            {busy ? (
              <span className="chat-send-spinner" aria-hidden />
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" />
              </svg>
            )}
          </button>
        </Tooltip>
      </form>

      <div className="chat-composer-hint">
        <span>
          {isOwner
            ? '本人模式：对话与附件会记入长期记忆，默认对游客可见'
            : '游客模式：对话仅保存在本机浏览器，不会录入知识库'}
        </span>
        <span className="chat-composer-keys">Enter 发送 · Shift+Enter 换行</span>
      </div>
    </div>
  );
};

export default Composer;
