/**
 * Reading a file someone attaches for the assistant: what kind it is (by its first bytes, not
 * just its name), whether it is small enough, and what Claude gets. Images and PDFs go as they
 * are (Claude looks at them); spreadsheets become text tables and text files stay text.
 */
import { ASSISTANT_FILE_LIMITS, type AssistantAttachmentKind } from '@config-platform/schema';
import JSZip from 'jszip';
import { parseCsvContent, parseXlsxContent } from '../records/import/file-parser.js';

export interface ReadAttachment {
  kind: AssistantAttachmentKind;
  mediaType: string;
  /** Images and PDFs, as uploaded */
  data?: Buffer;
  /** Spreadsheets and text files, as the assistant reads them */
  text?: string;
  note?: string;
}

export class AttachmentError extends Error {
  readonly status = 400;
}

const MB = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;
const starts = (buf: Buffer, bytes: number[], at = 0) => bytes.every((b, i) => buf[at + i] === b);

function imageType(buf: Buffer): string | null {
  if (starts(buf, [0x89, 0x50, 0x4e, 0x47])) return 'image/png';
  if (starts(buf, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts(buf, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (starts(buf, [0x52, 0x49, 0x46, 0x46]) && starts(buf, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  return null;
}

/** Pages in a PDF, counted roughly (some PDFs hide them; then 0) */
export function pdfPages(buf: Buffer): number {
  return (buf.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v as string | number | boolean);
}

/** A value as a CSV cell */
const cell = (v: unknown) => {
  const s = cellText(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

/** Rows of one sheet as CSV text within `budget` characters; says how many rows fit */
function sheetText(title: string, columns: string[], rows: Record<string, unknown>[], budget: number): { text: string; shown: number } {
  const lines = [columns.map(cell).join(',')];
  let used = lines[0].length;
  let shown = 0;
  for (const row of rows) {
    const line = columns.map((c) => cell(row[c])).join(',');
    if (used + line.length + 1 > budget) break;
    lines.push(line);
    used += line.length + 1;
    shown++;
  }
  const count = shown < rows.length ? `${rows.length.toLocaleString('en-US')} rows; the first ${shown.toLocaleString('en-US')} shown` : `${rows.length.toLocaleString('en-US')} rows`;
  return { text: `${title} (${count}):\n${lines.join('\n')}`, shown };
}

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** The sheets' own names, in order (the row reader only knows them as Sheet1, Sheet2, …) */
async function sheetNames(buf: Buffer): Promise<string[]> {
  try {
    const xml = (await (await JSZip.loadAsync(buf)).file('xl/workbook.xml')?.async('string')) ?? '';
    return [...xml.matchAll(/<sheet\b[^>]*?\bname="([^"]*)"/g)].map((m) => m[1].replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => XML_ENTITIES[e]));
  } catch {
    return [];
  }
}

async function readSpreadsheet(buf: Buffer, name: string): Promise<ReadAttachment> {
  const isCsv = /\.csv$/i.test(name) && !starts(buf, [0x50, 0x4b, 0x03, 0x04]);
  const budget = ASSISTANT_FILE_LIMITS.textChars;
  if (isCsv) {
    const t = parseCsvContent(buf);
    const { text, shown } = sheetText('Table', t.columns, t.rows, budget);
    return { kind: 'sheet', mediaType: 'text/csv', text, ...(shown < t.rows.length ? { note: `first ${shown} of ${t.rows.length} rows` } : {}) };
  }
  const first = await parseXlsxContent(buf);
  const titles = await sheetNames(buf);
  const parts: string[] = [];
  const notes: string[] = [];
  let left = budget;
  for (const [i, sheet] of first.sheets.slice(0, 6).entries()) {
    const title = titles.length === first.sheets.length ? titles[i] : sheet;
    if (left < 500) {
      notes.push(`sheet "${title}" left out`);
      continue;
    }
    const t = sheet === first.selectedSheet ? first : await parseXlsxContent(buf, sheet);
    const { text, shown } = sheetText(`Sheet "${title}"`, t.columns, t.rows, left);
    parts.push(text);
    left -= text.length;
    if (shown < t.rows.length) notes.push(`"${title}": first ${shown} of ${t.rows.length} rows`);
  }
  if (first.sheets.length > 6) notes.push(`${first.sheets.length - 6} more sheets left out`);
  return {
    kind: 'sheet',
    mediaType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    text: parts.join('\n\n'),
    ...(notes.length ? { note: notes.join('; ') } : {}),
  };
}

function readImage(buf: Buffer, mediaType: string): ReadAttachment {
  if (buf.length > ASSISTANT_FILE_LIMITS.imageBytes) throw new AttachmentError(`Images can be up to ${MB(ASSISTANT_FILE_LIMITS.imageBytes)}`);
  return { kind: 'image', mediaType, data: buf };
}

function readPdf(buf: Buffer): ReadAttachment {
  if (buf.length > ASSISTANT_FILE_LIMITS.pdfBytes) throw new AttachmentError(`PDFs can be up to ${MB(ASSISTANT_FILE_LIMITS.pdfBytes)}`);
  const pages = pdfPages(buf);
  if (pages > ASSISTANT_FILE_LIMITS.pdfPages) {
    throw new AttachmentError(`PDFs can have up to ${ASSISTANT_FILE_LIMITS.pdfPages} pages (this one has ${pages}); attach the pages you need`);
  }
  const note = pages === 1 ? '1 page' : `${pages} pages`;
  return { kind: 'pdf', mediaType: 'application/pdf', data: buf, ...(pages ? { note } : {}) };
}

function readText(buf: Buffer): ReadAttachment {
  const text = buf.toString('utf8');
  if (text.includes('\u0000')) throw new AttachmentError("That doesn't look like a text file");
  if (text.length <= ASSISTANT_FILE_LIMITS.textChars) return { kind: 'text', mediaType: 'text/plain', text };
  return { kind: 'text', mediaType: 'text/plain', text: text.slice(0, ASSISTANT_FILE_LIMITS.textChars), note: 'only the start is used' };
}

/** What a file is and what the assistant gets from it; refuses files it can't use */
export async function readAttachment(buf: Buffer, name: string): Promise<ReadAttachment> {
  if (!buf.length) throw new AttachmentError('The file is empty');
  const image = imageType(buf);
  if (image) return readImage(buf, image);
  if (starts(buf, [0x25, 0x50, 0x44, 0x46])) return readPdf(buf);
  if (/\.(xlsx|csv)$/i.test(name)) {
    try {
      return await readSpreadsheet(buf, name);
    } catch (err) {
      throw new AttachmentError(`That spreadsheet couldn't be read: ${err instanceof Error ? err.message : 'unknown problem'}`);
    }
  }
  if (/\.(txt|md|json)$/i.test(name)) return readText(buf);
  throw new AttachmentError('The assistant can read images (PNG, JPEG, GIF, WebP), PDFs, Excel or CSV sheets, and text files. For Word documents, save them as PDF first.');
}
