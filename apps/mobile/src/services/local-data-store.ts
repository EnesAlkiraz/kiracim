import type { LeaseLifecycleStatus, RegisterInput } from '@kiracim/shared';
import { sanitizeCsvCell, todayInTimeZone } from '@kiracim/shared';
import type {
  AccountProfile,
  LeaseContractDetail,
  MaintenanceNote,
  PanelSummary,
  PropertyKind,
  PropertyStatus,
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
  version: 1 | 2;
  profile: AccountProfile;
  properties: PropertyRecord[];
  units: UnitRecord[];
  tenants: TenantRecord[];
  contracts: ContractRecord[];
  rentPeriods: RentPeriodRecord[];
}

export interface PropertyRentStatus {
  periodId: string | null;
  version: number;
  dueDate: string | null;
  amountMinor: number;
  paidAmountMinor: number;
  paymentStatus: 'pending' | 'paid' | 'partial' | 'none';
}

type DataListener = () => void;

let dbCache: LocalDatabase | null = null;
let initPromise: Promise<LocalDatabase> | null = null;
const listeners = new Set<DataListener>();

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

function clampPaymentDay(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.min(28, Math.max(1, Math.round(day)));
}

function dueDateForMonth(year: number, month: number, paymentDay: number): string {
  const dim = new Date(year, month, 0).getDate();
  const day = Math.min(clampPaymentDay(paymentDay), dim);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function parseYearMonth(value: string): { year: number; month: number } | null {
  const parts = value.split('-');
  const year = Number.parseInt(parts[0] ?? '', 10);
  const month = Number.parseInt(parts[1] ?? '', 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return null;
  return { year, month };
}

function monthIndex(year: number, month: number): number {
  return year * 12 + (month - 1);
}

function fromMonthIndex(index: number): { year: number; month: number } {
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function remainingAmountMinor(period: RentPeriodRecord): number {
  const paid = period.paidAmountMinor ?? 0;
  return Math.max(0, period.amountMinor - paid);
}

function collectedAmountMinor(period: RentPeriodRecord): number {
  if (period.paymentStatus === 'paid') return period.paidAmountMinor ?? period.amountMinor;
  if (period.paymentStatus === 'partial') return period.paidAmountMinor ?? 0;
  return 0;
}

function propertyStatusLabel(status: PropertyStatus): string {
  if (status === 'rented') return 'Kirada';
  if (status === 'renovation') return 'Tadilatta';
  return 'Boş';
}

function formatMinorAsTlCsv(minor: number): string {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(minor));
  const major = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${major},${frac}`;
}

function contractsForProperty(db: LocalDatabase, propertyId: string): ContractRecord[] {
  const unitIds = new Set(
    db.units.filter((unit) => unit.propertyId === propertyId).map((unit) => unit.id),
  );
  return db.contracts.filter((contract) => unitIds.has(contract.unitId));
}

function asKind(value: unknown): PropertyKind {
  return value === 'house' || value === 'shop' || value === 'apartment' ? value : 'apartment';
}

function asStatus(value: unknown): PropertyStatus {
  return value === 'rented' || value === 'renovation' || value === 'vacant' ? value : 'vacant';
}

function notifyListeners(): void {
  for (const listener of listeners) listener();
}

export function subscribeLocalData(listener: DataListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emptyPropertyFields(): Pick<
  PropertyRecord,
  | 'kind'
  | 'status'
  | 'monthlyRentMinor'
  | 'duesMinor'
  | 'depositMinor'
  | 'paymentDay'
  | 'notes'
  | 'tenantId'
  | 'tenantName'
  | 'maintenanceNotes'
> {
  return {
    kind: 'apartment',
    status: 'vacant',
    monthlyRentMinor: 0,
    duesMinor: 0,
    depositMinor: 0,
    paymentDay: 1,
    notes: '',
    tenantId: null,
    tenantName: null,
    maintenanceNotes: [],
  };
}

function emptyTenantFields(): Pick<
  TenantRecord,
  'email' | 'startDate' | 'endDate' | 'propertyId' | 'propertyName' | 'monthlyRentMinor'
> {
  return {
    email: null,
    startDate: null,
    endDate: null,
    propertyId: null,
    propertyName: null,
    monthlyRentMinor: null,
  };
}

function buildEmptyDb(): LocalDatabase {
  return {
    version: 2,
    profile: {
      userId: 'local-user',
      accountId: 'local-account',
      email: 'yerel@kiracim.local',
      fullName: 'Yerel Kullanıcı',
      phone: null,
      role: 'owner',
      emailVerified: true,
      totpEnabled: false,
      accountStatus: 'active',
    },
    properties: [],
    units: [],
    tenants: [],
    contracts: [],
    rentPeriods: [],
  };
}

function buildSeedDb(): LocalDatabase {
  const p1 = '11111111-1111-4111-8111-111111111111';
  const p2 = '22222222-2222-4222-8222-222222222222';
  const p3 = '12121212-1212-4121-8121-121212121212';
  const p4 = '13131313-1313-4131-8131-131313131313';
  const u1 = '33333333-3333-4333-8333-333333333333';
  const u2 = '44444444-4444-4444-8444-444444444444';
  const u3 = '55555555-5555-4555-8555-555555555555';
  const u4 = '14141414-1414-4141-8141-141414141414';
  const t1 = '66666666-6666-4666-8666-666666666666';
  const t2 = '77777777-7777-4777-8777-777777777777';
  const c1 = '88888888-8888-4888-8888-888888888888';
  const c2 = '99999999-9999-4999-8999-999999999999';
  const { year, month } = currentYearMonth();

  const db: LocalDatabase = {
    version: 2,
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
        id: p1,
        name: 'Moda Daire 3',
        city: 'İstanbul',
        district: 'Kadıköy',
        ageYears: 12,
        version: 1,
        addressLine: 'Caferağa Mah. Moda Cad. No: 14',
        kind: 'apartment',
        status: 'rented',
        monthlyRentMinor: 18_500_00,
        duesMinor: 1_250_00,
        depositMinor: 37_000_00,
        paymentDay: 5,
        notes: '',
        tenantId: t1,
        tenantName: 'Ayşe Yılmaz',
        maintenanceNotes: [],
      },
      {
        id: p2,
        name: 'Moda Daire 7',
        city: 'İstanbul',
        district: 'Kadıköy',
        ageYears: 12,
        version: 1,
        addressLine: 'Caferağa Mah. Moda Cad. No: 14',
        kind: 'apartment',
        status: 'vacant',
        monthlyRentMinor: 16_000_00,
        duesMinor: 1_250_00,
        depositMinor: 32_000_00,
        paymentDay: 1,
        notes: 'Boş daire, ilan hazırlanacak.',
        tenantId: null,
        tenantName: null,
        maintenanceNotes: [],
      },
      {
        id: p3,
        name: 'Çankaya Daire',
        city: 'Ankara',
        district: 'Çankaya',
        ageYears: 5,
        version: 1,
        addressLine: 'Yıldız Mah. 1012. Sok. No: 8',
        kind: 'apartment',
        status: 'rented',
        monthlyRentMinor: 22_000_00,
        duesMinor: 900_00,
        depositMinor: 44_000_00,
        paymentDay: 10,
        notes: '',
        tenantId: t2,
        tenantName: 'Mehmet Demir',
        maintenanceNotes: [
          {
            id: 'note-seed-1',
            text: 'Kombi bakımı planlandı',
            done: false,
            createdAt: `${year}-01-12T09:00:00.000Z`,
          },
        ],
      },
      {
        id: p4,
        name: 'Karşıyaka Dükkan',
        city: 'İzmir',
        district: 'Karşıyaka',
        ageYears: 8,
        version: 1,
        addressLine: 'Bostanlı Mah. Cemal Gürsel Cad. No: 21',
        kind: 'shop',
        status: 'renovation',
        monthlyRentMinor: 28_000_00,
        duesMinor: 0,
        depositMinor: 56_000_00,
        paymentDay: 3,
        notes: 'Vitrin ve zemin yenileniyor.',
        tenantId: null,
        tenantName: null,
        maintenanceNotes: [
          {
            id: 'note-seed-2',
            text: 'Vitrin camı değişimi',
            done: false,
            createdAt: `${year}-02-02T09:00:00.000Z`,
          },
        ],
      },
    ],
    units: [
      { id: u1, propertyId: p1, unitNumber: 'Daire 3', occupancyStatus: 'occupied', version: 1 },
      { id: u2, propertyId: p2, unitNumber: 'Daire 7', occupancyStatus: 'vacant', version: 1 },
      { id: u3, propertyId: p3, unitNumber: 'Blok B / 12', occupancyStatus: 'occupied', version: 1 },
      { id: u4, propertyId: p4, unitNumber: 'Dükkan', occupancyStatus: 'vacant', version: 1 },
    ],
    tenants: [
      {
        id: t1,
        fullName: 'Ayşe Yılmaz',
        phone: '+90 532 000 11 22',
        version: 1,
        email: 'ayse@ornek.local',
        startDate: `${year - 1}-01-01`,
        endDate: null,
        propertyId: p1,
        propertyName: 'Moda Daire 3',
        monthlyRentMinor: 18_500_00,
      },
      {
        id: t2,
        fullName: 'Mehmet Demir',
        phone: '+90 533 000 33 44',
        version: 1,
        email: 'mehmet@ornek.local',
        startDate: `${year - 1}-06-01`,
        endDate: null,
        propertyId: p3,
        propertyName: 'Çankaya Daire',
        monthlyRentMinor: 22_000_00,
      },
    ],
    contracts: [
      {
        id: c1,
        unitId: u1,
        tenancyId: t1,
        tenantId: t1,
        startDate: `${year - 1}-01-01`,
        endDate: null,
        monthlyRentMinor: 18_500_00,
        currency: 'TRY',
        paymentDay: 5,
        lifecycleStatus: 'active',
        version: 1,
      },
      {
        id: c2,
        unitId: u3,
        tenancyId: t2,
        tenantId: t2,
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
        contractId: c1,
        dueDate: dueDateForMonth(year, month, 5),
        amountMinor: 18_500_00,
        currency: 'TRY',
        paymentStatus: 'paid',
        paidAmountMinor: 18_500_00,
        version: 1,
      },
      {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        contractId: c2,
        dueDate: dueDateForMonth(year, month, 10),
        amountMinor: 22_000_00,
        currency: 'TRY',
        paymentStatus: 'pending',
        version: 1,
      },
    ],
  };
  syncDerivedFields(db);
  return db;
}

function parseDb(raw: string): LocalDatabase | null {
  try {
    const parsed = JSON.parse(raw) as LocalDatabase;
    if ((parsed?.version !== 1 && parsed?.version !== 2) || !parsed.profile) return null;
    return {
      version: parsed.version,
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

function primaryUnit(db: LocalDatabase, propertyId: string): UnitRecord | undefined {
  return db.units.find((unit) => unit.propertyId === propertyId && !unit.archived);
}

function activeContractForUnit(db: LocalDatabase, unitId: string): ContractRecord | undefined {
  return db.contracts.find(
    (contract) => contract.unitId === unitId && !contract.archived && contract.lifecycleStatus === 'active',
  );
}

function activeContractForProperty(db: LocalDatabase, propertyId: string): ContractRecord | undefined {
  const unit = primaryUnit(db, propertyId);
  return unit ? activeContractForUnit(db, unit.id) : undefined;
}

function ensurePropertyUnit(db: LocalDatabase, property: PropertyRecord): UnitRecord {
  const existing = primaryUnit(db, property.id);
  if (existing) return existing;
  const unit: UnitRecord = {
    id: newId(),
    propertyId: property.id,
    unitNumber: property.name,
    occupancyStatus: property.tenantId ? 'occupied' : 'vacant',
    version: 1,
  };
  db.units.push(unit);
  return unit;
}

function findPeriodForMonth(
  db: LocalDatabase,
  contractId: string,
  year: number,
  month: number,
): RentPeriodRecord | undefined {
  const prefix = `${year}-${pad2(month)}`;
  return db.rentPeriods.find(
    (period) =>
      period.contractId === contractId &&
      period.dueDate.startsWith(prefix) &&
      period.paymentStatus !== 'cancelled',
  );
}

function syncPendingPeriod(
  period: RentPeriodRecord,
  contract: ContractRecord,
  year: number,
  month: number,
): void {
  if (period.paymentStatus !== 'pending') return;
  period.amountMinor = contract.monthlyRentMinor;
  period.dueDate = dueDateForMonth(year, month, contract.paymentDay);
}

function ensurePeriodForMonth(
  db: LocalDatabase,
  contract: ContractRecord,
  year: number,
  month: number,
): RentPeriodRecord {
  const existing = findPeriodForMonth(db, contract.id, year, month);
  if (existing) {
    syncPendingPeriod(existing, contract, year, month);
    return existing;
  }
  const created: RentPeriodRecord = {
    id: newId(),
    contractId: contract.id,
    dueDate: dueDateForMonth(year, month, contract.paymentDay),
    amountMinor: contract.monthlyRentMinor,
    currency: contract.currency,
    paymentStatus: 'pending',
    version: 1,
  };
  db.rentPeriods.push(created);
  return created;
}

function ensureCurrentPeriod(db: LocalDatabase, contract: ContractRecord): RentPeriodRecord {
  const current = currentYearMonth();
  const start = parseYearMonth(contract.startDate) ?? current;
  const startIndex = monthIndex(start.year, start.month);
  const currentIndex = monthIndex(current.year, current.month);
  const fromIndex = Math.min(startIndex, currentIndex);
  const toIndex = Math.max(startIndex, currentIndex);
  const maxSpan = 240;
  const cappedFrom = Math.max(fromIndex, toIndex - maxSpan);

  let currentPeriod: RentPeriodRecord | null = null;
  for (let index = cappedFrom; index <= toIndex; index += 1) {
    const { year, month } = fromMonthIndex(index);
    const period = ensurePeriodForMonth(db, contract, year, month);
    if (year === current.year && month === current.month) currentPeriod = period;
  }

  for (const period of db.rentPeriods) {
    if (period.contractId !== contract.id || period.paymentStatus !== 'pending') continue;
    const parsed = parseYearMonth(period.dueDate);
    if (!parsed) continue;
    if (monthIndex(parsed.year, parsed.month) > currentIndex) {
      syncPendingPeriod(period, contract, parsed.year, parsed.month);
    }
  }

  return currentPeriod ?? ensurePeriodForMonth(db, contract, current.year, current.month);
}

function syncUnitOccupancy(db: LocalDatabase, unitId: string): void {
  const unit = db.units.find((row) => row.id === unitId);
  if (!unit) return;
  unit.occupancyStatus = activeContractForUnit(db, unitId) ? 'occupied' : 'vacant';
}

function syncDerivedFields(db: LocalDatabase): void {
  for (const property of db.properties) {
    const defaults = emptyPropertyFields();
    property.kind = asKind(property.kind ?? defaults.kind);
    property.status = asStatus(property.status ?? defaults.status);
    property.monthlyRentMinor = Number.isFinite(property.monthlyRentMinor)
      ? property.monthlyRentMinor
      : 0;
    property.duesMinor = Number.isFinite(property.duesMinor) ? property.duesMinor : 0;
    property.depositMinor = Number.isFinite(property.depositMinor) ? property.depositMinor : 0;
    property.paymentDay = clampPaymentDay(property.paymentDay ?? 1);
    property.notes = typeof property.notes === 'string' ? property.notes : '';
    property.maintenanceNotes = Array.isArray(property.maintenanceNotes)
      ? property.maintenanceNotes
      : [];
    if (property.archived) continue;

    const unit = ensurePropertyUnit(db, property);
    const contract = activeContractForUnit(db, unit.id);
    if (contract) {
      const tenant = db.tenants.find((row) => row.id === contract.tenantId && !row.archived);
      property.tenantId = tenant?.id ?? contract.tenantId;
      property.tenantName = tenant?.fullName ?? null;
      property.monthlyRentMinor = contract.monthlyRentMinor;
      property.paymentDay = clampPaymentDay(contract.paymentDay);
      if (property.status !== 'renovation') property.status = 'rented';
      ensureCurrentPeriod(db, contract);
    } else {
      property.tenantId = null;
      property.tenantName = null;
      if (property.status === 'rented') property.status = 'vacant';
    }
    syncUnitOccupancy(db, unit.id);
  }

  for (const tenant of db.tenants) {
    const defaults = emptyTenantFields();
    tenant.email = tenant.email ?? defaults.email;
    tenant.startDate = tenant.startDate ?? defaults.startDate;
    tenant.endDate = tenant.endDate ?? defaults.endDate;
    const property = db.properties.find(
      (row) => !row.archived && row.tenantId === tenant.id,
    );
    tenant.propertyId = property?.id ?? null;
    tenant.propertyName = property?.name ?? null;
    tenant.monthlyRentMinor = property?.monthlyRentMinor ?? null;
    if (property && !tenant.startDate) {
      const contract = activeContractForProperty(db, property.id);
      tenant.startDate = contract?.startDate ?? tenant.startDate;
    }
  }
}

function migrateLegacyUnits(db: LocalDatabase): void {
  const extras: PropertyRecord[] = [];
  for (const property of db.properties.filter((row) => !row.archived)) {
    const units = db.units.filter((unit) => unit.propertyId === property.id && !unit.archived);
    if (units.length <= 1) continue;
    const [first, ...rest] = units;
    if (first) first.propertyId = property.id;
    for (const unit of rest) {
      const clone: PropertyRecord = {
        ...emptyPropertyFields(),
        id: newId(),
        name: `${property.name} · ${unit.unitNumber}`,
        city: property.city,
        district: property.district,
        ageYears: property.ageYears,
        version: 1,
        addressLine: property.addressLine,
      };
      extras.push(clone);
      unit.propertyId = clone.id;
    }
  }
  db.properties.push(...extras);
}

function migrateDb(db: LocalDatabase): LocalDatabase {
  for (const property of db.properties) {
    Object.assign(property, { ...emptyPropertyFields(), ...property });
    property.kind = asKind(property.kind);
    property.status = asStatus(property.status);
    property.maintenanceNotes = Array.isArray(property.maintenanceNotes)
      ? property.maintenanceNotes
      : [];
  }
  for (const tenant of db.tenants) {
    Object.assign(tenant, { ...emptyTenantFields(), ...tenant });
  }
  if (db.version === 1) {
    migrateLegacyUnits(db);
  }
  db.version = 2;
  syncDerivedFields(db);
  return db;
}

async function persist(db: LocalDatabase, notify = true): Promise<void> {
  dbCache = db;
  await setAppStorageItem(DB_KEY, JSON.stringify(db));
  if (notify) notifyListeners();
}

export async function ensureLocalDatabase(): Promise<LocalDatabase> {
  if (dbCache) return dbCache;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const raw = await getAppStorageItem(DB_KEY);
    if (raw) {
      const parsed = parseDb(raw);
      if (parsed) {
        const migrated = migrateDb(parsed);
        dbCache = migrated;
        await setAppStorageItem(DB_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
    const empty = buildEmptyDb();
    dbCache = empty;
    await setAppStorageItem(DB_KEY, JSON.stringify(empty));
    return empty;
  })();
  return initPromise;
}

async function readStoredProfile(): Promise<AccountProfile | null> {
  if (dbCache?.profile) return dbCache.profile;
  const raw = await getAppStorageItem(DB_KEY);
  if (!raw) return null;
  const parsed = parseDb(raw);
  return parsed?.profile ?? null;
}

export async function resetLocalDatabase(): Promise<void> {
  const profile = await readStoredProfile();
  const empty = buildEmptyDb();
  if (profile) empty.profile = profile;
  dbCache = empty;
  initPromise = Promise.resolve(empty);
  await persist(empty);
}

export async function loadLocalSampleData(): Promise<void> {
  const current = await ensureLocalDatabase();
  const seeded = buildSeedDb();
  seeded.profile = current.profile;
  dbCache = seeded;
  initPromise = Promise.resolve(seeded);
  await persist(seeded);
}

async function withDb<T>(fn: (db: LocalDatabase) => T | Promise<T>): Promise<T> {
  const db = await ensureLocalDatabase();
  const result = await fn(db);
  syncDerivedFields(db);
  await persist(db);
  return result;
}

function matchQuery(text: string, query: string): boolean {
  if (!query) return true;
  return text.toLocaleLowerCase('tr-TR').includes(query.toLocaleLowerCase('tr-TR'));
}

function activeProperties(db: LocalDatabase): PropertyRecord[] {
  return db.properties.filter((property) => !property.archived);
}

function activeTenants(db: LocalDatabase): TenantRecord[] {
  return db.tenants.filter((tenant) => !tenant.archived);
}

function unitsForProperty(db: LocalDatabase, propertyId: string): UnitRecord[] {
  return db.units.filter((unit) => unit.propertyId === propertyId && !unit.archived);
}

function computePanel(db: LocalDatabase): PanelSummary {
  const properties = activeProperties(db);
  const tenants = activeTenants(db).filter((tenant) => tenant.propertyId);
  const rented = properties.filter((property) => property.status === 'rented');
  const vacant = properties.filter((property) => property.status === 'vacant');
  const renovation = properties.filter((property) => property.status === 'renovation');
  const occupancyRatePercent =
    properties.length === 0 ? 0 : Math.round((rented.length / properties.length) * 100);

  const { year, month } = currentYearMonth();
  const monthPrefix = `${year}-${pad2(month)}`;
  let expectedMinor = 0;
  let recordedMinor = 0;
  for (const property of rented) {
    expectedMinor += property.monthlyRentMinor;
    const contract = activeContractForProperty(db, property.id);
    if (!contract) continue;
    const periods = db.rentPeriods.filter(
      (period) =>
        period.contractId === contract.id &&
        period.dueDate.startsWith(monthPrefix) &&
        period.paymentStatus !== 'cancelled',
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
    if (period.paymentStatus !== 'pending' && period.paymentStatus !== 'partial') continue;
    if (period.dueDate >= today) continue;
    const contract = db.contracts.find((row) => row.id === period.contractId && !row.archived);
    if (!contract) continue;
    const tenant = db.tenants.find((row) => row.id === contract.tenantId);
    const unit = db.units.find((row) => row.id === contract.unitId);
    const property = unit ? db.properties.find((row) => row.id === unit.propertyId) : undefined;
    priorityCards.push({
      kind: 'rent_overdue',
      title: 'Geciken kira',
      subtitle: `${tenant?.fullName ?? 'Kiracı'} · ${property?.name ?? 'Mülk'}`,
      dueOrEventDate: period.dueDate,
    });
  }
  for (const property of renovation) {
    priorityCards.push({
      kind: 'renovation',
      title: 'Tadilat',
      subtitle: `${property.name} · ${property.district} / ${property.city}`,
      dueOrEventDate: null,
    });
  }

  return {
    totalProperties: properties.length,
    activeTenants: tenants.length,
    totalUnits: properties.length,
    vacantUnits: vacant.length,
    occupancyRatePercent,
    renovationProperties: renovation.length,
    vacantProperties: vacant.length,
    monthlyExpectedRent:
      expectedMinor > 0 ? [{ currency: 'TRY', amountMinor: expectedMinor }] : [],
    monthlyRecordedRent:
      recordedMinor > 0 ? [{ currency: 'TRY', amountMinor: recordedMinor }] : [],
    priorityCards: priorityCards.slice(0, 10),
    disclaimer: 'Veriler yalnızca bu cihazda saklanır.',
  };
}

function dropPendingPeriods(db: LocalDatabase, contractIds: Set<string>): void {
  db.rentPeriods = db.rentPeriods.filter((period) => {
    if (!contractIds.has(period.contractId)) return true;
    return period.paymentStatus === 'paid' || period.paymentStatus === 'partial';
  });
}

function unassignTenantInternal(db: LocalDatabase, tenantId: string): void {
  for (const property of db.properties.filter((row) => row.tenantId === tenantId && !row.archived)) {
    const contract = activeContractForProperty(db, property.id);
    if (contract) {
      contract.archived = true;
      contract.lifecycleStatus = 'completed';
      contract.endDate = todayInTimeZone(TZ);
      contract.version += 1;
      syncUnitOccupancy(db, contract.unitId);
    }
    property.tenantId = null;
    property.tenantName = null;
    if (property.status === 'rented') property.status = 'vacant';
    property.version += 1;
  }
  const tenant = db.tenants.find((row) => row.id === tenantId);
  if (tenant) {
    tenant.propertyId = null;
    tenant.propertyName = null;
    tenant.monthlyRentMinor = null;
  }
}

function assignTenantInternal(
  db: LocalDatabase,
  propertyId: string,
  tenantId: string,
  startDate?: string,
): void {
  const property = db.properties.find((row) => row.id === propertyId && !row.archived);
  const tenant = db.tenants.find((row) => row.id === tenantId && !row.archived);
  if (!property || !tenant) throw new Error('Mülk veya kiracı bulunamadı.');

  if (property.tenantId && property.tenantId !== tenantId) {
    unassignTenantInternal(db, property.tenantId);
  }
  if (tenant.propertyId && tenant.propertyId !== propertyId) {
    unassignTenantInternal(db, tenant.id);
  }

  const unit = ensurePropertyUnit(db, property);
  let contract = activeContractForUnit(db, unit.id);
  const start = startDate?.trim() || tenant.startDate || todayInTimeZone(TZ);
  if (!contract) {
    contract = {
      id: newId(),
      unitId: unit.id,
      tenancyId: tenant.id,
      tenantId: tenant.id,
      startDate: start,
      endDate: tenant.endDate,
      monthlyRentMinor: property.monthlyRentMinor,
      currency: 'TRY',
      paymentDay: property.paymentDay,
      lifecycleStatus: 'active',
      version: 1,
    };
    db.contracts.push(contract);
  } else {
    contract.tenantId = tenant.id;
    contract.tenancyId = tenant.id;
    contract.startDate = start;
    contract.endDate = tenant.endDate;
    contract.monthlyRentMinor = property.monthlyRentMinor;
    contract.paymentDay = property.paymentDay;
    contract.version += 1;
  }
  property.tenantId = tenant.id;
  property.tenantName = tenant.fullName;
  if (property.status !== 'renovation') property.status = 'rented';
  property.version += 1;
  tenant.propertyId = property.id;
  tenant.propertyName = property.name;
  tenant.monthlyRentMinor = property.monthlyRentMinor;
  tenant.startDate = start;
  tenant.version += 1;
  syncUnitOccupancy(db, unit.id);
  ensureCurrentPeriod(db, contract);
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
  const row = db.properties.find((property) => property.id === id && !property.archived);
  if (!row) throw new Error('Mülk bulunamadı.');
  return row;
}

export async function listLocalProperties(query: string): Promise<PropertySummary[]> {
  const db = await ensureLocalDatabase();
  const q = query.trim();
  return activeProperties(db).filter(
    (property) =>
      matchQuery(property.name, q) ||
      matchQuery(property.city, q) ||
      matchQuery(property.district, q) ||
      matchQuery(property.addressLine, q) ||
      matchQuery(property.tenantName ?? '', q) ||
      matchQuery(property.notes, q),
  );
}

export async function createLocalProperty(input: {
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
  return withDb((db) => {
    const row: PropertyRecord = {
      ...emptyPropertyFields(),
      id: newId(),
      name: input.name.trim(),
      addressLine: input.addressLine.trim(),
      city: input.city.trim(),
      district: input.district.trim(),
      ageYears: null,
      version: 1,
      kind: asKind(input.kind),
      status: asStatus(input.status ?? 'vacant'),
      monthlyRentMinor: input.monthlyRentMinor ?? 0,
      duesMinor: input.duesMinor ?? 0,
      depositMinor: input.depositMinor ?? 0,
      paymentDay: clampPaymentDay(input.paymentDay ?? 1),
      notes: input.notes?.trim() ?? '',
    };
    if (row.status === 'rented') {
      throw new Error('Kirada durumu için önce kiracı atayın.');
    }
    db.properties.push(row);
    ensurePropertyUnit(db, row);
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
  return withDb((db) => {
    const row = db.properties.find((property) => property.id === id && !property.archived);
    if (!row) throw new Error('Mülk bulunamadı.');
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    if (input.status !== undefined) {
      const nextStatus = asStatus(input.status);
      if (nextStatus === 'rented' && !row.tenantId) {
        throw new Error('Kirada durumu için önce kiracı atayın.');
      }
    }
    if (input.name !== undefined) row.name = input.name.trim();
    if (input.addressLine !== undefined) row.addressLine = input.addressLine.trim();
    if (input.city !== undefined) row.city = input.city.trim();
    if (input.district !== undefined) row.district = input.district.trim();
    if (input.ageYears !== undefined) row.ageYears = input.ageYears;
    if (input.kind !== undefined) row.kind = asKind(input.kind);
    if (input.status !== undefined) {
      const nextStatus = asStatus(input.status);
      row.status = nextStatus;
      if (nextStatus !== 'rented' && row.tenantId) {
        unassignTenantInternal(db, row.tenantId);
        row.status = nextStatus;
      }
    }
    if (input.monthlyRentMinor !== undefined) row.monthlyRentMinor = Math.max(0, input.monthlyRentMinor);
    if (input.duesMinor !== undefined) row.duesMinor = Math.max(0, input.duesMinor);
    if (input.depositMinor !== undefined) row.depositMinor = Math.max(0, input.depositMinor);
    if (input.paymentDay !== undefined) row.paymentDay = clampPaymentDay(input.paymentDay);
    if (input.notes !== undefined) row.notes = input.notes.trim();
    row.version += 1;

    const contract = activeContractForProperty(db, row.id);
    if (contract) {
      if (input.monthlyRentMinor !== undefined) contract.monthlyRentMinor = row.monthlyRentMinor;
      if (input.paymentDay !== undefined) contract.paymentDay = row.paymentDay;
      contract.version += 1;
      ensureCurrentPeriod(db, contract);
    }
    return row;
  });
}

export async function archiveLocalProperty(id: string, _version: number): Promise<void> {
  await withDb((db) => {
    const row = db.properties.find((property) => property.id === id);
    if (!row) return;
    const unitIds = new Set(db.units.filter((unit) => unit.propertyId === id).map((unit) => unit.id));
    const relatedContracts = db.contracts.filter((contract) => unitIds.has(contract.unitId));
    const contractIds = new Set(relatedContracts.map((contract) => contract.id));
    dropPendingPeriods(db, contractIds);
    for (const contract of relatedContracts) {
      contract.archived = true;
      if (contract.lifecycleStatus === 'active') {
        contract.lifecycleStatus = 'completed';
        contract.endDate = todayInTimeZone(TZ);
      }
      contract.version += 1;
    }
    db.units = db.units.filter((unit) => unit.propertyId !== id);
    db.properties = db.properties.filter((property) => property.id !== id);
    for (const tenant of db.tenants) {
      if (tenant.propertyId === id || tenant.id === row.tenantId) {
        tenant.propertyId = null;
        tenant.propertyName = null;
        tenant.monthlyRentMinor = null;
      }
    }
  });
}

export async function assignLocalTenantToProperty(
  propertyId: string,
  tenantId: string,
  startDate?: string,
): Promise<PropertySummary> {
  return withDb((db) => {
    assignTenantInternal(db, propertyId, tenantId, startDate);
    const row = db.properties.find((property) => property.id === propertyId);
    if (!row) throw new Error('Mülk bulunamadı.');
    return row;
  });
}

export async function unassignLocalTenantFromProperty(propertyId: string): Promise<PropertySummary> {
  return withDb((db) => {
    const row = db.properties.find((property) => property.id === propertyId && !property.archived);
    if (!row) throw new Error('Mülk bulunamadı.');
    if (row.tenantId) unassignTenantInternal(db, row.tenantId);
    return row;
  });
}

export async function addLocalMaintenanceNote(
  propertyId: string,
  text: string,
): Promise<PropertySummary> {
  return withDb((db) => {
    const row = db.properties.find((property) => property.id === propertyId && !property.archived);
    if (!row) throw new Error('Mülk bulunamadı.');
    const note: MaintenanceNote = {
      id: newId(),
      text: text.trim(),
      done: false,
      createdAt: new Date().toISOString(),
    };
    if (!note.text) throw new Error('Not boş olamaz.');
    row.maintenanceNotes = [...row.maintenanceNotes, note];
    row.version += 1;
    return row;
  });
}

export async function toggleLocalMaintenanceNote(
  propertyId: string,
  noteId: string,
): Promise<PropertySummary> {
  return withDb((db) => {
    const row = db.properties.find((property) => property.id === propertyId && !property.archived);
    if (!row) throw new Error('Mülk bulunamadı.');
    row.maintenanceNotes = row.maintenanceNotes.map((note) =>
      note.id === noteId ? { ...note, done: !note.done } : note,
    );
    row.version += 1;
    return row;
  });
}

export async function deleteLocalMaintenanceNote(
  propertyId: string,
  noteId: string,
): Promise<PropertySummary> {
  return withDb((db) => {
    const row = db.properties.find((property) => property.id === propertyId && !property.archived);
    if (!row) throw new Error('Mülk bulunamadı.');
    row.maintenanceNotes = row.maintenanceNotes.filter((note) => note.id !== noteId);
    row.version += 1;
    return row;
  });
}

export async function getLocalPropertyRentStatus(propertyId: string): Promise<PropertyRentStatus> {
  const db = await ensureLocalDatabase();
  const property = db.properties.find((row) => row.id === propertyId && !row.archived);
  if (!property) throw new Error('Mülk bulunamadı.');
  const contract = activeContractForProperty(db, propertyId);
  if (!contract) {
    return {
      periodId: null,
      version: 0,
      dueDate: null,
      amountMinor: property.monthlyRentMinor,
      paidAmountMinor: 0,
      paymentStatus: 'none',
    };
  }
  const period = ensureCurrentPeriod(db, contract);
  await persist(db, false);
  const paymentStatus =
    period.paymentStatus === 'paid' || period.paymentStatus === 'partial'
      ? period.paymentStatus
      : 'pending';
  return {
    periodId: period.id,
    version: period.version,
    dueDate: period.dueDate,
    amountMinor: period.amountMinor,
    paidAmountMinor: period.paidAmountMinor ?? 0,
    paymentStatus,
  };
}

export async function setLocalPropertyRentPaid(
  propertyId: string,
  paid: boolean,
  amountMinor?: number,
): Promise<PropertyRentStatus> {
  await withDb((db) => {
    const contract = activeContractForProperty(db, propertyId);
    if (!contract) throw new Error('Bu mülkte aktif kira yok.');
    const period = ensureCurrentPeriod(db, contract);
    if (paid) {
      applyRentCollection(period, amountMinor);
    } else {
      period.paymentStatus = 'pending';
      period.paidAmountMinor = 0;
    }
    period.version += 1;
  });
  return getLocalPropertyRentStatus(propertyId);
}

export async function listLocalUnits(propertyId: string): Promise<UnitSummary[]> {
  const db = await ensureLocalDatabase();
  return unitsForProperty(db, propertyId);
}

export async function createLocalUnit(propertyId: string, unitNumber: string): Promise<UnitSummary> {
  return withDb((db) => {
    const property = db.properties.find((row) => row.id === propertyId && !row.archived);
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
    const row = db.units.find((unit) => unit.id === id && !unit.archived);
    if (!row) throw new Error('Bölüm bulunamadı.');
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    row.unitNumber = input.unitNumber.trim();
    row.version += 1;
    return row;
  });
}

export async function archiveLocalUnit(id: string, version: number): Promise<void> {
  await withDb((db) => {
    const row = db.units.find((unit) => unit.id === id && !unit.archived);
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
    (tenant) =>
      matchQuery(tenant.fullName, q) ||
      matchQuery(tenant.phone ?? '', q) ||
      matchQuery(tenant.email ?? '', q) ||
      matchQuery(tenant.propertyName ?? '', q),
  );
}

export async function getLocalTenant(id: string): Promise<TenantRecord> {
  const db = await ensureLocalDatabase();
  const row = db.tenants.find((tenant) => tenant.id === id && !tenant.archived);
  if (!row) throw new Error('Kiracı bulunamadı.');
  return row;
}

export async function createLocalTenant(input: {
  fullName: string;
  phone?: string;
  email?: string;
  startDate?: string;
  endDate?: string | null;
  propertyId?: string | null;
}): Promise<TenantSummary> {
  return withDb((db) => {
    const row: TenantRecord = {
      ...emptyTenantFields(),
      id: newId(),
      fullName: input.fullName.trim(),
      phone: input.phone?.trim() ? input.phone.trim() : null,
      email: input.email?.trim() ? input.email.trim() : null,
      startDate: input.startDate?.trim() ? input.startDate.trim() : null,
      endDate: input.endDate?.trim() ? input.endDate.trim() : null,
      version: 1,
    };
    db.tenants.push(row);
    if (input.propertyId) {
      assignTenantInternal(db, input.propertyId, row.id, row.startDate ?? undefined);
    }
    return row;
  });
}

export async function updateLocalTenant(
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
  return withDb((db) => {
    const row = db.tenants.find((tenant) => tenant.id === id && !tenant.archived);
    if (!row) throw new Error('Kiracı bulunamadı.');
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    if (input.fullName !== undefined) row.fullName = input.fullName.trim();
    if (input.phone !== undefined) row.phone = input.phone?.trim() ? input.phone.trim() : null;
    if (input.email !== undefined) row.email = input.email?.trim() ? input.email.trim() : null;
    if (input.startDate !== undefined) row.startDate = input.startDate?.trim() ? input.startDate.trim() : null;
    if (input.endDate !== undefined) row.endDate = input.endDate?.trim() ? input.endDate.trim() : null;
    row.version += 1;
    if (input.propertyId !== undefined) {
      if (!input.propertyId) {
        unassignTenantInternal(db, row.id);
      } else {
        assignTenantInternal(db, input.propertyId, row.id, row.startDate ?? undefined);
      }
    } else if (row.propertyId) {
      const property = db.properties.find((item) => item.id === row.propertyId);
      if (property) property.tenantName = row.fullName;
    }
    return row;
  });
}

export async function archiveLocalTenant(id: string, _version: number): Promise<void> {
  await withDb((db) => {
    const row = db.tenants.find((tenant) => tenant.id === id);
    if (!row) return;
    unassignTenantInternal(db, row.id);
    const relatedContracts = db.contracts.filter((contract) => contract.tenantId === id);
    const contractIds = new Set(relatedContracts.map((contract) => contract.id));
    dropPendingPeriods(db, contractIds);
    for (const contract of relatedContracts) {
      contract.archived = true;
    }
    db.tenants = db.tenants.filter((tenant) => tenant.id !== id);
  });
}

export async function listLocalContractsForUnit(unitId: string): Promise<LeaseContractDetail[]> {
  const db = await ensureLocalDatabase();
  return db.contracts
    .filter((contract) => contract.unitId === unitId && !contract.archived)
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
    const unit = db.units.find((row) => row.id === input.unitId && !row.archived);
    const tenant = db.tenants.find((row) => row.id === input.tenantId && !row.archived);
    if (!unit || !tenant) throw new Error('Bölüm veya kiracı bulunamadı.');
    const property = db.properties.find((row) => row.id === unit.propertyId && !row.archived);
    if (property) {
      property.monthlyRentMinor = input.monthlyRentMinor;
      property.paymentDay = clampPaymentDay(input.paymentDay ?? property.paymentDay);
      assignTenantInternal(db, property.id, tenant.id, input.startDate);
      const contract = activeContractForProperty(db, property.id);
      if (!contract) throw new Error('Sözleşme oluşturulamadı.');
      const { tenantId: _t, archived: _a, ...detail } = contract;
      return detail;
    }
    const row: ContractRecord = {
      id: newId(),
      unitId: input.unitId,
      tenancyId: input.tenantId,
      tenantId: input.tenantId,
      startDate: input.startDate,
      endDate: null,
      monthlyRentMinor: input.monthlyRentMinor,
      currency: input.currency ?? 'TRY',
      paymentDay: clampPaymentDay(input.paymentDay ?? 1),
      lifecycleStatus: 'active',
      version: 1,
    };
    db.contracts.push(row);
    syncUnitOccupancy(db, input.unitId);
    ensureCurrentPeriod(db, row);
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
    const row = db.contracts.find((contract) => contract.id === id && !contract.archived);
    if (!row) throw new Error('Sözleşme bulunamadı.');
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    if (input.startDate !== undefined) row.startDate = input.startDate;
    if (input.endDate !== undefined) row.endDate = input.endDate;
    if (input.monthlyRentMinor !== undefined) row.monthlyRentMinor = input.monthlyRentMinor;
    if (input.paymentDay !== undefined) row.paymentDay = clampPaymentDay(input.paymentDay);
    if (input.lifecycleStatus !== undefined) row.lifecycleStatus = input.lifecycleStatus;
    row.version += 1;
    const unit = db.units.find((item) => item.id === row.unitId);
    const property = unit ? db.properties.find((item) => item.id === unit.propertyId) : undefined;
    if (property) {
      if (input.monthlyRentMinor !== undefined) property.monthlyRentMinor = row.monthlyRentMinor;
      if (input.paymentDay !== undefined) property.paymentDay = row.paymentDay;
    }
    syncUnitOccupancy(db, row.unitId);
    if (row.lifecycleStatus === 'active') ensureCurrentPeriod(db, row);
    const { tenantId: _t, archived: _a, ...detail } = row;
    return detail;
  });
}

export async function archiveLocalContract(id: string, _version: number): Promise<void> {
  await withDb((db) => {
    const row = db.contracts.find((contract) => contract.id === id);
    if (!row) return;
    dropPendingPeriods(db, new Set([row.id]));
    row.archived = true;
    row.lifecycleStatus = 'completed';
    row.version += 1;
    const unit = db.units.find((item) => item.id === row.unitId);
    if (unit) {
      const property = db.properties.find((item) => item.id === unit.propertyId);
      if (property?.tenantId) unassignTenantInternal(db, property.tenantId);
    }
    syncUnitOccupancy(db, row.unitId);
  });
}

export async function getLocalContract(contractId: string): Promise<LeaseContractDetail> {
  const db = await ensureLocalDatabase();
  const row = db.contracts.find((contract) => contract.id === contractId && !contract.archived);
  if (!row) throw new Error('Sözleşme bulunamadı.');
  const { tenantId: _t, archived: _a, ...detail } = row;
  return detail;
}

export async function listLocalRentPeriods(contractId: string): Promise<RentPeriodSummary[]> {
  const db = await ensureLocalDatabase();
  syncDerivedFields(db);
  await persist(db, false);
  return db.rentPeriods
    .filter((period) => period.contractId === contractId && period.paymentStatus !== 'cancelled')
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
}

function applyRentCollection(period: RentPeriodRecord, collectedMinor?: number): void {
  if (period.paymentStatus === 'cancelled') {
    throw new Error('İptal edilen kira dönemi tahsil edilemez.');
  }
  if (period.paymentStatus === 'paid') {
    throw new Error('Bu kira dönemi zaten ödendi.');
  }
  const remaining = remainingAmountMinor(period);
  const collected = collectedMinor ?? remaining;
  if (!Number.isFinite(collected) || collected <= 0) {
    throw new Error('Tahsilat tutarı geçersiz.');
  }
  const nextPaid = (period.paidAmountMinor ?? 0) + collected;
  if (nextPaid >= period.amountMinor) {
    period.paymentStatus = 'paid';
    period.paidAmountMinor = period.amountMinor;
    return;
  }
  period.paymentStatus = 'partial';
  period.paidAmountMinor = nextPaid;
}

export async function markLocalRentPeriodPaid(
  periodId: string,
  version: number,
  partialAmountMinor?: number,
): Promise<RentPeriodSummary> {
  return withDb((db) => {
    const row = db.rentPeriods.find((period) => period.id === periodId);
    if (!row) throw new Error('Kira dönemi bulunamadı.');
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    applyRentCollection(row, partialAmountMinor);
    row.version += 1;
    return row;
  });
}

export async function revertLocalRentPeriodPayment(
  periodId: string,
  version: number,
): Promise<RentPeriodSummary> {
  return withDb((db) => {
    const row = db.rentPeriods.find((period) => period.id === periodId);
    if (!row) throw new Error('Kira dönemi bulunamadı.');
    if (row.version !== version) throw new Error('Kayıt başka bir işlemle güncellenmiş.');
    row.paymentStatus = 'pending';
    row.paidAmountMinor = 0;
    row.version += 1;
    return row;
  });
}

export async function getLocalPanelSummary(): Promise<PanelSummary> {
  const db = await ensureLocalDatabase();
  syncDerivedFields(db);
  await persist(db, false);
  return computePanel(db);
}

export async function localGlobalSearch(query: string): Promise<SearchHit[]> {
  const db = await ensureLocalDatabase();
  syncDerivedFields(db);
  const q = query.trim();
  const hits: SearchHit[] = [];
  const today = todayInTimeZone(TZ);

  for (const property of activeProperties(db)) {
    if (
      matchQuery(property.name, q) ||
      matchQuery(`${property.district} ${property.city}`, q) ||
      matchQuery(property.addressLine, q) ||
      matchQuery(property.tenantName ?? '', q) ||
      matchQuery(property.notes, q)
    ) {
      hits.push({
        type: 'property',
        id: property.id,
        title: property.name,
        subtitle: `${property.district} / ${property.city} · ${propertyStatusLabel(property.status)}`,
        propertyId: property.id,
        ...(property.tenantId ? { tenantId: property.tenantId } : {}),
      });
    }
  }

  for (const tenant of activeTenants(db)) {
    if (
      matchQuery(tenant.fullName, q) ||
      matchQuery(tenant.phone ?? '', q) ||
      matchQuery(tenant.email ?? '', q) ||
      matchQuery(tenant.propertyName ?? '', q)
    ) {
      hits.push({
        type: 'tenant',
        id: tenant.id,
        title: tenant.fullName,
        subtitle: tenant.propertyName
          ? `${tenant.propertyName}${tenant.phone ? ` · ${tenant.phone}` : ''}`
          : (tenant.phone ?? 'Mülk atanmamış'),
        tenantId: tenant.id,
        ...(tenant.propertyId ? { propertyId: tenant.propertyId } : {}),
      });
    }
  }

  for (const contract of db.contracts) {
    if (contract.archived) continue;
    const tenant = db.tenants.find((row) => row.id === contract.tenantId);
    const unit = db.units.find((row) => row.id === contract.unitId);
    const property = unit ? db.properties.find((row) => row.id === unit.propertyId) : undefined;
    const haystack = [
      tenant?.fullName ?? '',
      property?.name ?? '',
      property?.addressLine ?? '',
      contract.startDate,
      contract.endDate ?? '',
      'sözleşme',
      contract.lifecycleStatus === 'active' ? 'aktif' : 'tamamlandı',
    ].join(' ');
    if (
      matchQuery(haystack, q) ||
      matchQuery(tenant?.fullName ?? '', q) ||
      matchQuery(property?.name ?? '', q) ||
      matchQuery(contract.startDate, q)
    ) {
      hits.push({
        type: 'contract',
        id: contract.id,
        title: 'Sözleşme',
        subtitle: `${tenant?.fullName ?? 'Kiracı'} · ${property?.name ?? 'Mülk'} · ${contract.startDate}`,
        ...(property?.id ? { propertyId: property.id } : {}),
        ...(tenant?.id ? { tenantId: tenant.id } : {}),
      });
    }
  }

  for (const period of db.rentPeriods) {
    if (period.paymentStatus !== 'pending' && period.paymentStatus !== 'partial') continue;
    const contract = db.contracts.find((row) => row.id === period.contractId && !row.archived);
    if (!contract || contract.lifecycleStatus !== 'active') continue;
    const tenant = db.tenants.find((row) => row.id === contract.tenantId);
    const unit = db.units.find((row) => row.id === contract.unitId);
    const property = unit ? db.properties.find((row) => row.id === unit.propertyId) : undefined;
    const overdue = period.dueDate <= today;
    const label = `${tenant?.fullName ?? 'Kiracı'} · ${property?.name ?? 'Mülk'}`;
    if (matchQuery(label, q) || matchQuery(period.dueDate, q) || matchQuery(overdue ? 'geciken' : 'bekleyen', q)) {
      hits.push({
        type: 'rent',
        id: period.id,
        title: overdue ? 'Geciken kira' : 'Bekleyen kira',
        subtitle: `${label} · ${period.dueDate}`,
        ...(property?.id ? { propertyId: property.id } : {}),
        ...(tenant?.id ? { tenantId: tenant.id } : {}),
      });
    }
  }

  return hits.slice(0, 80);
}

export async function getLocalRentYieldReport(): Promise<RentYieldRow[]> {
  const db = await ensureLocalDatabase();
  syncDerivedFields(db);
  const rows: RentYieldRow[] = [];
  const { year } = currentYearMonth();
  const yearPrefix = String(year);

  for (const property of activeProperties(db)) {
    const contractIds = new Set(contractsForProperty(db, property.id).map((contract) => contract.id));
    let collectedYtdMinor = 0;
    for (const period of db.rentPeriods) {
      if (!contractIds.has(period.contractId)) continue;
      if (!period.dueDate.startsWith(yearPrefix)) continue;
      if (period.paymentStatus === 'paid' || period.paymentStatus === 'partial') {
        collectedYtdMinor += collectedAmountMinor(period);
      }
    }
    rows.push({
      propertyId: property.id,
      propertyName: property.name,
      unitLabel: propertyStatusLabel(property.status),
      tenantName: property.tenantName,
      currentMonthlyRentMinor: property.monthlyRentMinor,
      currency: 'TRY',
      collectedYtdMinor,
    });
  }
  return rows;
}

export async function getLocalYearlySummary(currency = 'TRY'): Promise<YearlyRentSummary> {
  const db = await ensureLocalDatabase();
  syncDerivedFields(db);
  const { year } = currentYearMonth();
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const prefix = `${year}-${pad2(month)}`;
    let expectedMinor = 0;
    let recordedMinor = 0;
    for (const period of db.rentPeriods) {
      if (period.paymentStatus === 'cancelled') continue;
      if (!period.dueDate.startsWith(prefix)) continue;
      const contract = db.contracts.find((row) => row.id === period.contractId);
      if (!contract || contract.currency !== currency) continue;
      const unit = db.units.find((row) => row.id === contract.unitId);
      const property = unit ? db.properties.find((row) => row.id === unit.propertyId) : undefined;
      if (!property || property.archived) continue;
      expectedMinor += period.amountMinor;
      if (period.paymentStatus === 'paid' || period.paymentStatus === 'partial') {
        recordedMinor += collectedAmountMinor(period);
      }
    }
    return { month, expectedMinor, recordedMinor };
  });
  return {
    year,
    currency,
    months,
    totalExpectedMinor: months.reduce((sum, month) => sum + month.expectedMinor, 0),
    totalRecordedMinor: months.reduce((sum, month) => sum + month.recordedMinor, 0),
    disclaimer: 'Yerel verilerden üretilmiş özet.',
  };
}

export async function exportLocalRentYield(format: 'csv' | 'json'): Promise<string> {
  const rows = await getLocalRentYieldReport();
  if (format === 'json') return JSON.stringify({ items: rows }, null, 2);
  const header = ['Mülk', 'Durum', 'Kiracı', 'Aylık kira', 'Yıllık tahsilat']
    .map((cell) => sanitizeCsvCell(cell))
    .join(';');
  const body = rows
    .map((row) =>
      [
        sanitizeCsvCell(row.propertyName),
        sanitizeCsvCell(row.unitLabel),
        sanitizeCsvCell(row.tenantName ?? ''),
        sanitizeCsvCell(
          row.currentMonthlyRentMinor !== null ? formatMinorAsTlCsv(row.currentMonthlyRentMinor) : '',
        ),
        sanitizeCsvCell(formatMinorAsTlCsv(row.collectedYtdMinor)),
      ].join(';'),
    )
    .join('\n');
  return `\uFEFF${header}\n${body}`;
}

export async function exportLocalDatabaseBackup(): Promise<string> {
  const db = await ensureLocalDatabase();
  syncDerivedFields(db);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: db.version,
      profile: db.profile,
      properties: db.properties,
      units: db.units,
      tenants: db.tenants,
      contracts: db.contracts,
      rentPeriods: db.rentPeriods,
    },
    null,
    2,
  );
}
