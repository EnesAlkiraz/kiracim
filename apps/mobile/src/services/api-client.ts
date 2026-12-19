import type { LoginInput, RegisterInput } from '@kiracim/shared';
import { ApiClientError } from './api-errors';
import type {
  AccountProfile,
  LeaseContractDetail,
  PanelSummary,
  PropertySummary,
  RentPeriodSummary,
  RentYieldRow,
  SearchHit,
  SessionSummary,
  TenantSummary,
  UnitSummary,
  YearlyRentSummary,
} from './domain-types';
import {
  archiveLocalContract,
  archiveLocalProperty,
  archiveLocalTenant,
  archiveLocalUnit,
  createLocalContract,
  createLocalProperty,
  createLocalTenant,
  createLocalUnit,
  ensureLocalDatabase,
  exportLocalRentYield,
  getLocalContract,
  getLocalProperty,
  getLocalPanelSummary,
  getLocalProfile,
  getLocalRentYieldReport,
  getLocalSessions,
  getLocalYearlySummary,
  listLocalContractsForUnit,
  listLocalProperties,
  listLocalRentPeriods,
  listLocalTenants,
  listLocalUnits,
  localGlobalSearch,
  markLocalRentPeriodPaid,
  registerLocalAccount,
  resetLocalDatabase,
  updateLocalContract,
  updateLocalProfile,
  updateLocalProperty,
  updateLocalTenant,
  updateLocalUnit,
} from './local-data-store';
import type { StoredTokens } from './secure-storage';

export { ApiClientError };
export type {
  AccountProfile,
  LeaseContractDetail,
  PanelSummary,
  PropertySummary,
  RentPeriodSummary,
  RentYieldRow,
  SearchHit,
  SessionSummary,
  TenantSummary,
  UnitSummary,
  YearlyRentSummary,
};

function wrap<T>(fn: () => Promise<T>): Promise<T> {
  return fn().catch((err: unknown) => {
    if (err instanceof ApiClientError) throw err;
    const message = err instanceof Error ? err.message : 'İşlem tamamlanamadı.';
    throw new ApiClientError(400, 'LOCAL_ERROR', message);
  });
}

export async function registerAccount(input: RegisterInput): Promise<{
  userId: string;
  accountId: string;
  emailVerificationRequired: boolean;
}> {
  return wrap(() => registerLocalAccount(input));
}

export async function loginAccount(_input: LoginInput): Promise<StoredTokens> {
  await ensureLocalDatabase();
  return { accessToken: 'local', refreshToken: 'local' };
}

export function refreshTokens(_refreshToken: string): Promise<StoredTokens> {
  return Promise.resolve({ accessToken: 'local', refreshToken: 'local' });
}

export async function logoutAccount(): Promise<void> {
  /* Yerel kira verisi korunur; sunucu oturumu yok. */
}

export async function fetchProfile(): Promise<AccountProfile> {
  return getLocalProfile();
}

export async function fetchSessions(): Promise<SessionSummary[]> {
  return getLocalSessions();
}

export async function revokeSession(_sessionId: string): Promise<void> {
  /* Tek cihaz oturumu. */
}

export async function updateAccountProfile(input: {
  fullName?: string;
  email?: string;
  phone?: string | null;
}): Promise<AccountProfile> {
  return wrap(() => updateLocalProfile(input));
}

export async function getProperty(
  id: string,
): Promise<PropertySummary & { addressLine: string }> {
  return wrap(() => getLocalProperty(id));
}

export async function listProperties(query: string): Promise<PropertySummary[]> {
  return listLocalProperties(query);
}

export async function createProperty(input: {
  name: string;
  addressLine: string;
  city: string;
  district: string;
}): Promise<PropertySummary> {
  return wrap(() => createLocalProperty(input));
}

export async function updateProperty(
  id: string,
  input: Partial<{
    name: string;
    addressLine: string;
    city: string;
    district: string;
    ageYears: number | null;
  }>,
  version: number,
): Promise<PropertySummary> {
  return wrap(() => updateLocalProperty(id, input, version));
}

export async function archiveProperty(id: string, version: number): Promise<void> {
  return wrap(() => archiveLocalProperty(id, version));
}

export async function listUnits(propertyId: string): Promise<UnitSummary[]> {
  return listLocalUnits(propertyId);
}

export async function createUnit(propertyId: string, unitNumber: string): Promise<UnitSummary> {
  return wrap(() => createLocalUnit(propertyId, unitNumber));
}

export async function updateUnit(
  id: string,
  unitNumber: string,
  version: number,
): Promise<UnitSummary> {
  return wrap(() => updateLocalUnit(id, { unitNumber }, version));
}

export async function archiveUnit(id: string, version: number): Promise<void> {
  return wrap(() => archiveLocalUnit(id, version));
}

export async function listTenants(query: string): Promise<TenantSummary[]> {
  return listLocalTenants(query);
}

export async function createTenant(input: {
  fullName: string;
  phone?: string;
}): Promise<TenantSummary> {
  return wrap(() => createLocalTenant(input));
}

export async function updateTenant(
  id: string,
  input: { fullName?: string; phone?: string | null },
  version: number,
): Promise<TenantSummary> {
  return wrap(() => updateLocalTenant(id, input, version));
}

export async function archiveTenant(id: string, version: number): Promise<void> {
  return wrap(() => archiveLocalTenant(id, version));
}

export async function listContractsForUnit(unitId: string): Promise<LeaseContractDetail[]> {
  return listLocalContractsForUnit(unitId);
}

export async function createLeaseContract(input: {
  unitId: string;
  tenantId: string;
  startDate: string;
  monthlyRentMinor: number;
  currency?: string;
  paymentDay?: number;
}): Promise<LeaseContractDetail> {
  return wrap(() => createLocalContract(input));
}

export async function updateLeaseContract(
  id: string,
  input: Partial<{
    startDate: string;
    endDate: string | null;
    monthlyRentMinor: number;
    paymentDay: number;
  }>,
  version: number,
): Promise<LeaseContractDetail> {
  return wrap(() => updateLocalContract(id, input, version));
}

export async function archiveLeaseContract(id: string, version: number): Promise<void> {
  return wrap(() => archiveLocalContract(id, version));
}

export async function fetchLeaseContract(
  contractId: string,
  _signal?: AbortSignal,
): Promise<LeaseContractDetail> {
  return wrap(() => getLocalContract(contractId));
}

export async function listRentPeriods(contractId: string): Promise<RentPeriodSummary[]> {
  return listLocalRentPeriods(contractId);
}

export async function markRentPeriodPaid(periodId: string, version: number): Promise<RentPeriodSummary> {
  return wrap(() => markLocalRentPeriodPaid(periodId, version));
}

export async function fetchPanelSummary(_signal?: AbortSignal): Promise<PanelSummary> {
  return getLocalPanelSummary();
}

export async function globalSearch(query: string): Promise<SearchHit[]> {
  return localGlobalSearch(query);
}

export async function fetchRentYieldReport(_year?: number): Promise<RentYieldRow[]> {
  return getLocalRentYieldReport();
}

export async function fetchYearlySummary(currency = 'TRY'): Promise<YearlyRentSummary> {
  return getLocalYearlySummary(currency);
}

export async function exportInsightsReport(
  _report: 'rent_yield' | 'yearly_summary',
  format: 'csv' | 'json',
): Promise<string> {
  return exportLocalRentYield(format);
}

export async function resetLocalAppData(): Promise<void> {
  return wrap(() => resetLocalDatabase());
}