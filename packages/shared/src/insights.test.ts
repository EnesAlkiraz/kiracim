import { describe, expect, it } from 'vitest';
import { globalSearch, type AccountInsightsSnapshot } from './insights.js';

function emptySnapshot(overrides?: Partial<AccountInsightsSnapshot>): AccountInsightsSnapshot {
  return {
    properties: [],
    units: [],
    tenants: [],
    tenancies: [],
    contracts: [],
    rentPeriods: [],
    increaseRules: [],
    increaseHistory: [],
    attachmentCountByContractId: new Map(),
    ...overrides,
  };
}

describe('globalSearch Türkçe eşleşme', () => {
  const snapshot = emptySnapshot({
    properties: [
      {
        id: 'p1',
        name: 'Kıyı Apart',
        city: 'İstanbul',
        district: 'Şişli',
        propertyType: 'residential',
        searchNormalized: 'istanbul sisli kiyi apart',
      },
      {
        id: 'p2',
        name: 'Doğu Konut',
        city: 'Iğdır',
        district: 'Merkez',
        propertyType: 'residential',
        searchNormalized: 'igdir merkez dogu konut',
      },
    ],
  });

  it('"İstanbul" araması İstanbul mülkünü bulur', () => {
    const hits = globalSearch(snapshot, 'İstanbul', undefined, 10);
    expect(hits.some((h) => h.id === 'p1')).toBe(true);
  });

  it('"ığdır" araması Iğdır mülkünü bulur', () => {
    const hits = globalSearch(snapshot, 'ığdır', undefined, 10);
    expect(hits.some((h) => h.id === 'p2')).toBe(true);
  });

  it('"Şişli" araması ilçe kaydını bulur', () => {
    const hits = globalSearch(snapshot, 'Şişli', undefined, 10);
    expect(hits.some((h) => h.id === 'p1')).toBe(true);
  });
});