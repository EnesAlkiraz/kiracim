import {
  addCalendarDays,
  compareCalendarDates,
  todayInTimeZone,
  type CalendarDate,
} from './calendar-dates.js';
import type { CurrencyCode } from './money.js';
import { buildIncreaseForecast, type IncreaseRuleType } from './rent-schedule.js';
import { normalizeTurkishSearch, propertySearchText } from './turkish.js';
import type { InsightsSearchType, ReportsFilterQuery } from './schemas/insights.js';

export type PanelCardKind =
  | 'overdue_rent'
  | 'due_this_week'
  | 'increase_this_week'
  | 'contract_end_this_week'
  | 'missing_document';

export interface PanelPriorityCard {
  kind: PanelCardKind;
  priority: number;
  title: string;
  subtitle: string;
  entityType: 'rent_period' | 'contract' | 'lease_contract';
  entityId: string;
  contractId: string | null;
  dueOrEventDate: string | null;
}

export interface MoneyByCurrency {
  currency: CurrencyCode;
  amountMinor: number;
}

export interface PanelSummary {
  totalProperties: number;
  activeTenants: number;
  totalUnits: number;
  vacantUnits: number;
  occupancyRatePercent: number;
  monthlyExpectedRent: MoneyByCurrency[];
  monthlyRecordedRent: MoneyByCurrency[];
  priorityCards: PanelPriorityCard[];
  generatedAt: string;
  disclaimer: string;
}

export interface RentYieldRow {
  propertyId: string;
  propertyName: string;
  propertyType: string;
  unitId: string;
  unitLabel: string;
  occupancyStatus: string;
  contractId: string | null;
  tenantName: string | null;
  currentMonthlyRentMinor: number | null;
  currency: CurrencyCode | null;
  collectedYtdMinor: number;
  collectedCurrency: CurrencyCode | null;
}

export interface YearlySummaryMonth {
  month: number;
  expectedMinor: number;
  recordedMinor: number;
}

export interface YearlyRentSummary {
  year: number;
  currency: CurrencyCode;
  months: YearlySummaryMonth[];
  totalExpectedMinor: number;
  totalRecordedMinor: number;
  disclaimer: string;
}

export interface TenantTimelineEvent {
  date: string;
  kind: 'tenancy_start' | 'tenancy_end' | 'rent_change' | 'contract_start' | 'contract_end';
  title: string;
  detail: string | null;
  amountMinor: number | null;
  currency: CurrencyCode | null;
}

export interface TenantTimeline {
  tenantId: string;
  tenantName: string;
  occupancyYears: number;
  occupancyMonthsRemainder: number;
  events: TenantTimelineEvent[];
}

export interface GlobalSearchHit {
  type: 'property' | 'tenant' | 'contract';
  id: string;
  title: string;
  subtitle: string;
  propertyId: string | null;
  unitId: string | null;
  contractId: string | null;
}

export interface InsightsPropertyRef {
  id: string;
  name: string;
  city: string;
  district: string;
  propertyType: string;
  searchNormalized: string;
}

export interface InsightsUnitRef {
  id: string;
  propertyId: string;
  unitNumber: string;
  occupancyStatus: string;
  searchNormalized: string;
}

export interface InsightsTenantRef {
  id: string;
  fullName: string;
  searchNormalized: string;
}

export interface InsightsTenancyRef {
  id: string;
  unitId: string;
  primaryTenantId: string;
  status: string;
  startDate: string;
  endDate: string | null;
}

export interface InsightsContractRef {
  id: string;
  unitId: string;
  tenancyId: string;
  lifecycleStatus: string;
  startDate: string;
  endDate: string | null;
  monthlyRentMinor: number;
  currency: CurrencyCode;
}

export interface InsightsRentPeriodRef {
  id: string;
  contractId: string;
  dueDate: string;
  amountMinor: number;
  currency: CurrencyCode;
  displayPaymentStatus: string;
}

export interface InsightsIncreaseRuleRef {
  contractId: string;
  ruleType: string;
  intervalMonths: number;
  firstEffectiveDate: string;
  fixedAmountMinor: number | null;
  percentTimes100: number | null;
}

