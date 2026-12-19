import type { LeaseLifecycleStatus, RegisterInput } from '@kiracim/shared';
import { todayInTimeZone } from '@kiracim/shared';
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
import { deleteAppStorageItem, getAppStorageItem, setAppStorageItem } from './local-app-storage';

const DB_KEY = 'kiracim_local_db_v1';
const TZ = 'Europe/Istanbul';

export interface PropertyRecord extends PropertySummary {
  addressLine: string;
  archived?: boolean;
}

export interface UnitRecord extends UnitSummary {
  archived?: boolean;
}

export interface TenantRecord extends TenantSummary {
  archived?: boolean;
}

export interface ContractRecord extends LeaseContractDetail {
  tenantId: string;
  archived?: boolean;
}

export interface RentPeriodRecord {
  id: string;
  contractId: string;
  dueDate: string;
  amountMinor: number;
  currency: string;
  paymentStatus: 'pending' | 'paid' | 'partial' | 'cancelled';
  paidAmountMinor?: number;
  version: number;
}

interface LocalDatabase {
  version: 1;
  profile: AccountProfile;
  properties: PropertyRecord[];
  units: UnitRecord[];
  tenants: TenantRecord[];
  contracts: ContractRecord[];
  rentPeriods: RentPeriodRecord[];
}

let dbCache: LocalDatabase | null = null;
let initPromise: Promise<LocalDatabase> | null = null;

function newId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function currentYearMonth(): { year: number; month: number } {
  const today = todayInTimeZone(TZ);
  const parts = today.split('-');
  const year = Number.parseInt(parts[0] ?? '', 10);
  const month = Number.parseInt(parts[1] ?? '', 10);
  return {
    year: Number.isFinite(year) ? year : new Date().getFullYear(),
    month: Number.isFinite(month) ? month : new Date().getMonth() + 1,
  };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function dueDateForMonth(year: number, month: number, paymentDay: number): string {
  const dim = new Date(year, month, 0).getDate();
  const day = Math.min(Math.max(1, paymentDay), dim);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function buildSeedDb(): LocalDatabase {
  const property1Id = '11111111-1111-4111-8111-111111111111';
  const property2Id = '22222222-2222-4222-8222-222222222222';
  const unit1Id = '33333333-3333-4333-8333-333333333333';
  const unit2Id = '44444444-4444-4444-8444-444444444444';
  const unit3Id = '55555555-5555-4555-8555-555555555555';
  const tenant1Id = '66666666-6666-4666-8666-666666666666';
  const tenant2Id = '77777777-7777-4777-8777-777777777777';
  const contract1Id = '88888888-8888-4888-8888-888888888888';
  const contract2Id = '99999999-9999-4999-8999-999999999999';
  const { year, month } = currentYearMonth();

  return {
    version: 1,
    profile: {
      userId: 'local-user',
      accountId: 'local-account',
      email: 'demo@kiracim.local',
      fullName: 'Demo Kullanıcı',
      phone: null,
      role: 'owner',
      emailVerified: true,
      totpEnabled: false,
      accountStatus: 'active',
    },
    properties: [
      {
        id: property1Id,
        name: 'Merkez Apartman',
        city: 'İstanbul',
        district: 'Kadıköy',
        ageYears: 12,
        version: 1,
        addressLine: 'Caferağa Mah. Moda Cad. No: 14',
      },
      {
        id: property2Id,
        name: 'Bahçe Sitesi',
        city: 'Ankara',
        district: 'Çankaya',
        ageYears: 5,
        version: 1,
        addressLine: 'Yıldız Mah. 1012. Sok. No: 8',
      },
    ],
    units: [
      {
        id: unit1Id,
        propertyId: property1Id,
        unitNumber: 'Daire 3',
        occupancyStatus: 'occupied',
        version: 1,
      },
      {
        id: unit2Id,
        propertyId: property1Id,
        unitNumber: 'Daire 7',
        occupancyStatus: 'vacant',
        version: 1,
      },
      {
        id: unit3Id,
        propertyId: property2Id,
        unitNumber: 'Blok B / 12',
        occupancyStatus: 'occupied',
        version: 1,
      },
    ],
    tenants: [
      { id: tenant1Id, fullName: 'Ayşe Yılmaz', phone: '+90 532 000 11 22', version: 1 },
      { id: tenant2Id, fullName: 'Mehmet Demir', phone: '+90 533 000 33 44', version: 1 },
    ],
    contracts: [
      {
        id: contract1Id,
        unitId: unit1Id,
        tenancyId: tenant1Id,
        tenantId: tenant1Id,
        startDate: `${year - 1}-01-01`,
        endDate: null,
        monthlyRentMinor: 18_500_00,
        currency: 'TRY',
        paymentDay: 5,
        lifecycleStatus: 'active',
        version: 1,
      },
      {
        id: contract2Id,
        unitId: unit3Id,
        tenancyId: tenant2Id,
        tenantId: tenant2Id,
        startDate: `${year - 1}-06-01`,
        endDate: null,
        monthlyRentMinor: 22_000_00,
        currency: 'TRY',
        paymentDay: 10,
        lifecycleStatus: 'active',
        version: 1,
      },
    ],
    rentPeriods: [
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        contractId: contract1Id,
        dueDate: dueDateForMonth(year, month, 5),
        amountMinor: 18_500_00,
        currency: 'TRY',
        paymentStatus: 'paid',
        paidAmountMinor: 18_500_00,
        version: 1,
      },
      {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        contractId: contract2Id,
        dueDate: dueDateForMonth(year, month, 10),
        amountMinor: 22_000_00,
        currency: 'TRY',
        paymentStatus: 'pending',
        version: 1,
      },
    ],
  };
}

function parseDb(raw: string): LocalDatabase | null {
  try {
    const parsed = JSON.parse(raw) as LocalDatabase;
    if (parsed?.version !== 1 || !parsed.profile) return null;
    return {
      version: 1,
      profile: parsed.profile,
      properties: Array.isArray(parsed.properties) ? parsed.properties : [],
      units: Array.isArray(parsed.units) ? parsed.units : [],
      tenants: Array.isArray(parsed.tenants) ? parsed.tenants : [],
      contracts: Array.isArray(parsed.contracts) ? parsed.contracts : [],
      rentPeriods: Array.isArray(parsed.rentPeriods) ? parsed.rentPeriods : [],
    };
  } catch {
    return null;
  }
}

async function persist(db: LocalDatabase): Promise<void> {
  dbCache = db;
  await setAppStorageItem(DB_KEY, JSON.stringify(db));
}

export async function ensureLocalDatabase(): Promise<LocalDatabase> {
  if (dbCache) return dbCache;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const raw = await getAppStorageItem(DB_KEY);
    if (raw) {
      const parsed = parseDb(raw);
      if (parsed) {
        dbCache = parsed;
        return parsed;
      }
    }
    const seeded = buildSeedDb();
    await persist(seeded);
    return seeded;
  })();
  return initPromise;
}

