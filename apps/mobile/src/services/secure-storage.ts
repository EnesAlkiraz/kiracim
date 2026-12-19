import {
  deletePersistentItem,
  getPersistentItem,
  setPersistentItem,
} from './persistent-storage';

const ACCESS_TOKEN_KEY = 'kiracim_access_token';
const REFRESH_TOKEN_KEY = 'kiracim_refresh_token';

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

export async function saveTokens(tokens: StoredTokens): Promise<void> {
  await Promise.all([
    setPersistentItem(ACCESS_TOKEN_KEY, tokens.accessToken),
    setPersistentItem(REFRESH_TOKEN_KEY, tokens.refreshToken),
  ]);
}

export async function loadTokens(): Promise<StoredTokens | null> {
  const [accessToken, refreshToken] = await Promise.all([
    getPersistentItem(ACCESS_TOKEN_KEY),
    getPersistentItem(REFRESH_TOKEN_KEY),
  ]);
  if (!accessToken || !refreshToken) {
    return null;
  }
  return { accessToken, refreshToken };
}

export async function clearLocalAuthData(): Promise<void> {
  await Promise.all([
    deletePersistentItem(ACCESS_TOKEN_KEY),
    deletePersistentItem(REFRESH_TOKEN_KEY),
  ]);
}