export interface InsightsIncreaseHistoryRef {
  contractId: string;
  effectiveDate: string;
  previousAmountMinor: number;
  newAmountMinor: number;
  currency: CurrencyCode;
}

export interface AccountInsightsSnapshot {
  properties: InsightsPropertyRef[];
  units: InsightsUnitRef[];
  tenants: InsightsTenantRef[];
  tenancies: InsightsTenancyRef[];
  contracts: InsightsContractRef[];
  rentPeriods: InsightsRentPeriodRef[];
  increaseRules: InsightsIncreaseRuleRef[];
  increaseHistory: InsightsIncreaseHistoryRef[];
  attachmentCountByContractId: Map<string, number>;
}

const YEARLY_DISCLAIMER =
  'Bu özet yalnızca uygulamaya kaydettiğiniz verilere dayanır; vergi veya muhasebe tavsiyesi değildir.';

function weekEnd(today: CalendarDate): CalendarDate {
  return addCalendarDays(today, 7);
}

function isInRange(date: CalendarDate, from: CalendarDate, to: CalendarDate): boolean {
  return compareCalendarDates(date, from) >= 0 && compareCalendarDates(date, to) <= 0;
}

function currentMonthBounds(today: CalendarDate): { start: CalendarDate; end: CalendarDate } {
  const parts = today.split('-');
  const y = parts[0] ?? '1970';
  const m = parts[1] ?? '01';
  const dim = new Date(Date.UTC(Number(y), Number(m), 0)).getUTCDate();
  return {
    start: `${y}-${m}-01`,
    end: `${y}-${m}-${String(dim).padStart(2, '0')}`,
  };
}

function addMoney(map: Map<CurrencyCode, number>, currency: CurrencyCode, delta: number): void {
  map.set(currency, (map.get(currency) ?? 0) + delta);
}