export async function resetLocalDatabase(): Promise<void> {
  dbCache = null;
  initPromise = null;
  await deleteAppStorageItem(DB_KEY);
  await ensureLocalDatabase();
}

async function withDb<T>(fn: (db: LocalDatabase) => T | Promise<T>): Promise<T> {
  const db = await ensureLocalDatabase();
  const result = await fn(db);
  await persist(db);
  return result;
}

function matchQuery(text: string, query: string): boolean {
  if (!query) return true;
  return text.toLocaleLowerCase('tr-TR').includes(query.toLocaleLowerCase('tr-TR'));
}

function activeProperties(db: LocalDatabase): PropertyRecord[] {
  return db.properties.filter((p) => !p.archived);
}

function activeTenants(db: LocalDatabase): TenantRecord[] {
  return db.tenants.filter((t) => !t.archived);
}

function unitsForProperty(db: LocalDatabase, propertyId: string): UnitRecord[] {
  return db.units.filter((u) => u.propertyId === propertyId && !u.archived);
}

function syncUnitOccupancy(db: LocalDatabase, unitId: string): void {
  const unit = db.units.find((u) => u.id === unitId);
  if (!unit) return;
  const hasActive = db.contracts.some(
    (c) => c.unitId === unitId && !c.archived && c.lifecycleStatus === 'active',
  );
  unit.occupancyStatus = hasActive ? 'occupied' : 'vacant';
}

