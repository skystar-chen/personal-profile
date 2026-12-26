export interface ByteRange {
  start: number;
  end: number;
}

/**
 * 解析 HTTP Range 请求头（仅支持单区间 bytes=start-end / bytes=start- / bytes=-suffix）。
 * 返回值：null 表示无 Range 或语法无效（按完整内容处理）；'invalid' 表示范围不可满足（应返回 416）。
 */
export function parseRangeHeader(
  header: string | undefined,
  size: number
): ByteRange | 'invalid' | null {
  if (!header) {
    return null;
  }
  const trimmed = header.trim();
  if (!trimmed.toLowerCase().startsWith('bytes=')) {
    return null;
  }
  const spec = trimmed.slice(6).split(',')[0]?.trim() ?? '';
  const match = /^(\d*)-(\d*)$/.exec(spec);
  if (!match) {
    return null;
  }
  const startRaw = match[1] ?? '';
  const endRaw = match[2] ?? '';
  if (startRaw === '' && endRaw === '') {
    return 'invalid';
  }
  if (size <= 0) {
    return 'invalid';
  }
  if (startRaw === '') {
    const suffixLength = Number(endRaw);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      return 'invalid';
    }
    const start = Math.max(size - suffixLength, 0);
    return { start, end: size - 1 };
  }
  const start = Number(startRaw);
  if (!Number.isFinite(start) || start < 0 || start >= size) {
    return 'invalid';
  }
  if (endRaw === '') {
    return { start, end: size - 1 };
  }
  const end = Number(endRaw);
  if (!Number.isFinite(end) || end < start) {
    return 'invalid';
  }
  return { start, end: Math.min(end, size - 1) };
}
