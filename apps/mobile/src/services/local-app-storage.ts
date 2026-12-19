import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const memoryFallback = new Map<string, string>();

export function isWebLocalStorage(): boolean {
  return Platform.OS === 'web' && typeof localStorage !== 'undefined';
}

export async function getAppStorageItem(key: string): Promise<string | null> {
  if (isWebLocalStorage()) {
    try {
      return localStorage.getItem(key);
    } catch {
      return memoryFallback.get(key) ?? null;
    }
  }
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return memoryFallback.get(key) ?? null;
  }
}

export async function setAppStorageItem(key: string, value: string): Promise<void> {
  if (isWebLocalStorage()) {
    try {
      localStorage.setItem(key, value);
      return;
    } catch {
      memoryFallback.set(key, value);
      return;
    }
  }
  try {
    await AsyncStorage.setItem(key, value);
  } catch {
    memoryFallback.set(key, value);
  }
}

export async function deleteAppStorageItem(key: string): Promise<void> {
  if (isWebLocalStorage()) {
    try {
      localStorage.removeItem(key);
      return;
    } catch {
      memoryFallback.delete(key);
      return;
    }
  }
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    memoryFallback.delete(key);
  }
}