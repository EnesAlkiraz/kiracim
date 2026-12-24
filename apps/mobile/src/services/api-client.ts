import type { LoginInput, RegisterInput } from '@kiracim/shared';
import { ApiClientError } from './api-errors';
import {
  isRemoteAuthEnabled,
  signInWithEmail,
  signOutCloud,
  signUpWithEmail,
} from './cloud-session';
import type {
  AccountProfile,
  ActivityEvent,
  ContractRentCalendar,
  ExpenseCategory,
  ExpenseRecord,
  LeaseContractDetail,
  LifecycleAlert,
  LocalDataHealth,
  PanelSummary,
  MaintenanceNote,
  PaymentReceipt,
  PropertyKind,
  PropertyStatus,
  PropertySummary,
  RentCalendarMonth,
  RentPeriodSummary,
  RentYieldRow,
  SearchHit,
  SessionSummary,
  TenantSummary,
  UnitSummary,
  YearlyRentSummary,
} from './domain-types';
import {
  addLocalMaintenanceNote,
  applyLocalRentIncrease,
  archiveLocalContract,
  archiveLocalProperty,
  archiveLocalTenant,
  archiveLocalUnit,
  assignLocalTenantToProperty,
  createLocalContract,
  createLocalExpense,
  createLocalProperty,
  createLocalTenant,
  createLocalUnit,
  deleteLocalExpense,
  deleteLocalMaintenanceNote,
  ensureLocalDatabase,
  exportLocalDatabaseBackup,
  exportLocalRentYield,
  getLocalContract,
  getLocalContractRentCalendar,
  getLocalPaymentReceipt,
  getLocalProperty,
  getLocalPropertyRentCalendar,
  getLocalPropertyRentStatus,
  getLocalDataHealth,
  getLocalPanelSummary,
  getLocalProfile,
  getLocalRentYieldReport,
  getLocalSessions,
  getLocalTenant,
  getLocalYearlySummary,
  listLocalActivity,
  listLocalContractsForUnit,
  listLocalExpenses,
  listLocalLifecycleAlerts,
  listLocalProperties,
  listLocalRentPeriods,
  listLocalTenants,
  listLocalUnits,
  localGlobalSearch,
  markLocalRentPeriodPaid,
  revertLocalRentPeriodPayment,
  loadLocalSampleData,
  registerLocalAccount,
  resetLocalDatabase,
  setLocalContractRentMonthStatus,
  setLocalPropertyRentPaid,
  subscribeLocalData,
  toggleLocalMaintenanceNote,
  unassignLocalTenantFromProperty,
  updateLocalContract,
  updateLocalProfile,
  updateLocalProperty,
  updateLocalTenant,
  updateLocalUnit,
  type PropertyRentStatus,
} from './local-data-store';
import type { StoredTokens } from './secure-storage';

export { ApiClientError };
export type {
  AccountProfile,
  ActivityEvent,
  ContractRentCalendar,
  ExpenseCategory,
  ExpenseRecord,
  LeaseContractDetail,
  LifecycleAlert,
  LocalDataHealth,
  PanelSummary,
  MaintenanceNote,
  PaymentReceipt,
  PropertyKind,
  PropertyRentStatus,
  PropertyStatus,
  PropertySummary,
  RentCalendarMonth,
  RentPeriodSummary,
  RentYieldRow,
  SearchHit,
  SessionSummary,
  TenantSummary,
  UnitSummary,
  YearlyRentSummary,
};

export { subscribeLocalData };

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
  if (isRemoteAuthEnabled()) {
    return wrap(async () => {
      const result = await signUpWithEmail(input);
      return {
        userId: result.profile?.userId ?? '',
        accountId: result.profile?.accountId ?? '',
        emailVerificationRequired: result.verificationRequired,
      };
    });
  }
  return wrap(() => registerLocalAccount(input));
}

export async function loginAccount(input: LoginInput): Promise<StoredTokens> {
  if (isRemoteAuthEnabled()) {
    return wrap(async () => {
      await signInWithEmail(input);
      return { accessToken: 'supabase', refreshToken: 'supabase' };
    });
  }
  await ensureLocalDatabase();
  return { accessToken: 'local', refreshToken: 'local' };
}

export function refreshTokens(_refreshToken: string): Promise<StoredTokens> {
  return Promise.resolve({ accessToken: 'local', refreshToken: 'local' });
}

