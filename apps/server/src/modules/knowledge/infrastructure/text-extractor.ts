import path from 'path';

import { Injectable } from '@nestjs/common';
import * as cheerio from 'cheerio';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import * as XLSX from 'xlsx';

export const MAX_EXTRACTED_CHARS = 200000;

export interface ExtractedText {
  text: string;
  parsed: boolean;
}

/** 文件正文抽取：txt、md、csv、html、pdf、docx、xlsx、xls；其余类型仅保留元数据 */
@Injectable()
export class TextExtractor {
  async extractFromBuffer(buffer: Buffer, fileName: string): Promise<ExtractedText> {
    const ext = path.extname(fileName).toLowerCase();
    try {
      switch (ext) {
        case '.txt':
        case '.md':
        case '.csv':
          return { text: buffer.toString('utf8').slice(0, MAX_EXTRACTED_CHARS), parsed: true };
        case '.html':
        case '.htm': {
          const $ = cheerio.load(buffer.toString('utf8'));
          $('script, style, nav, footer, header, noscript').remove();
          const text = ($('article').first().text() || $('body').text() || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, MAX_EXTRACTED_CHARS);
          return { text, parsed: text.length > 0 };
        }
        case '.pdf': {
          const data = await pdfParse(buffer);
          return {
            text: (data.text ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_EXTRACTED_CHARS),
            parsed: true,
          };
        }
        case '.docx': {
          const result = await mammoth.extractRawText({ buffer });
          const text = (result.value ?? '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, MAX_EXTRACTED_CHARS);
          return { text, parsed: text.length > 0 };
        }
        case '.xlsx':
        case '.xls': {
          const workbook = XLSX.read(buffer, { type: 'buffer' });
          const parts: string[] = [];
          for (const sheetName of workbook.SheetNames) {
            const sheet = workbook.Sheets[sheetName];
            if (sheet) {
              parts.push(`# ${sheetName}\n${XLSX.utils.sheet_to_csv(sheet)}`);
            }
          }
          const text = parts.join('\n\n').slice(0, MAX_EXTRACTED_CHARS);
          return { text, parsed: text.length > 0 };
        }
        default:
          return { text: '', parsed: false };
      }
    } catch (error) {
      console.warn(
        `[text-extractor] 解析 ${ext} 失败，仅保留元数据：${error instanceof Error ? error.message : 'unknown'}`
      );
      return { text: '', parsed: false };
    }
  }
}
