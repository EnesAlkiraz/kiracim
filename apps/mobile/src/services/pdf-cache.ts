import {
  deletePersistentItem,
  getPersistentItem,
  setPersistentItem,
} from './persistent-storage';

const PDF_METADATA_KEY = 'kiracim_pdf_cache_metadata_v1';

export interface PdfCacheEntry {
  contractId: string;
  fileName: string;
  cachedAt: string;
}

function parseEntries(raw: string): PdfCacheEntry[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is PdfCacheEntry => {
      if (typeof item !== 'object' || item === null) return false;
      const row = item as PdfCacheEntry;
      return (
        typeof row.contractId === 'string' &&
        typeof row.fileName === 'string' &&
        typeof row.cachedAt === 'string'
      );
    });
  } catch {
    return [];
  }
}

export async function listPdfCacheEntries(): Promise<PdfCacheEntry[]> {
  const raw = await getPersistentItem(PDF_METADATA_KEY);
  if (!raw) return [];
  return parseEntries(raw);
}

export async function registerPdfCacheEntry(entry: PdfCacheEntry): Promise<void> {
  const current = await listPdfCacheEntries();
  const next = [entry, ...current.filter((item) => item.contractId !== entry.contractId)].slice(
    0,
    20,
  );
  await setPersistentItem(PDF_METADATA_KEY, JSON.stringify(next));
}

export async function clearPdfCacheMetadata(): Promise<void> {
  await deletePersistentItem(PDF_METADATA_KEY);
}
