import * as SecureStore from 'expo-secure-store';

const WEB_KEY_PREFIX = 'kiracim_secure:';

export function isWebPersistentStorage(): boolean {
  return typeof localStorage !== 'undefined';
}

const NATIVE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

function webStorageKey(key: string): string {
  return `${WEB_KEY_PREFIX}${key}`;
}

export async function getPersistentItem(key: string): Promise<string | null> {
  if (isWebPersistentStorage()) {
    try {
      return localStorage.getItem(webStorageKey(key));
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key, NATIVE_STORE_OPTIONS);
}

export async function setPersistentItem(key: string, value: string): Promise<void> {
  if (isWebPersistentStorage()) {
    localStorage.setItem(webStorageKey(key), value);
    return;
  }
  await SecureStore.setItemAsync(key, value, NATIVE_STORE_OPTIONS);
}

export async function deletePersistentItem(key: string): Promise<void> {
  if (isWebPersistentStorage()) {
    localStorage.removeItem(webStorageKey(key));
    return;
  }
  await SecureStore.deleteItemAsync(key);
}