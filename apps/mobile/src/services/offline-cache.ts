import * as SecureStore from 'expo-secure-store';
import type { PanelSummary, PropertySummary } from './api-client';

const OFFLINE_SNAPSHOT_KEY = 'kiracim_offline_snapshot_v1';

const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export interface ContractSummaryCache {
  id: string;
  title: string;
  subtitle: string;
  lifecycleStatus: string;
  savedAt: string;
}

export interface OfflineSnapshot {
  savedAt: string;
  panel: PanelSummary | null;
  properties: PropertySummary[];
  reminders: PanelSummary['priorityCards'];
  contracts: ContractSummaryCache[];
}

function isPanelSummary(value: unknown): value is PanelSummary {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as PanelSummary;
  return typeof row.totalProperties === 'number' && Array.isArray(row.priorityCards);
}

function isPropertySummary(value: unknown): value is PropertySummary {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as PropertySummary;
  return typeof row.id === 'string' && typeof row.name === 'string';
}

function parseSnapshot(raw: string): OfflineSnapshot | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return null;
    const row = parsed as OfflineSnapshot;
    if (typeof row.savedAt !== 'string') return null;
    const panel = row.panel === null || isPanelSummary(row.panel) ? row.panel : null;
    const properties = Array.isArray(row.properties)
      ? row.properties.filter(isPropertySummary)
      : [];
    const reminders = Array.isArray(row.reminders) ? row.reminders : [];
    const contracts = Array.isArray(row.contracts)
      ? row.contracts.filter((item): item is ContractSummaryCache => {
          if (typeof item !== 'object' || item === null) return false;
          return typeof item.id === 'string' && typeof item.title === 'string';
        })
      : [];
    return { savedAt: row.savedAt, panel, properties, reminders, contracts };
  } catch {
    return null;
  }
}

export async function loadOfflineSnapshot(): Promise<OfflineSnapshot | null> {
  const raw = await SecureStore.getItemAsync(OFFLINE_SNAPSHOT_KEY, STORE_OPTIONS);
  if (!raw) return null;
  return parseSnapshot(raw);
}

export async function saveOfflinePanel(panel: PanelSummary): Promise<void> {
  const current = (await loadOfflineSnapshot()) ?? {
    savedAt: new Date().toISOString(),
    panel: null,
    properties: [],
    reminders: [],
    contracts: [],
  };
  const next: OfflineSnapshot = {
    ...current,
    savedAt: new Date().toISOString(),
    panel,
    reminders: panel.priorityCards,
  };
  await SecureStore.setItemAsync(OFFLINE_SNAPSHOT_KEY, JSON.stringify(next), STORE_OPTIONS);
}

export async function saveOfflineProperties(properties: PropertySummary[]): Promise<void> {
  const current = (await loadOfflineSnapshot()) ?? {
    savedAt: new Date().toISOString(),
    panel: null,
    properties: [],
    reminders: [],
    contracts: [],
  };
  const next: OfflineSnapshot = {
    ...current,
    savedAt: new Date().toISOString(),
    properties,
  };
  await SecureStore.setItemAsync(OFFLINE_SNAPSHOT_KEY, JSON.stringify(next), STORE_OPTIONS);
}

export async function rememberContractSummary(entry: ContractSummaryCache): Promise<void> {
  const current = (await loadOfflineSnapshot()) ?? {
    savedAt: new Date().toISOString(),
    panel: null,
    properties: [],
    reminders: [],
    contracts: [],
  };
  const without = current.contracts.filter((item) => item.id !== entry.id);
  const nextContracts = [{ ...entry, savedAt: new Date().toISOString() }, ...without].slice(0, 12);
  const next: OfflineSnapshot = {
    ...current,
    savedAt: new Date().toISOString(),
    contracts: nextContracts,
  };
  await SecureStore.setItemAsync(OFFLINE_SNAPSHOT_KEY, JSON.stringify(next), STORE_OPTIONS);
}

export async function clearOfflineCache(): Promise<void> {
  await SecureStore.deleteItemAsync(OFFLINE_SNAPSHOT_KEY);
}