function moneyRows(map: Map<CurrencyCode, number>): MoneyByCurrency[] {
  return [...map.entries()]
    .map(([currency, amountMinor]) => ({ currency, amountMinor }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

function occupancyDuration(startDate: string, today: CalendarDate): { years: number; months: number } {
  const start = startDate.slice(0, 7);
  const end = today.slice(0, 7);
  const sy = Number.parseInt(start.split('-')[0] ?? '0', 10);
  const sm = Number.parseInt(start.split('-')[1] ?? '1', 10);
  const ey = Number.parseInt(end.split('-')[0] ?? '0', 10);
  const em = Number.parseInt(end.split('-')[1] ?? '1', 10);
  const totalMonths = (ey - sy) * 12 + (em - sm);
  const years = Math.max(0, Math.floor(totalMonths / 12));
  const months = Math.max(0, totalMonths % 12);
  return { years, months };
}

export function buildPanelSummary(
  snapshot: AccountInsightsSnapshot,
  referenceToday?: CalendarDate,
): PanelSummary {
  const today = referenceToday ?? todayInTimeZone();
  const weekLimit = weekEnd(today);
  const month = currentMonthBounds(today);

  const propertyById = new Map(snapshot.properties.map((p) => [p.id, p]));
  const unitById = new Map(snapshot.units.map((u) => [u.id, u]));

  const activeTenancies = snapshot.tenancies.filter((t) => t.status === 'active');
  const activeTenantIds = new Set(activeTenancies.map((t) => t.primaryTenantId));
  const totalUnits = snapshot.units.length;
  const vacantUnits = snapshot.units.filter((u) => u.occupancyStatus === 'vacant').length;
  const occupancyRatePercent =
    totalUnits === 0 ? 0 : Math.round(((totalUnits - vacantUnits) / totalUnits) * 1000) / 10;

  const activeContracts = snapshot.contracts.filter((c) => c.lifecycleStatus === 'active');
  const expected = new Map<CurrencyCode, number>();
  for (const contract of activeContracts) {
    addMoney(expected, contract.currency, contract.monthlyRentMinor);
  }

  const recorded = new Map<CurrencyCode, number>();
  for (const period of snapshot.rentPeriods) {
    if (!isInRange(period.dueDate, month.start, month.end)) continue;
    if (period.displayPaymentStatus !== 'paid' && period.displayPaymentStatus !== 'partial') continue;
    const paid =
      period.displayPaymentStatus === 'paid'
        ? period.amountMinor
        : Math.min(period.amountMinor, period.amountMinor);
    addMoney(recorded, period.currency, paid);
  }

  const cards: PanelPriorityCard[] = [];

  for (const period of snapshot.rentPeriods) {
    if (period.displayPaymentStatus !== 'overdue') continue;
    const contract = activeContracts.find((c) => c.id === period.contractId);
    if (!contract) continue;
    const unit = unitById.get(contract.unitId);
    const property = unit ? propertyById.get(unit.propertyId) : undefined;
    cards.push({
      kind: 'overdue_rent',
      priority: 1,
      title: 'Geciken kira',
      subtitle: property ? `${property.name} · ${unit?.unitNumber ?? ''}` : 'Kira dönemi',
      entityType: 'rent_period',
      entityId: period.id,
      contractId: period.contractId,
      dueOrEventDate: period.dueDate,
    });
  }

  for (const period of snapshot.rentPeriods) {
    if (period.displayPaymentStatus === 'paid' || period.displayPaymentStatus === 'cancelled') continue;
    if (!isInRange(period.dueDate, today, weekLimit)) continue;
    const contract = activeContracts.find((c) => c.id === period.contractId);
    const unit = contract ? unitById.get(contract.unitId) : undefined;
    const property = unit ? propertyById.get(unit.propertyId) : undefined;
    cards.push({
      kind: 'due_this_week',
      priority: 2,
      title: 'Bu hafta vade',
      subtitle: property ? `${property.name} · vade ${period.dueDate}` : `Vade ${period.dueDate}`,
      entityType: 'rent_period',
      entityId: period.id,
      contractId: period.contractId,
      dueOrEventDate: period.dueDate,
    });
  }

  for (const rule of snapshot.increaseRules) {
    const contract = activeContracts.find((c) => c.id === rule.contractId);
    if (!contract) continue;
    const valueMinorOrBps =
      rule.ruleType === 'fixed_amount' ? (rule.fixedAmountMinor ?? 0) : (rule.percentTimes100 ?? 0);
    const forecasts = buildIncreaseForecast({
      rule: {
        type: rule.ruleType as IncreaseRuleType,
        intervalMonths: rule.intervalMonths,
        firstEffectiveDate: rule.firstEffectiveDate,
        valueMinorOrBps,
      },
      baseAmountMinor: contract.monthlyRentMinor,
      currency: contract.currency,
      horizonMonths: 24,
      referenceToday: today,
    });
    for (const item of forecasts) {
      if (!isInRange(item.effectiveDate, today, weekLimit)) continue;
      const unit = unitById.get(contract.unitId);
      const property = unit ? propertyById.get(unit.propertyId) : undefined;
      cards.push({
        kind: 'increase_this_week',
        priority: 3,
        title: 'Yaklaşan artış',
        subtitle: property?.name ?? 'Sözleşme',
        entityType: 'contract',
        entityId: contract.id,
        contractId: contract.id,
        dueOrEventDate: item.effectiveDate,
      });
    }
  }

  for (const contract of activeContracts) {
    if (!contract.endDate) continue;
    if (!isInRange(contract.endDate, today, weekLimit)) continue;
    const unit = unitById.get(contract.unitId);
    const property = unit ? propertyById.get(unit.propertyId) : undefined;
    cards.push({
      kind: 'contract_end_this_week',
      priority: 4,
      title: 'Sözleşme bitişi',
      subtitle: property?.name ?? contract.id,
      entityType: 'lease_contract',
      entityId: contract.id,
      contractId: contract.id,
      dueOrEventDate: contract.endDate,
    });
  }

  for (const contract of activeContracts) {
    const count = snapshot.attachmentCountByContractId.get(contract.id) ?? 0;
    if (count > 0) continue;
    const unit = unitById.get(contract.unitId);
    const property = unit ? propertyById.get(unit.propertyId) : undefined;
    cards.push({
      kind: 'missing_document',
      priority: 5,
      title: 'Eksik belge',
      subtitle: property?.name ?? 'Sözleşme eki yok',
      entityType: 'lease_contract',
      entityId: contract.id,
      contractId: contract.id,
      dueOrEventDate: null,
    });
  }

  cards.sort((a, b) => a.priority - b.priority || (a.dueOrEventDate ?? '').localeCompare(b.dueOrEventDate ?? ''));

  return {
    totalProperties: snapshot.properties.length,
    activeTenants: activeTenantIds.size,
    totalUnits,
    vacantUnits,
    occupancyRatePercent,
    monthlyExpectedRent: moneyRows(expected),
    monthlyRecordedRent: moneyRows(recorded),
    priorityCards: cards.slice(0, 40),
    generatedAt: new Date().toISOString(),
    disclaimer: YEARLY_DISCLAIMER,
  };
}

function matchesReportsFilter(
  snapshot: AccountInsightsSnapshot,
  filters: ReportsFilterQuery,
  propertyId: string,
  unitId: string,
  contract: InsightsContractRef | null,
): boolean {
  const property = snapshot.properties.find((p) => p.id === propertyId);
  const unit = snapshot.units.find((u) => u.id === unitId);
  if (!property || !unit) return false;
  if (filters.propertyId && property.id !== filters.propertyId) return false;
  if (filters.propertyType && property.propertyType !== filters.propertyType) return false;
  if (filters.occupancyStatus && unit.occupancyStatus !== filters.occupancyStatus) return false;
  if (filters.currency && contract && contract.currency !== filters.currency) return false;
  if (filters.lifecycleStatus && contract && contract.lifecycleStatus !== filters.lifecycleStatus) return false;
  return true;
}

export function buildRentYieldReport(
  snapshot: AccountInsightsSnapshot,
  filters: ReportsFilterQuery,
  referenceToday?: CalendarDate,
): RentYieldRow[] {
  const today = referenceToday ?? todayInTimeZone();
  const year = filters.year ?? Number(today.slice(0, 4));
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const propertyById = new Map(snapshot.properties.map((p) => [p.id, p]));
  const tenantById = new Map(snapshot.tenants.map((t) => [t.id, t]));
  const tenancyByUnit = new Map<string, InsightsTenancyRef>();
  for (const tenancy of snapshot.tenancies) {
    if (tenancy.status !== 'active') continue;
    tenancyByUnit.set(tenancy.unitId, tenancy);
  }
  const contractByUnit = new Map<string, InsightsContractRef>();
  for (const contract of snapshot.contracts) {
    if (contract.lifecycleStatus !== 'active') continue;
    contractByUnit.set(contract.unitId, contract);
  }

  const collectedByContract = new Map<string, { minor: number; currency: CurrencyCode }>();
  for (const period of snapshot.rentPeriods) {
    if (!isInRange(period.dueDate, yearStart, yearEnd)) continue;
    if (period.displayPaymentStatus !== 'paid' && period.displayPaymentStatus !== 'partial') continue;
    const prev = collectedByContract.get(period.contractId);
    const add = period.amountMinor;
    if (!prev) {
      collectedByContract.set(period.contractId, { minor: add, currency: period.currency });
    } else {
      prev.minor += add;
    }
  }

  const rows: RentYieldRow[] = [];
  for (const unit of snapshot.units) {
    const property = propertyById.get(unit.propertyId);
    if (!property) continue;
    const contract = contractByUnit.get(unit.id) ?? null;
    if (!matchesReportsFilter(snapshot, filters, property.id, unit.id, contract)) continue;
    const tenancy = tenancyByUnit.get(unit.id);
    const tenant = tenancy ? tenantById.get(tenancy.primaryTenantId) : undefined;
    const collected = contract ? collectedByContract.get(contract.id) : undefined;
    rows.push({
      propertyId: property.id,
      propertyName: property.name,
      propertyType: property.propertyType,
      unitId: unit.id,
      unitLabel: unit.unitNumber,
      occupancyStatus: unit.occupancyStatus,
      contractId: contract?.id ?? null,
      tenantName: tenant?.fullName ?? null,
      currentMonthlyRentMinor: contract?.monthlyRentMinor ?? null,
      currency: contract?.currency ?? null,
      collectedYtdMinor: collected?.minor ?? 0,
      collectedCurrency: collected?.currency ?? contract?.currency ?? null,
    });
  }

  rows.sort((a, b) => a.propertyName.localeCompare(b.propertyName, 'tr') || a.unitLabel.localeCompare(b.unitLabel, 'tr'));
  return rows;
}

export function buildYearlyRentSummary(
  snapshot: AccountInsightsSnapshot,
  filters: ReportsFilterQuery,
  referenceToday?: CalendarDate,
): YearlyRentSummary | null {
  const today = referenceToday ?? todayInTimeZone();
  const year = filters.year ?? Number(today.slice(0, 4));
  const currency = filters.currency ?? 'TRY';
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const months: YearlySummaryMonth[] = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    expectedMinor: 0,
    recordedMinor: 0,
  }));

  const activeContracts = snapshot.contracts.filter(
    (c) => c.lifecycleStatus === 'active' && c.currency === currency,
  );
  const contractSet = new Set(activeContracts.map((c) => c.id));

  for (const contract of activeContracts) {
    const unit = snapshot.units.find((u) => u.id === contract.unitId);
    if (!unit) continue;
    if (!matchesReportsFilter(snapshot, filters, unit.propertyId, unit.id, contract)) continue;
    for (let m = 1; m <= 12; m += 1) {
      const monthStr = String(m).padStart(2, '0');
      const monthStart = `${year}-${monthStr}-01`;
      if (compareCalendarDates(monthStart, yearEnd) > 0) continue;
      if (contract.endDate && compareCalendarDates(monthStart, contract.endDate) > 0) continue;
      if (compareCalendarDates(contract.startDate, `${year}-${monthStr}-28`) > 0) {
        const dim = new Date(Date.UTC(year, m, 0)).getUTCDate();
        if (compareCalendarDates(contract.startDate, `${year}-${monthStr}-${String(dim).padStart(2, '0')}`) > 0) {
          continue;
        }
      }
      months[m - 1]!.expectedMinor += contract.monthlyRentMinor;
    }
  }

  for (const period of snapshot.rentPeriods) {
    if (period.currency !== currency) continue;
    if (!contractSet.has(period.contractId)) continue;
    if (!isInRange(period.dueDate, yearStart, yearEnd)) continue;
    const contract = activeContracts.find((c) => c.id === period.contractId);
    const unit = contract ? snapshot.units.find((u) => u.id === contract.unitId) : undefined;
    if (!contract || !unit) continue;
    if (!matchesReportsFilter(snapshot, filters, unit.propertyId, unit.id, contract)) continue;
    const monthIndex = Number.parseInt(period.dueDate.slice(5, 7), 10) - 1;
    if (period.displayPaymentStatus === 'paid' || period.displayPaymentStatus === 'partial') {
      months[monthIndex]!.recordedMinor += period.amountMinor;
    }
  }

  const totalExpectedMinor = months.reduce((sum, row) => sum + row.expectedMinor, 0);
  const totalRecordedMinor = months.reduce((sum, row) => sum + row.recordedMinor, 0);

  return {
    year,
    currency,
    months,
    totalExpectedMinor,
    totalRecordedMinor,
    disclaimer: YEARLY_DISCLAIMER,
  };
}

