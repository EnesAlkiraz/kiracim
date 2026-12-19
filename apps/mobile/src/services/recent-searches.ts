import {
  deletePersistentItem,
  getPersistentItem,
  setPersistentItem,
} from './persistent-storage';

const RECENT_SEARCHES_KEY = 'kiracim_recent_searches';
const MAX_RECENT = 8;

export async function loadRecentSearches(): Promise<string[]> {
  const raw = await getPersistentItem(RECENT_SEARCHES_KEY);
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
  await deletePersistentItem(RECENT_SEARCHES_KEY);
}

export async function rememberSearch(query: string): Promise<void> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return;
  const safe = trimmed.slice(0, 80);
  const current = await loadRecentSearches();
  const next = [safe, ...current.filter((item) => item !== safe)].slice(0, MAX_RECENT);
  await setPersistentItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
}