function computePanel(db: LocalDatabase): PanelSummary {
  const properties = activeProperties(db);
  const tenants = activeTenants(db);
  const units = db.units.filter((u) => !u.archived);
  const vacantUnits = units.filter((u) => u.occupancyStatus === 'vacant').length;
  const occupancyRatePercent =
    units.length === 0 ? 0 : Math.round(((units.length - vacantUnits) / units.length) * 100);

  const { year, month } = currentYearMonth();
  const monthPrefix = `${year}-${pad2(month)}`;
  const activeContracts = db.contracts.filter((c) => !c.archived && c.lifecycleStatus === 'active');

  let expectedMinor = 0;
  let recordedMinor = 0;
  for (const contract of activeContracts) {
    expectedMinor += contract.monthlyRentMinor;
    const periods = db.rentPeriods.filter(
      (p) =>
        p.contractId === contract.id &&
        p.dueDate.startsWith(monthPrefix) &&
        p.paymentStatus !== 'cancelled',
    );
    for (const period of periods) {
      if (period.paymentStatus === 'paid') {
        recordedMinor += period.paidAmountMinor ?? period.amountMinor;
      } else if (period.paymentStatus === 'partial') {
        recordedMinor += period.paidAmountMinor ?? 0;
      }
    }
  }

  const priorityCards: PanelSummary['priorityCards'] = [];
  const today = todayInTimeZone(TZ);
  for (const period of db.rentPeriods) {
    if (period.paymentStatus !== 'pending') continue;
    if (period.dueDate > today) continue;
    const contract = db.contracts.find((c) => c.id === period.contractId);
    const tenant = contract
      ? db.tenants.find((t) => t.id === contract.tenantId)
      : undefined;
    priorityCards.push({
      kind: 'rent_overdue',
      title: 'Geciken kira',
      subtitle: tenant?.fullName ?? 'Kiracı',
      dueOrEventDate: period.dueDate,
    });
  }

  return {
    totalProperties: properties.length,
    activeTenants: tenants.length,
    totalUnits: units.length,
    vacantUnits,
    occupancyRatePercent,
    monthlyExpectedRent:
      expectedMinor > 0 ? [{ currency: 'TRY', amountMinor: expectedMinor }] : [],
    monthlyRecordedRent:
      recordedMinor > 0 ? [{ currency: 'TRY', amountMinor: recordedMinor }] : [],
    priorityCards: priorityCards.slice(0, 8),
    disclaimer: 'Veriler yalnızca bu cihazda saklanır.',
  };
}

export async function getLocalProfile(): Promise<AccountProfile> {
  const db = await ensureLocalDatabase();
  return db.profile;
}

export async function updateLocalProfile(input: {
  fullName?: string;
  email?: string;
  phone?: string | null;
}): Promise<AccountProfile> {
  return withDb((db) => {
    if (input.fullName !== undefined) db.profile.fullName = input.fullName;
    if (input.email !== undefined) db.profile.email = input.email;
    if (input.phone !== undefined) db.profile.phone = input.phone;
    return db.profile;
  });
}

export async function registerLocalAccount(input: RegisterInput): Promise<{
  userId: string;
  accountId: string;
  emailVerificationRequired: boolean;
}> {
  return withDb((db) => {
    db.profile.fullName = input.fullName;
    db.profile.email = input.email;
    return {
      userId: db.profile.userId,
      accountId: db.profile.accountId,
      emailVerificationRequired: false,
    };
  });
}

export function getLocalSessions(): Promise<SessionSummary[]> {
  const now = new Date().toISOString();
  return Promise.resolve([
    {
      sessionId: 'local-session',
      deviceName: 'Bu cihaz',
      ipMasked: null,
      lastUsedAt: now,
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: now,
      isCurrent: true,
    },
  ]);
}

export async function getLocalProperty(id: string): Promise<PropertyRecord> {
  const db = await ensureLocalDatabase();
  const row = db.properties.find((p) => p.id === id && !p.archived);
  if (!row) throw new Error('Mülk bulunamadı.');
  return row;
}

export async function listLocalProperties(query: string): Promise<PropertySummary[]> {
  const db = await ensureLocalDatabase();
  const q = query.trim();
  return activeProperties(db).filter(
    (p) =>
      matchQuery(p.name, q) ||
      matchQuery(p.city, q) ||
      matchQuery(p.district, q) ||
      matchQuery(p.addressLine, q),
  );
}

export async function createLocalProperty(input: {
  name: string;
  addressLine: string;
  city: string;
  district: string;
}): Promise<PropertySummary> {
  return withDb((db) => {
    const row: PropertyRecord = {
      id: newId(),
      name: input.name.trim(),
      addressLine: input.addressLine.trim(),
      city: input.city.trim(),
      district: input.district.trim(),
      ageYears: null,
      version: 1,
    };
    db.properties.push(row);
    return row;
  });
}

