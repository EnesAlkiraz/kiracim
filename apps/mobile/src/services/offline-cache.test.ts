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

import {
  clearOfflineCache,
  loadOfflineSnapshot,
  saveOfflinePanel,
  type OfflineSnapshot,
} from './offline-cache';
import type { PanelSummary } from './api-client';

const panel: PanelSummary = {
  totalProperties: 1,
  activeTenants: 1,
  totalUnits: 2,
  vacantUnits: 1,
  occupancyRatePercent: 50,
  renovationProperties: 0,
  vacantProperties: 1,
  monthlyExpectedRent: [{ currency: 'TRY', amountMinor: 100_00 }],
  monthlyRecordedRent: [],
  priorityCards: [
    {
      kind: 'reminder',
      title: 'Hatırlatma',
      subtitle: 'Test',
      dueOrEventDate: '2026-01-01',
    },
  ],
  disclaimer: 'Test',
};

describe('offline-cache', () => {
  beforeEach(() => {
    store.clear();
  });

  it('panel özetini kaydeder ve okur', async () => {
    await saveOfflinePanel(panel);
    const snapshot = await loadOfflineSnapshot();
    expect(snapshot?.panel?.totalProperties).toBe(1);
    expect(snapshot?.reminders).toHaveLength(1);
  });

  it('çıkışta önbellek temizlenir', async () => {
    await saveOfflinePanel(panel);
    await clearOfflineCache();
    const after: OfflineSnapshot | null = await loadOfflineSnapshot();
    expect(after).toBeNull();
  });
});