export function buildTenantTimeline(
  snapshot: AccountInsightsSnapshot,
  tenantId: string,
  referenceToday?: CalendarDate,
): TenantTimeline | null {
  const tenant = snapshot.tenants.find((t) => t.id === tenantId);
  if (!tenant) return null;
  const today = referenceToday ?? todayInTimeZone();
  const tenancies = snapshot.tenancies.filter((t) => t.primaryTenantId === tenantId);
  if (tenancies.length === 0) {
    return {
      tenantId,
      tenantName: tenant.fullName,
      occupancyYears: 0,
      occupancyMonthsRemainder: 0,
      events: [],
    };
  }

  const primaryTenancy = tenancies.sort((a, b) => compareCalendarDates(a.startDate, b.startDate))[0]!;
  const duration = occupancyDuration(primaryTenancy.startDate, today);

  const events: TenantTimelineEvent[] = [];
  for (const tenancy of tenancies) {
    events.push({
      date: tenancy.startDate,
      kind: 'tenancy_start',
      title: 'Kiracılık başlangıcı',
      detail: null,
      amountMinor: null,
      currency: null,
    });
    if (tenancy.endDate) {
      events.push({
        date: tenancy.endDate,
        kind: 'tenancy_end',
        title: 'Kiracılık bitişi',
        detail: null,
        amountMinor: null,
        currency: null,
      });
    }
  }

  const tenancyIds = new Set(tenancies.map((t) => t.id));
  for (const contract of snapshot.contracts) {
    if (!tenancyIds.has(contract.tenancyId)) continue;
    events.push({
      date: contract.startDate,
      kind: 'contract_start',
      title: 'Sözleşme başlangıcı',
      detail: contract.lifecycleStatus,
      amountMinor: contract.monthlyRentMinor,
      currency: contract.currency,
    });
    if (contract.endDate) {
      events.push({
        date: contract.endDate,
        kind: 'contract_end',
        title: 'Sözleşme bitişi',
        detail: null,
        amountMinor: null,
        currency: null,
      });
    }
  }

  for (const row of snapshot.increaseHistory) {
    const contract = snapshot.contracts.find((c) => c.id === row.contractId);
    if (!contract || !tenancyIds.has(contract.tenancyId)) continue;
    events.push({
      date: row.effectiveDate,
      kind: 'rent_change',
      title: 'Kira değişimi',
      detail: `${row.previousAmountMinor} → ${row.newAmountMinor}`,
      amountMinor: row.newAmountMinor,
      currency: row.currency,
    });
  }

  events.sort((a, b) => compareCalendarDates(a.date, b.date));

  return {
    tenantId,
    tenantName: tenant.fullName,
    occupancyYears: duration.years,
    occupancyMonthsRemainder: duration.months,
    events,
  };
}

