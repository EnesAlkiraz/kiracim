import type { PanelSummary, PropertySummary } from './api-client';
import {
  deletePersistentItem,
  getPersistentItem,
  setPersistentItem,
} from './persistent-storage';

const OFFLINE_SNAPSHOT_KEY = 'kiracim_offline_snapshot_v1';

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

function normalizeCachedProperty(row: PropertySummary): PropertySummary {
  return {
    ...row,
    kind: row.kind ?? 'apartment',
    status: row.status ?? 'vacant',
    monthlyRentMinor: row.monthlyRentMinor ?? 0,
    duesMinor: row.duesMinor ?? 0,
    depositMinor: row.depositMinor ?? 0,
    paymentDay: row.paymentDay ?? 1,
    notes: row.notes ?? '',
    tenantId: row.tenantId ?? null,
    tenantName: row.tenantName ?? null,
    maintenanceNotes: Array.isArray(row.maintenanceNotes) ? row.maintenanceNotes : [],
  };
}

function parseSnapshot(raw: string): OfflineSnapshot | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return null;
    const row = parsed as OfflineSnapshot;
    if (typeof row.savedAt !== 'string') return null;
    const panel = row.panel === null || isPanelSummary(row.panel) ? row.panel : null;
    const properties = Array.isArray(row.properties)
      ? row.properties.filter(isPropertySummary).map(normalizeCachedProperty)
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
  const raw = await getPersistentItem(OFFLINE_SNAPSHOT_KEY);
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
  await setPersistentItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(next));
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
  await setPersistentItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(next));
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
  await setPersistentItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(next));
}

export async function clearOfflineCache(): Promise<void> {
  await deletePersistentItem(OFFLINE_SNAPSHOT_KEY);
}