export async function logoutAccount(): Promise<void> {
  if (isRemoteAuthEnabled()) {
    await signOutCloud();
  }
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

export async function getTenant(id: string): Promise<TenantSummary> {
  return wrap(() => getLocalTenant(id));
}

export async function listProperties(query: string): Promise<PropertySummary[]> {
  return listLocalProperties(query);
}

export async function createProperty(input: {
  name: string;
  addressLine: string;
  city: string;
  district: string;
  kind?: PropertyKind;
  status?: PropertyStatus;
  monthlyRentMinor?: number;
  duesMinor?: number;
  depositMinor?: number;
  paymentDay?: number;
  notes?: string;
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
    kind: PropertyKind;
    status: PropertyStatus;
    monthlyRentMinor: number;
    duesMinor: number;
    depositMinor: number;
    paymentDay: number;
    notes: string;
  }>,
  version: number,
): Promise<PropertySummary> {
  return wrap(() => updateLocalProperty(id, input, version));
}

export async function assignTenantToProperty(
  propertyId: string,
  tenantId: string,
  startDate?: string,
): Promise<PropertySummary> {
  return wrap(() => assignLocalTenantToProperty(propertyId, tenantId, startDate));
}

export async function unassignTenantFromProperty(propertyId: string): Promise<PropertySummary> {
  return wrap(() => unassignLocalTenantFromProperty(propertyId));
}

export async function addMaintenanceNote(propertyId: string, text: string): Promise<PropertySummary> {
  return wrap(() => addLocalMaintenanceNote(propertyId, text));
}

export async function toggleMaintenanceNote(
  propertyId: string,
  noteId: string,
): Promise<PropertySummary> {
  return wrap(() => toggleLocalMaintenanceNote(propertyId, noteId));
}

export async function deleteMaintenanceNote(
  propertyId: string,
  noteId: string,
): Promise<PropertySummary> {
  return wrap(() => deleteLocalMaintenanceNote(propertyId, noteId));
}

export async function listExpenses(propertyId: string): Promise<ExpenseRecord[]> {
  return wrap(() => listLocalExpenses(propertyId));
}

export async function createExpense(input: {
  propertyId: string;
  category: ExpenseCategory;
  title: string;
  amountMinor: number;
  date: string;
  note?: string;
}): Promise<ExpenseRecord> {
  return wrap(() => createLocalExpense(input));
}

export async function deleteExpense(expenseId: string): Promise<void> {
  return wrap(() => deleteLocalExpense(expenseId));
}

export async function getPaymentReceipt(periodId: string): Promise<PaymentReceipt> {
  return wrap(() => getLocalPaymentReceipt(periodId));
}

export async function getPropertyRentStatus(propertyId: string): Promise<PropertyRentStatus> {
  return wrap(() => getLocalPropertyRentStatus(propertyId));
}

export async function setPropertyRentPaid(
  propertyId: string,
  paid: boolean,
  amountMinor?: number,
): Promise<PropertyRentStatus> {
  return wrap(() => setLocalPropertyRentPaid(propertyId, paid, amountMinor));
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
  email?: string;
  startDate?: string;
  endDate?: string | null;
  propertyId?: string | null;
}): Promise<TenantSummary> {
  return wrap(() => createLocalTenant(input));
}

export async function updateTenant(
  id: string,
  input: {
    fullName?: string;
    phone?: string | null;
    email?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    propertyId?: string | null;
  },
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

export async function markRentPeriodPaid(
  periodId: string,
  version: number,
  partialAmountMinor?: number,
): Promise<RentPeriodSummary> {
  return wrap(() => markLocalRentPeriodPaid(periodId, version, partialAmountMinor));
}

export async function revertRentPeriodPayment(
  periodId: string,
  version: number,
): Promise<RentPeriodSummary> {
  return wrap(() => revertLocalRentPeriodPayment(periodId, version));
}

export async function fetchPanelSummary(_signal?: AbortSignal): Promise<PanelSummary> {
  return getLocalPanelSummary();
}

export async function listLifecycleAlerts(): Promise<LifecycleAlert[]> {
  return wrap(() => listLocalLifecycleAlerts());
}

export async function getPropertyRentCalendar(
  propertyId: string,
): Promise<ContractRentCalendar | null> {
  return wrap(() => getLocalPropertyRentCalendar(propertyId));
}

export async function getContractRentCalendar(contractId: string): Promise<ContractRentCalendar> {
  return wrap(() => getLocalContractRentCalendar(contractId));
}

export async function setContractRentMonthStatus(
  contractId: string,
  year: number,
  month: number,
  status: 'paid' | 'partial' | 'pending',
  paidAmountMinor?: number,
): Promise<ContractRentCalendar> {
  return wrap(() =>
    setLocalContractRentMonthStatus(contractId, year, month, status, paidAmountMinor),
  );
}

export async function applyRentIncrease(
  contractId: string,
  input: { ratePercent: number; effectiveYearMonth: string },
): Promise<ContractRentCalendar> {
  return wrap(() => applyLocalRentIncrease(contractId, input));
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

export async function exportLocalDataBackup(): Promise<string> {
  return wrap(() => exportLocalDatabaseBackup());
}

export async function resetLocalAppData(): Promise<void> {
  return wrap(() => resetLocalDatabase());
}

export async function loadSampleAppData(): Promise<void> {
  return wrap(() => loadLocalSampleData());
}

export async function fetchActivityFeed(limit = 12): Promise<ActivityEvent[]> {
  return wrap(() => listLocalActivity(limit));
}

export async function fetchLocalDataHealth(): Promise<LocalDataHealth> {
  return wrap(() => getLocalDataHealth());
}