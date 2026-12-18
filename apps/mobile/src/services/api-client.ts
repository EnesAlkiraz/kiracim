import type { ApiErrorResponse, LoginInput, RegisterInput } from '@kiracim/shared';
import { clearLocalAuthData, loadTokens, saveTokens, type StoredTokens } from './secure-storage';

export interface SessionSummary {
  sessionId: string;
  deviceName: string;
  ipMasked: string | null;
  lastUsedAt: string;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface AccountProfile {
  userId: string;
  accountId: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: 'owner';
  emailVerified: boolean;
  totpEnabled: boolean;
  accountStatus: string;
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

function getApiBaseUrl(): string {
  const proc = process as { env?: Record<string, string | undefined> };
  const url = proc.env?.['EXPO_PUBLIC_API_URL'];
  return typeof url === 'string' && url.length > 0 ? url : 'http://localhost:3000';
}

const API_BASE_URL = getApiBaseUrl();

async function parseError(res: Response): Promise<ApiClientError> {
  try {
    const raw = (await res.json()) as unknown;
    if (
      typeof raw === 'object' &&
      raw !== null &&
      'error' in raw &&
      typeof (raw as ApiErrorResponse).error?.code === 'string' &&
      typeof (raw as ApiErrorResponse).error?.message === 'string'
    ) {
      const data = raw as ApiErrorResponse;
      return new ApiClientError(res.status, data.error.code, data.error.message);
    }
  } catch {
    // JSON ayrıştırma başarısız olursa genel hata dön
  }
  return new ApiClientError(res.status, 'INTERNAL_ERROR', 'Sunucu yanıtı okunamadı.');
}

async function requestJson<T>(path: string, init: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw await parseError(res);
  }
  return (await res.json()) as T;
}

async function authorizedJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const tokens = await loadTokens();
  if (!tokens) {
    throw new ApiClientError(401, 'UNAUTHORIZED', 'Oturum bulunamadı.');
  }

  try {
    return await requestJson<T>(path, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: `Bearer ${tokens.accessToken}`,
      },
    });
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 401) {
      const refreshed = await refreshTokens(tokens.refreshToken);
      return requestJson<T>(path, {
        ...init,
        headers: {
          ...(init.headers ?? {}),
          Authorization: `Bearer ${refreshed.accessToken}`,
        },
      });
    }
    throw err;
  }
}