export async function updateLocalProperty(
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
  return withDb((db) => {
    const row = db.properties.find((p) => p.id === id && !p.archived);
    if (!row) throw new Error('Mülk bulunamadı.');
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    if (input.name !== undefined) row.name = input.name.trim();
    if (input.addressLine !== undefined) row.addressLine = input.addressLine.trim();
    if (input.city !== undefined) row.city = input.city.trim();
    if (input.district !== undefined) row.district = input.district.trim();
    if (input.ageYears !== undefined) row.ageYears = input.ageYears;
    row.version += 1;
    return row;
  });
}

export async function archiveLocalProperty(id: string, version: number): Promise<void> {
  await withDb((db) => {
    const row = db.properties.find((p) => p.id === id && !p.archived);
    if (!row) return;
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    row.archived = true;
    row.version += 1;
    for (const unit of db.units.filter((u) => u.propertyId === id)) {
      unit.archived = true;
    }
  });
}

export async function listLocalUnits(propertyId: string): Promise<UnitSummary[]> {
  const db = await ensureLocalDatabase();
  return unitsForProperty(db, propertyId);
}

export async function createLocalUnit(propertyId: string, unitNumber: string): Promise<UnitSummary> {
  return withDb((db) => {
    const property = db.properties.find((p) => p.id === propertyId && !p.archived);
    if (!property) throw new Error('Mülk bulunamadı.');
    const row: UnitRecord = {
      id: newId(),
      propertyId,
      unitNumber: unitNumber.trim(),
      occupancyStatus: 'vacant',
      version: 1,
    };
    db.units.push(row);
    return row;
  });
}

export async function updateLocalUnit(
  id: string,
  input: { unitNumber: string },
  version: number,
): Promise<UnitSummary> {
  return withDb((db) => {
    const row = db.units.find((u) => u.id === id && !u.archived);
    if (!row) throw new Error('Bölüm bulunamadı.');
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    row.unitNumber = input.unitNumber.trim();
    row.version += 1;
    return row;
  });
}

export async function archiveLocalUnit(id: string, version: number): Promise<void> {
  await withDb((db) => {
    const row = db.units.find((u) => u.id === id && !u.archived);
    if (!row) return;
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    row.archived = true;
    row.version += 1;
    syncUnitOccupancy(db, row.id);
  });
}

export async function listLocalTenants(query: string): Promise<TenantSummary[]> {
  const db = await ensureLocalDatabase();
  const q = query.trim();
  return activeTenants(db).filter(
    (t) => matchQuery(t.fullName, q) || matchQuery(t.phone ?? '', q),
  );
}

export async function createLocalTenant(input: {
  fullName: string;
  phone?: string;
}): Promise<TenantSummary> {
  return withDb((db) => {
    const row: TenantRecord = {
      id: newId(),
      fullName: input.fullName.trim(),
      phone: input.phone?.trim() ?? null,
      version: 1,
    };
    db.tenants.push(row);
    return row;
  });
}

export async function updateLocalTenant(
  id: string,
  input: { fullName?: string; phone?: string | null },
  version: number,
): Promise<TenantSummary> {
  return withDb((db) => {
    const row = db.tenants.find((t) => t.id === id && !t.archived);
    if (!row) throw new Error('Kiracı bulunamadı.');
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    if (input.fullName !== undefined) row.fullName = input.fullName.trim();
    if (input.phone !== undefined) row.phone = input.phone?.trim() ?? null;
    row.version += 1;
    return row;
  });
}

export async function archiveLocalTenant(id: string, version: number): Promise<void> {
  await withDb((db) => {
    const row = db.tenants.find((t) => t.id === id && !t.archived);
    if (!row) return;
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    row.archived = true;
    row.version += 1;
  });
}

export async function listLocalContractsForUnit(unitId: string): Promise<LeaseContractDetail[]> {
  const db = await ensureLocalDatabase();
  return db.contracts
    .filter((c) => c.unitId === unitId && !c.archived)
    .map(({ tenantId: _t, archived: _a, ...rest }) => rest);
}

