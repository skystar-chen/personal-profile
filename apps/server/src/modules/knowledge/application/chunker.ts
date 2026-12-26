export interface ChunkOptions {
  minLength?: number;
  maxLength?: number;
  overlap?: number;
}

const DEFAULT_MIN = 400;
const DEFAULT_MAX = 700;
const DEFAULT_OVERLAP = 80;
const BOUNDARY_CHARS = new Set(['。', '！', '？', '；', '\n', '.', '!', '?', ';']);

/**
 * 文本切块：目标 400 至 700 字符，相邻切片重叠约 80 字符；
 * 在 [起始+最小长度, 最大长度] 区间内优先取最后一个句末边界，找不到边界则硬切。
 */
export function chunkText(input: string, options: ChunkOptions = {}): string[] {
  const minLength = options.minLength ?? DEFAULT_MIN;
  const maxLength = options.maxLength ?? DEFAULT_MAX;
  const overlap = options.overlap ?? DEFAULT_OVERLAP;

  const text = input
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (!text) {
    return [];
  }
  if (text.length <= maxLength) {
    return [text];
  }

  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    const hardEnd = Math.min(start + maxLength, text.length);
    let end = hardEnd;
    if (hardEnd < text.length) {
      const searchFrom = Math.min(start + minLength, hardEnd);
      for (let i = hardEnd - 1; i >= searchFrom; i -= 1) {
        if (BOUNDARY_CHARS.has(text[i]!)) {
          end = i + 1;
          break;
        }
      }
    }
    const piece = text.slice(start, end).trim();
    if (piece.length > 0) {
      chunks.push(piece);
    }
    if (end >= text.length) {
      break;
    }
    const nextStart = Math.max(end - overlap, start + 1);
    start = nextStart;
  }
  return chunks;
}