export async function registerAccount(input: RegisterInput): Promise<{
  userId: string;
  accountId: string;
  emailVerificationRequired: boolean;
}> {
  return requestJson('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function loginAccount(input: LoginInput): Promise<StoredTokens> {
  const res = await requestJson<{
    accessToken: string;
    refreshToken: string;
  }>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const tokens: StoredTokens = {
    accessToken: res.accessToken,
    refreshToken: res.refreshToken,
  };
  await saveTokens(tokens);
  return tokens;
}

export async function refreshTokens(refreshToken: string): Promise<StoredTokens> {
  try {
    const res = await requestJson<{
      accessToken: string;
      refreshToken: string;
    }>('/api/v1/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });
    const nextTokens: StoredTokens = {
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
    };
    await saveTokens(nextTokens);
    return nextTokens;
  } catch (err) {
    await clearLocalAuthData();
    throw err;
  }
}

export async function logoutAccount(): Promise<void> {
  const tokens = await loadTokens();
  try {
    if (tokens) {
      await requestJson('/api/v1/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });
    }
  } finally {
    await clearLocalAuthData();
  }
}

export async function fetchProfile(): Promise<AccountProfile> {
  return authorizedJson<AccountProfile>('/api/v1/account/me');
}

export async function fetchSessions(): Promise<SessionSummary[]> {
  const data = await authorizedJson<{ sessions: SessionSummary[] }>('/api/v1/auth/sessions');
  return data.sessions;
}

export interface PropertySummary {
  id: string;
  name: string;
  city: string;
  district: string;
  ageYears: number | null;
  version: number;
}

export interface UnitSummary {
  id: string;
  propertyId: string;
  unitNumber: string;
  occupancyStatus: 'vacant' | 'occupied';
  version: number;
}

export interface TenantSummary {
  id: string;
  fullName: string;
  phone: string | null;
  version: number;
}

export async function listProperties(query: string): Promise<PropertySummary[]> {
  const data = await authorizedJson<{ items: PropertySummary[] }>(
    `/api/v1/properties?limit=20${query ? `&q=${encodeURIComponent(query)}` : ''}`,
  );
  return data.items;
}

export async function createProperty(input: {
  name: string;
  addressLine: string;
  city: string;
  district: string;
}): Promise<PropertySummary> {
  return authorizedJson<PropertySummary>('/api/v1/properties', {
    method: 'POST',
    body: JSON.stringify({ ...input, propertyType: 'residential' }),
  });
}

export async function archiveProperty(id: string, version: number): Promise<void> {
  await authorizedJson(`/api/v1/properties/${id}/archive`, {
    method: 'POST',
    body: JSON.stringify({ version }),
  });
}

export async function listUnits(propertyId: string): Promise<UnitSummary[]> {
  const data = await authorizedJson<{ items: UnitSummary[] }>(
    `/api/v1/units?propertyId=${encodeURIComponent(propertyId)}&limit=50`,
  );
  return data.items;
}

export async function createUnit(propertyId: string, unitNumber: string): Promise<UnitSummary> {
  return authorizedJson<UnitSummary>(`/api/v1/properties/${propertyId}/units`, {
    method: 'POST',
    body: JSON.stringify({ unitNumber }),
  });
}

export async function listTenants(query: string): Promise<TenantSummary[]> {
  const data = await authorizedJson<{ items: TenantSummary[] }>(
    `/api/v1/tenants?limit=20${query ? `&q=${encodeURIComponent(query)}` : ''}`,
  );
  return data.items;
}

export async function createTenant(input: {
  fullName: string;
  phone?: string;
}): Promise<TenantSummary> {
  return authorizedJson<TenantSummary>('/api/v1/tenants', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function archiveTenant(id: string, version: number): Promise<void> {
  await authorizedJson(`/api/v1/tenants/${id}/archive`, {
    method: 'POST',
    body: JSON.stringify({ version }),
  });
}

export async function revokeSession(sessionId: string): Promise<void> {
  await authorizedJson(`/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
}

export interface PanelSummary {
  totalProperties: number;
  activeTenants: number;
  totalUnits: number;
  vacantUnits: number;
  occupancyRatePercent: number;
  monthlyExpectedRent: { currency: string; amountMinor: number }[];
  monthlyRecordedRent: { currency: string; amountMinor: number }[];
  priorityCards: {
    kind: string;
    title: string;
    subtitle: string;
    dueOrEventDate: string | null;
  }[];
  disclaimer: string;
}

export interface SearchHit {
  type: 'property' | 'tenant' | 'contract';
  id: string;
  title: string;
  subtitle: string;
}

export interface RentYieldRow {
  propertyName: string;
  unitLabel: string;
  tenantName: string | null;
  currentMonthlyRentMinor: number | null;
  currency: string | null;
  collectedYtdMinor: number;
}

export interface YearlyRentSummary {
  year: number;
  currency: string;
  months: { month: number; expectedMinor: number; recordedMinor: number }[];
  totalExpectedMinor: number;
  totalRecordedMinor: number;
  disclaimer: string;
}

export async function fetchPanelSummary(): Promise<PanelSummary> {
  return authorizedJson<PanelSummary>('/api/v1/insights/panel');
}

export async function globalSearch(query: string): Promise<SearchHit[]> {
  const data = await authorizedJson<{ items: SearchHit[] }>(
    `/api/v1/insights/search?q=${encodeURIComponent(query)}&limit=20`,
  );
  return data.items;
}

export async function fetchRentYieldReport(year?: number): Promise<RentYieldRow[]> {
  const qs = year ? `?year=${year}` : '';
  const data = await authorizedJson<{ items: RentYieldRow[] }>(
    `/api/v1/insights/reports/rent-yield${qs}`,
  );
  return data.items;
}

export async function fetchYearlySummary(currency = 'TRY'): Promise<YearlyRentSummary> {
  return authorizedJson<YearlyRentSummary>(
    `/api/v1/insights/reports/yearly-summary?currency=${encodeURIComponent(currency)}`,
  );
}

export async function exportInsightsReport(
  report: 'rent_yield' | 'yearly_summary',
  format: 'csv' | 'json',
): Promise<string> {
  const tokens = await loadTokens();
  if (!tokens) {
    throw new ApiClientError(401, 'UNAUTHORIZED', 'Oturum bulunamadı.');
  }
  const res = await fetch(`${API_BASE_URL}/api/v1/insights/export`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.accessToken}`,
    },
    body: JSON.stringify({ report, format }),
  });
  if (!res.ok) {
    throw await parseError(res);
  }
  return res.text();
}