export async function createLocalContract(input: {
  unitId: string;
  tenantId: string;
  startDate: string;
  monthlyRentMinor: number;
  currency?: string;
  paymentDay?: number;
}): Promise<LeaseContractDetail> {
  return withDb((db) => {
    const unit = db.units.find((u) => u.id === input.unitId && !u.archived);
    const tenant = db.tenants.find((t) => t.id === input.tenantId && !t.archived);
    if (!unit || !tenant) throw new Error('Bölüm veya kiracı bulunamadı.');
    const row: ContractRecord = {
      id: newId(),
      unitId: input.unitId,
      tenancyId: input.tenantId,
      tenantId: input.tenantId,
      startDate: input.startDate,
      endDate: null,
      monthlyRentMinor: input.monthlyRentMinor,
      currency: input.currency ?? 'TRY',
      paymentDay: input.paymentDay ?? 1,
      lifecycleStatus: 'active',
      version: 1,
    };
    db.contracts.push(row);
    syncUnitOccupancy(db, input.unitId);

    const { year, month } = currentYearMonth();
    db.rentPeriods.push({
      id: newId(),
      contractId: row.id,
      dueDate: dueDateForMonth(year, month, row.paymentDay),
      amountMinor: row.monthlyRentMinor,
      currency: row.currency,
      paymentStatus: 'pending',
      version: 1,
    });

    const { tenantId: _t, archived: _a, ...detail } = row;
    return detail;
  });
}

export async function updateLocalContract(
  id: string,
  input: Partial<{
    startDate: string;
    endDate: string | null;
    monthlyRentMinor: number;
    paymentDay: number;
    lifecycleStatus: LeaseLifecycleStatus;
  }>,
  version: number,
): Promise<LeaseContractDetail> {
  return withDb((db) => {
    const row = db.contracts.find((c) => c.id === id && !c.archived);
    if (!row) throw new Error('Sözleşme bulunamadı.');
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    if (input.startDate !== undefined) row.startDate = input.startDate;
    if (input.endDate !== undefined) row.endDate = input.endDate;
    if (input.monthlyRentMinor !== undefined) row.monthlyRentMinor = input.monthlyRentMinor;
    if (input.paymentDay !== undefined) row.paymentDay = input.paymentDay;
    if (input.lifecycleStatus !== undefined) row.lifecycleStatus = input.lifecycleStatus;
    row.version += 1;
    syncUnitOccupancy(db, row.unitId);
    const { tenantId: _t, archived: _a, ...detail } = row;
    return detail;
  });
}

export async function archiveLocalContract(id: string, version: number): Promise<void> {
  await withDb((db) => {
    const row = db.contracts.find((c) => c.id === id && !c.archived);
    if (!row) return;
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    row.archived = true;
    row.lifecycleStatus = 'completed';
    row.version += 1;
    syncUnitOccupancy(db, row.unitId);
  });
}

export async function getLocalContract(contractId: string): Promise<LeaseContractDetail> {
  const db = await ensureLocalDatabase();
  const row = db.contracts.find((c) => c.id === contractId && !c.archived);
  if (!row) throw new Error('Sözleşme bulunamadı.');
  const { tenantId: _t, archived: _a, ...detail } = row;
  return detail;
}

export async function listLocalRentPeriods(contractId: string): Promise<RentPeriodSummary[]> {
  const db = await ensureLocalDatabase();
  return db.rentPeriods
    .filter((p) => p.contractId === contractId && p.paymentStatus !== 'cancelled')
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
}

export async function markLocalRentPeriodPaid(
  periodId: string,
  version: number,
  partialAmountMinor?: number,
): Promise<RentPeriodSummary> {
  return withDb((db) => {
    const row = db.rentPeriods.find((p) => p.id === periodId);
    if (!row) throw new Error('Kira dönemi bulunamadı.');
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    if (partialAmountMinor !== undefined && partialAmountMinor < row.amountMinor) {
      row.paymentStatus = 'partial';
      row.paidAmountMinor = partialAmountMinor;
    } else {
      row.paymentStatus = 'paid';
      row.paidAmountMinor = row.amountMinor;
    }
    row.version += 1;
    return row;
  });
}

export async function getLocalPanelSummary(): Promise<PanelSummary> {
  const db = await ensureLocalDatabase();
  return computePanel(db);
}

