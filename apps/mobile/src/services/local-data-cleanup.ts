import { clearAppLockTimestamps } from './app-lock';
import { clearOfflineCache } from './offline-cache';
import { clearPdfCacheMetadata } from './pdf-cache';
import { clearRecentSearches } from './recent-searches';
import { clearLocalAuthData } from './secure-storage';

/** Oturum kapatma: belirteçler ve hassas yerel önbellek. */
export async function clearAllLocalSensitiveData(): Promise<void> {
  await Promise.all([
    clearLocalAuthData(),
    clearOfflineCache(),
    clearRecentSearches(),
    clearPdfCacheMetadata(),
    clearAppLockTimestamps(),
  ]);
}
