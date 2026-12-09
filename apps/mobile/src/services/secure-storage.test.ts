import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();

vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  setItemAsync: vi.fn(async (key: string, value: string) => {
    store.set(key, value);
  }),
  getItemAsync: vi.fn(async (key: string) => store.get(key) ?? null),
  deleteItemAsync: vi.fn(async (key: string) => {
    store.delete(key);
  }),
}));

import { clearLocalAuthData, loadTokens, saveTokens } from './secure-storage.js';

describe('secure-storage', () => {
  beforeEach(() => {
    store.clear();
  });

  it('tokenları Keychain/Keystore katmanında saklar ve çıkışta temizler', async () => {
    await saveTokens({
      accessToken: 'access-123',
      refreshToken: 'refresh-456',
    });

    const loaded = await loadTokens();
    expect(loaded).toEqual({
      accessToken: 'access-123',
      refreshToken: 'refresh-456',
    });

    await clearLocalAuthData();
    const afterClear = await loadTokens();
    expect(afterClear).toBeNull();
  });
});
