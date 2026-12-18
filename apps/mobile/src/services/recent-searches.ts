import * as SecureStore from 'expo-secure-store';

const RECENT_SEARCHES_KEY = 'kiracim_recent_searches';
const MAX_RECENT = 8;

const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export async function loadRecentSearches(): Promise<string[]> {
  const raw = await SecureStore.getItemAsync(RECENT_SEARCHES_KEY, STORE_OPTIONS);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

export async function clearRecentSearches(): Promise<void> {
  await SecureStore.deleteItemAsync(RECENT_SEARCHES_KEY);
}

export async function rememberSearch(query: string): Promise<void> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return;
  const safe = trimmed.slice(0, 80);
  const current = await loadRecentSearches();
  const next = [safe, ...current.filter((item) => item !== safe)].slice(0, MAX_RECENT);
  await SecureStore.setItemAsync(RECENT_SEARCHES_KEY, JSON.stringify(next), STORE_OPTIONS);
}
