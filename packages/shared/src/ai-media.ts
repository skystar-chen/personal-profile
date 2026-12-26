/** 媒体类型 */
export type MediaKind = 'image' | 'audio' | 'video' | 'file';

/** 已上传媒体公开视图 */
export interface MediaAssetView {
  id: string;
  kind: MediaKind;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  /** 鉴权读取地址，例如 /api/media/<id> */
  path: string;
  createdAt: number;
}

/** 上传成功响应体 */
export interface MediaUploadResponse {
  asset: MediaAssetView;
}
