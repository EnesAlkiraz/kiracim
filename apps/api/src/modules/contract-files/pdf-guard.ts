import { createHash } from 'node:crypto';
import { CONTRACT_FILE_MAX_BYTES } from '@kiracim/shared';

const PDF_MAGIC = '%PDF-';

const ACTIVE_TOKENS = [
  '/JavaScript',
  '/EmbeddedFiles',
  '/EmbeddedFile',
  '/SubmitForm',
  '/ImportData',
  '/RichMedia',
  '/OpenAction',
  '/Rendition',
  '/Launch',
  '/GoToE',
  '/GoToR',
  '/Movie',
  '/Sound',
  '/AA',
  '/JS',
];

const EICAR_MARK = 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE';

export type MalwareVerdict = 'clean' | 'infected';

export interface MalwareScanner {
  scan(bytes: Buffer): Promise<MalwareVerdict>;
}

function isNameChar(value: number): boolean {
  return (
    (value >= 48 && value <= 57) || (value >= 65 && value <= 90) || (value >= 97 && value <= 122)
  );
}

function tokenAt(bytes: Buffer, token: string): boolean {
  const needle = Buffer.from(token, 'latin1');
  let from = 0;
  while (from < bytes.length) {
    const idx = bytes.indexOf(needle, from);
    if (idx < 0) return false;
    const next = idx + needle.length;
    if (next >= bytes.length || !isNameChar(bytes[next] ?? 0)) return true;
    from = idx + 1;
  }
  return false;
}

export function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function hasPdfSignature(bytes: Buffer): boolean {
  return bytes.length >= PDF_MAGIC.length && bytes.subarray(0, PDF_MAGIC.length).toString('latin1') === PDF_MAGIC;
}

export function withinSizeLimit(bytes: Buffer): boolean {
  return bytes.length > 0 && bytes.length <= CONTRACT_FILE_MAX_BYTES;
}

export function hasActivePdfContent(bytes: Buffer): boolean {
  return ACTIVE_TOKENS.some((token) => tokenAt(bytes, token));
}

/** Orijinal baytları değiştirmez; eşit uzunlukta yeni bir kopya döner. */
export function neutralizePdfCopy(bytes: Buffer): Buffer {
  const out = Buffer.from(bytes);
  for (const token of ACTIVE_TOKENS) {
    const needle = Buffer.from(token, 'latin1');
    let from = 0;
    while (from < out.length) {
      const idx = out.indexOf(needle, from);
      if (idx < 0) break;
      const next = idx + needle.length;
      if (next >= out.length || !isNameChar(out[next] ?? 0)) {
        for (let i = 1; i < needle.length; i += 1) out[idx + i] = 0x58;
      }
      from = idx + needle.length;
    }
  }
  return out;
}

export function scanPdfBytes(bytes: Buffer): MalwareVerdict {
  if (bytes.toString('latin1').includes(EICAR_MARK)) return 'infected';
  return 'clean';
}

export const signatureMalwareScanner: MalwareScanner = {
  async scan(bytes: Buffer): Promise<MalwareVerdict> {
    return scanPdfBytes(bytes);
  },
};
