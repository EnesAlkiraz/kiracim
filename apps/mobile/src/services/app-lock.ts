import * as LocalAuthentication from 'expo-local-authentication';
import {
  deletePersistentItem,
  getPersistentItem,
  isWebPersistentStorage,
  setPersistentItem,
} from './persistent-storage';

const APP_LOCK_KEY = 'kiracim_app_lock_v1';
const LAST_UNLOCK_KEY = 'kiracim_app_lock_last_unlock';

export interface AppLockSettings {
  enabled: boolean;
  pin: string | null;
  lockAfterMinutes: number;
  useBiometric: boolean;
}

const DEFAULT_SETTINGS: AppLockSettings = {
  enabled: false,
  pin: null,
  lockAfterMinutes: 5,
  useBiometric: false,
};

function parseSettings(raw: string): AppLockSettings {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_SETTINGS;
    const row = parsed as AppLockSettings;
    return {
      enabled: row.enabled === true,
      pin: typeof row.pin === 'string' && row.pin.length >= 4 ? row.pin : null,
      lockAfterMinutes:
        typeof row.lockAfterMinutes === 'number' && row.lockAfterMinutes >= 1
          ? Math.min(row.lockAfterMinutes, 60)
          : 5,
      useBiometric: row.useBiometric === true,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function loadAppLockSettings(): Promise<AppLockSettings> {
  const raw = await getPersistentItem(APP_LOCK_KEY);
  if (!raw) return DEFAULT_SETTINGS;
  return parseSettings(raw);
}

export async function saveAppLockSettings(settings: AppLockSettings): Promise<void> {
  const next: AppLockSettings = {
    enabled: settings.enabled && settings.pin !== null,
    pin: settings.pin,
    lockAfterMinutes: settings.lockAfterMinutes,
    useBiometric: settings.useBiometric,
  };
  await setPersistentItem(APP_LOCK_KEY, JSON.stringify(next));
}

export async function markUnlocked(): Promise<void> {
  await setPersistentItem(LAST_UNLOCK_KEY, new Date().toISOString());
}

export async function shouldRequireUnlock(): Promise<boolean> {
  const settings = await loadAppLockSettings();
  if (!settings.enabled || !settings.pin) return false;
  const lastRaw = await getPersistentItem(LAST_UNLOCK_KEY);
  if (!lastRaw) return true;
  const last = Date.parse(lastRaw);
  if (Number.isNaN(last)) return true;
  const elapsedMs = Date.now() - last;
  return elapsedMs > settings.lockAfterMinutes * 60_000;
}

export function verifyPin(settings: AppLockSettings, candidate: string): boolean {
  return settings.pin !== null && settings.pin === candidate;
}

export async function biometricUnlockAvailable(): Promise<boolean> {
  if (isWebPersistentStorage()) return false;
  const compatible = await LocalAuthentication.hasHardwareAsync();
  if (!compatible) return false;
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  return enrolled;
}

export async function authenticateWithBiometric(reason: string): Promise<boolean> {
  if (isWebPersistentStorage()) return false;
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: reason,
    cancelLabel: 'İptal',
    disableDeviceFallback: true,
  });
  return result.success;
}

export async function clearAppLockTimestamps(): Promise<void> {
  await deletePersistentItem(LAST_UNLOCK_KEY);
}