export function globalSearch(
  snapshot: AccountInsightsSnapshot,
  query: string,
  types: InsightsSearchType[] | undefined,
  limit: number,
): GlobalSearchHit[] {
  const q = normalizeTurkishSearch(query);
  if (!q) return [];
  const allowed = types?.length ? new Set(types) : new Set<InsightsSearchType>(['property', 'tenant', 'contract']);

  const propertyById = new Map(snapshot.properties.map((p) => [p.id, p]));
  const unitById = new Map(snapshot.units.map((u) => [u.id, u]));
  const tenantById = new Map(snapshot.tenants.map((t) => [t.id, t]));
  const tenancyById = new Map(snapshot.tenancies.map((t) => [t.id, t]));

  const hits: GlobalSearchHit[] = [];

  if (allowed.has('property')) {
    for (const property of snapshot.properties) {
      if (!property.searchNormalized.includes(q)) continue;
      hits.push({
        type: 'property',
        id: property.id,
        title: property.name,
        subtitle: `${property.district}, ${property.city}`,
        propertyId: property.id,
        unitId: null,
        contractId: null,
      });
    }
  }

  if (allowed.has('tenant')) {
    for (const tenant of snapshot.tenants) {
      if (!tenant.searchNormalized.includes(q)) continue;
      hits.push({
        type: 'tenant',
        id: tenant.id,
        title: tenant.fullName,
        subtitle: 'Kiracı',
        propertyId: null,
        unitId: null,
        contractId: null,
      });
    }
  }

  if (allowed.has('contract')) {
    for (const contract of snapshot.contracts) {
      const unit = unitById.get(contract.unitId);
      const property = unit ? propertyById.get(unit.propertyId) : undefined;
      const tenancy = tenancyById.get(contract.tenancyId);
      const tenant = tenancy ? tenantById.get(tenancy.primaryTenantId) : undefined;
      const blob = normalizeTurkishSearch(
        propertySearchText([
          contract.id,
          unit?.unitNumber,
          property?.name,
          property?.city,
          property?.district,
          tenant?.fullName,
        ]),
      );
      if (!blob.includes(q)) continue;
      hits.push({
        type: 'contract',
        id: contract.id,
        title: property?.name ?? 'Sözleşme',
        subtitle: tenant ? `${tenant.fullName} · ${unit?.unitNumber ?? ''}` : (unit?.unitNumber ?? ''),
        propertyId: property?.id ?? null,
        unitId: unit?.id ?? null,
        contractId: contract.id,
      });
    }
  }

  hits.sort((a, b) => a.title.localeCompare(b.title, 'tr'));
  return hits.slice(0, limit);
}
