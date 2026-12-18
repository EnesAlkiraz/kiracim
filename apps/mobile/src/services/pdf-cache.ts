import * as SecureStore from 'expo-secure-store';

const PDF_METADATA_KEY = 'kiracim_pdf_cache_metadata_v1';

const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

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
  const raw = await SecureStore.getItemAsync(PDF_METADATA_KEY, STORE_OPTIONS);
  if (!raw) return [];
  return parseEntries(raw);
}

export async function registerPdfCacheEntry(entry: PdfCacheEntry): Promise<void> {
  const current = await listPdfCacheEntries();
  const next = [entry, ...current.filter((item) => item.contractId !== entry.contractId)].slice(
    0,
    20,
  );
  await SecureStore.setItemAsync(PDF_METADATA_KEY, JSON.stringify(next), STORE_OPTIONS);
}

export async function clearPdfCacheMetadata(): Promise<void> {
  await SecureStore.deleteItemAsync(PDF_METADATA_KEY);
}