export async function localGlobalSearch(query: string): Promise<SearchHit[]> {
  const db = await ensureLocalDatabase();
  const q = query.trim();
  if (!q) return [];

  const hits: SearchHit[] = [];
  for (const p of activeProperties(db)) {
    if (matchQuery(p.name, q) || matchQuery(`${p.district} ${p.city}`, q)) {
      hits.push({
        type: 'property',
        id: p.id,
        title: p.name,
        subtitle: `${p.district} / ${p.city}`,
      });
    }
  }
  for (const t of activeTenants(db)) {
    if (matchQuery(t.fullName, q) || matchQuery(t.phone ?? '', q)) {
      hits.push({ type: 'tenant', id: t.id, title: t.fullName, subtitle: t.phone ?? '' });
    }
  }
  for (const c of db.contracts.filter((x) => !x.archived)) {
    const tenant = db.tenants.find((t) => t.id === c.tenantId);
    const unit = db.units.find((u) => u.id === c.unitId);
    const property = unit ? db.properties.find((p) => p.id === unit.propertyId) : undefined;
    const label = `${tenant?.fullName ?? 'Kiracı'} · ${unit?.unitNumber ?? ''}`;
    if (matchQuery(label, q) || matchQuery(property?.name ?? '', q)) {
      hits.push({
        type: 'contract',
        id: c.id,
        title: property?.name ?? 'Sözleşme',
        subtitle: label,
      });
    }
  }
  return hits.slice(0, 20);
}

export async function getLocalRentYieldReport(): Promise<RentYieldRow[]> {
  const db = await ensureLocalDatabase();
  const rows: RentYieldRow[] = [];
  const { year } = currentYearMonth();

  for (const unit of db.units.filter((u) => !u.archived)) {
    const property = db.properties.find((p) => p.id === unit.propertyId);
    const contract = db.contracts.find(
      (c) => c.unitId === unit.id && !c.archived && c.lifecycleStatus === 'active',
    );
    const tenant = contract
      ? db.tenants.find((t) => t.id === contract.tenantId)
      : undefined;
    let collectedYtdMinor = 0;
    if (contract) {
      for (const period of db.rentPeriods) {
        if (period.contractId !== contract.id) continue;
        if (!period.dueDate.startsWith(String(year))) continue;
        if (period.paymentStatus === 'paid' || period.paymentStatus === 'partial') {
          collectedYtdMinor += period.paidAmountMinor ?? 0;
        }
      }
    }
    rows.push({
      propertyName: property?.name ?? '—',
      unitLabel: unit.unitNumber,
      tenantName: tenant?.fullName ?? null,
      currentMonthlyRentMinor: contract?.monthlyRentMinor ?? null,
      currency: contract?.currency ?? null,
      collectedYtdMinor,
    });
  }
  return rows;
}

export async function getLocalYearlySummary(currency = 'TRY'): Promise<YearlyRentSummary> {
  const db = await ensureLocalDatabase();
  const { year } = currentYearMonth();
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const prefix = `${year}-${pad2(month)}`;
    let expectedMinor = 0;
    let recordedMinor = 0;
    for (const contract of db.contracts.filter(
      (c) => !c.archived && c.lifecycleStatus === 'active' && c.currency === currency,
    )) {
      expectedMinor += contract.monthlyRentMinor;
      for (const period of db.rentPeriods) {
        if (period.contractId !== contract.id || !period.dueDate.startsWith(prefix)) continue;
        if (period.paymentStatus === 'paid' || period.paymentStatus === 'partial') {
          recordedMinor += period.paidAmountMinor ?? 0;
        }
      }
    }
    return { month, expectedMinor, recordedMinor };
  });
  return {
    year,
    currency,
    months,
    totalExpectedMinor: months.reduce((s, m) => s + m.expectedMinor, 0),
    totalRecordedMinor: months.reduce((s, m) => s + m.recordedMinor, 0),
    disclaimer: 'Yerel verilerden üretilmiş özet.',
  };
}

export async function exportLocalRentYield(format: 'csv' | 'json'): Promise<string> {
  const rows = await getLocalRentYieldReport();
  if (format === 'json') return JSON.stringify({ items: rows }, null, 2);
  const header = 'property,unit,tenant,monthlyRent,collectedYtd';
  const body = rows
    .map((r) =>
      [
        r.propertyName,
        r.unitLabel,
        r.tenantName ?? '',
        r.currentMonthlyRentMinor ?? '',
        r.collectedYtdMinor,
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(','),
    )
    .join('\n');
  return `${header}\n${body}`;
}