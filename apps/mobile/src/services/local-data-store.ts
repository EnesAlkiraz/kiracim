import type { LeaseLifecycleStatus, RegisterInput } from '@kiracim/shared';
import { isValidCalendarDate, sanitizeCsvCell, todayInTimeZone } from '@kiracim/shared';
import type {
  AccountProfile,
  ActivityEvent,
  ContractRentCalendar,
  ExpenseCategory,
  ExpenseRecord,
  LeaseContractDetail,
  LifecycleAlert,
  LocalDataHealth,
  MaintenanceNote,
  PanelSummary,
  PaymentReceipt,
  PropertyKind,
  PropertyStatus,
  PropertySummary,
  RentCalendarDisplayStatus,
  RentCalendarMonth,
  RentPeriodSummary,
  RentYieldRow,
  SearchHit,
  SessionSummary,
  TenantSummary,
  UnitSummary,
  YearlyRentSummary,
} from './domain-types';
import { getAppStorageItem, setAppStorageItem } from './local-app-storage';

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

export interface RentPeriodRecord {
  id: string;
  contractId: string;
  dueDate: string;
  amountMinor: number;
  currency: string;
  paymentStatus: 'pending' | 'paid' | 'partial' | 'cancelled';
  paidAmountMinor?: number;
  paidAt?: string | null;
  version: number;
}

export interface LocalDatabase {
  version: 1 | 2 | 3;
  profile: AccountProfile;
  properties: PropertyRecord[];
  units: UnitRecord[];
  tenants: TenantRecord[];
  contracts: ContractRecord[];
  rentPeriods: RentPeriodRecord[];
  expenses: ExpenseRecord[];
}

export interface CloudDataBridge {
  storageSuffix: string;
  pull: () => Promise<LocalDatabase | null>;
  push: (db: LocalDatabase) => Promise<void>;
}

export interface ContractRecord extends LeaseContractDetail {
  tenantId: string;
  archived?: boolean;
  increaseMonth?: number;
  rentEffectiveFrom?: string | null;
  lastIncreaseYearMonth?: string | null;
}


const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'Tadilat',
  'Bakım',
  'Vergi',
  'Sigorta',
  'Diğer',
];

const MONTH_NAMES_TR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
] as const;

export interface PropertyRentStatus {
  periodId: string | null;
  version: number;
  dueDate: string | null;
  amountMinor: number;
  paidAmountMinor: number;
  paymentStatus: 'pending' | 'paid' | 'partial' | 'none';
}

type DataListener = () => void;

const PULL_COOLDOWN_MS = 45_000;

let memoryCache: LocalDatabase | null = null;
let inFlightPromise: Promise<LocalDatabase> | null = null;
let cacheGeneration = 0;
let lastCloudPullAt = 0;
let cloudPullPromise: Promise<void> | null = null;
let cloudPushTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<DataListener>();
let cloudBridge: CloudDataBridge | null = null;

export function isCloudDataActive(): boolean {
  return cloudBridge !== null;
}

export function isLocalMemoryReady(): boolean {
  return memoryCache !== null;
}

export function getLocalCacheGeneration(): number {
  return cacheGeneration;
}

function bumpCacheGeneration(): void {
  cacheGeneration += 1;
}

export function setCloudDataBridge(bridge: CloudDataBridge | null): void {
  cloudBridge = bridge;
  memoryCache = null;
  inFlightPromise = null;
  lastCloudPullAt = 0;
  cloudPullPromise = null;
  if (cloudPushTimer) {
    clearTimeout(cloudPushTimer);
    cloudPushTimer = null;
  }
  bumpCacheGeneration();
}

function storageKey(): string {
  return cloudBridge ? `${DB_KEY}:${cloudBridge.storageSuffix}` : DB_KEY;
}

function databaseHasPortfolio(db: LocalDatabase): boolean {
  return (
    db.properties.length > 0 ||
    db.tenants.length > 0 ||
    db.contracts.length > 0 ||
    db.expenses.length > 0
  );
}

function recordVersion(row: { version?: number }): number {
  return typeof row.version === 'number' && Number.isFinite(row.version) ? row.version : 0;
}

function pickMergedRecord<T extends { id: string; version?: number }>(localRow: T, remoteRow: T): T {
  const localVersion = recordVersion(localRow);
  const remoteVersion = recordVersion(remoteRow);
  if (localVersion > remoteVersion) return localRow;
  if (remoteVersion > localVersion) return remoteRow;
  return JSON.stringify(localRow) === JSON.stringify(remoteRow) ? remoteRow : localRow;
}

function mergeRows<T extends { id: string; version?: number }>(localRows: T[], remoteRows: T[]): T[] {
  const merged = new Map<string, T>();
  for (const row of remoteRows) merged.set(row.id, row);
  for (const row of localRows) {
    const remoteRow = merged.get(row.id);
    merged.set(row.id, remoteRow ? pickMergedRecord(row, remoteRow) : row);
  }
  return [...merged.values()];
}

function portfolioFingerprint(db: LocalDatabase): string {
  return JSON.stringify({
    properties: db.properties,
    units: db.units,
    tenants: db.tenants,
    contracts: db.contracts,
    rentPeriods: db.rentPeriods,
    expenses: db.expenses,
  });
}

function mergeLocalAndCloud(local: LocalDatabase, remote: LocalDatabase): LocalDatabase {
  const merged: LocalDatabase = {
    version: 3,
    profile:
      JSON.stringify(local.profile) === JSON.stringify(remote.profile) ? remote.profile : local.profile,
    properties: mergeRows(local.properties, remote.properties),
    units: mergeRows(local.units, remote.units),
    tenants: mergeRows(local.tenants, remote.tenants),
    contracts: mergeRows(local.contracts, remote.contracts),
    rentPeriods: mergeRows(local.rentPeriods, remote.rentPeriods),
    expenses: mergeRows(local.expenses, remote.expenses),
  };
  return migrateDb(merged);
}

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

function yearMonthKey(year: number, month: number): string {
  return `${year}-${pad2(month)}`;
}

function addDaysIso(iso: string, days: number): string {
  const parts = iso.split('-');
  const year = Number.parseInt(parts[0] ?? '', 10);
  const month = Number.parseInt(parts[1] ?? '', 10);
  const day = Number.parseInt(parts[2] ?? '', 10);
  const utc = Date.UTC(year, month - 1, day + days);
  const next = new Date(utc);
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

function daysUntil(fromIso: string, toIso: string): number {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return Number.NaN;
  return Math.round((to - from) / 86_400_000);
}

function calendarDisplayStatus(
  period: RentPeriodRecord | undefined,
  today: string,
): RentCalendarDisplayStatus {
  if (!period || period.paymentStatus === 'cancelled') return 'none';
  if (period.paymentStatus === 'paid') return 'paid';
  if (period.paymentStatus === 'partial') return 'partial';
  if (period.dueDate < today) return 'overdue';
  return 'pending';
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

function asExpenseCategory(value: unknown): ExpenseCategory {
  return EXPENSE_CATEGORIES.includes(value as ExpenseCategory)
    ? (value as ExpenseCategory)
    : 'Diğer';
}

function normalizeExpense(row: ExpenseRecord): ExpenseRecord | null {
  if (!row || typeof row.id !== 'string' || typeof row.propertyId !== 'string') return null;
  const amountMinor = Number.isFinite(row.amountMinor) ? Math.max(0, Math.round(row.amountMinor)) : 0;
  const date = typeof row.date === 'string' && isValidCalendarDate(row.date) ? row.date : todayInTimeZone(TZ);
  return {
    id: row.id,
    propertyId: row.propertyId,
    category: asExpenseCategory(row.category),
    title: typeof row.title === 'string' ? row.title : '',
    amountMinor,
    date,
    note: typeof row.note === 'string' ? row.note : '',
  };
}

function expensesForYear(db: LocalDatabase, year: number, propertyId?: string): ExpenseRecord[] {
  const prefix = String(year);
  const activeIds = new Set(activeProperties(db).map((property) => property.id));
  return db.expenses.filter((row) => {
    if (propertyId && row.propertyId !== propertyId) return false;
    if (!activeIds.has(row.propertyId)) return false;
    return row.date.startsWith(prefix);
  });
}

function monthLabelFromDueDate(dueDate: string): string {
  const month = Number.parseInt(dueDate.slice(5, 7), 10);
  const year = dueDate.slice(0, 4);
  const name = MONTH_NAMES_TR[month - 1];
  return name ? `${name} ${year}` : dueDate.slice(0, 7);
}

function receiptNumber(period: RentPeriodRecord): string {
  const compact = period.dueDate.replace(/-/g, '').slice(0, 6);
  return `MK-${compact}-${period.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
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
    version: 3,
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
    expenses: [],
  };
}

function seedHistoryPeriod(input: {
  id: string;
  contractId: string;
  year: number;
  month: number;
  paymentDay: number;
  amountMinor: number;
  status: 'paid' | 'partial' | 'pending';
  paidAmountMinor?: number;
}): RentPeriodRecord {
  const dueDate = dueDateForMonth(input.year, input.month, input.paymentDay);
  const paid = input.status === 'paid' || input.status === 'partial';
  return {
    id: input.id,
    contractId: input.contractId,
    dueDate,
    amountMinor: input.amountMinor,
    currency: 'TRY',
    paymentStatus: input.status,
    ...(paid
      ? {
          paidAmountMinor:
            input.status === 'paid'
              ? input.amountMinor
              : (input.paidAmountMinor ?? Math.round(input.amountMinor / 2)),
          paidAt: dueDate,
        }
      : {}),
    version: 1,
  };
}

function buildSeedHistory(input: {
  contractId: string;
  startDate: string;
  paymentDay: number;
  amountMinor: number;
  currentStatus: 'paid' | 'partial' | 'pending';
  partialMonthsAgo?: number;
  pendingMonthsAgo?: number[];
}): RentPeriodRecord[] {
  const current = currentYearMonth();
  const currentIdx = monthIndex(current.year, current.month);
  const start = parseYearMonth(input.startDate);
  const startIdx = start ? monthIndex(start.year, start.month) : currentIdx - 11;
  const fromIdx = Math.min(startIdx, currentIdx);
  const periods: RentPeriodRecord[] = [];
  for (let idx = fromIdx; idx <= currentIdx; idx += 1) {
    const ago = currentIdx - idx;
    const { year, month } = fromMonthIndex(idx);
    const key = yearMonthKey(year, month);
    let status: 'paid' | 'partial' | 'pending' = 'paid';
    if (ago === 0) status = input.currentStatus;
    else if (input.partialMonthsAgo === ago) status = 'partial';
    else if (input.pendingMonthsAgo?.includes(ago)) status = 'pending';
    periods.push(
      seedHistoryPeriod({
        id: `seed-${input.contractId.slice(0, 8)}-${key}`,
        contractId: input.contractId,
        year,
        month,
        paymentDay: input.paymentDay,
        amountMinor: input.amountMinor,
        status,
        ...(status === 'partial'
          ? { paidAmountMinor: Math.round(input.amountMinor * 0.55) }
          : {}),
      }),
    );
  }
  return periods;
}

function seedMonthDate(monthsAgo: number, day: number): string {
  const current = currentYearMonth();
  const { year, month } = fromMonthIndex(monthIndex(current.year, current.month) - monthsAgo);
  return dueDateForMonth(year, month, day);
}

function seedRecordId(prefix: '11' | '22' | '33' | '44', n: number): string {
  return `${prefix}${String(n).padStart(6, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

interface SeedLeaseDef {
  fullName: string;
  phone: string;
  email: string;
  startMonthsAgo: number;
  endInDays?: number;
  currentStatus: 'paid' | 'partial' | 'pending';
  partialMonthsAgo?: number;
  pendingMonthsAgo?: number[];
}

interface SeedPropertyDef {
  n: number;
  name: string;
  city: string;
  district: string;
  ageYears: number;
  addressLine: string;
  kind: PropertyKind;
  status: PropertyStatus;
  monthlyRentMinor: number;
  duesMinor: number;
  depositMinor: number;
  paymentDay: number;
  notes: string;
  unitNumber: string;
  maintenanceNotes?: MaintenanceNote[];
  lease?: SeedLeaseDef;
}

function buildSeedDb(): LocalDatabase {
  const today = todayInTimeZone(TZ);
  const catalog: SeedPropertyDef[] = [
    {
      n: 1,
      name: 'Caferağa Sahil Daire',
      city: 'İstanbul',
      district: 'Kadıköy',
      ageYears: 12,
      addressLine: 'Caferağa Mah. Moda Cad. No: 14 D: 3',
      kind: 'apartment',
      status: 'rented',
      monthlyRentMinor: 18_500_00,
      duesMinor: 1_250_00,
      depositMinor: 37_000_00,
      paymentDay: 5,
      notes: '',
      unitNumber: 'Daire 3',
      lease: {
        fullName: 'Ayşe Demir',
        phone: '+90 532 214 10 21',
        email: 'ayse.demir@ornek.local',
        startMonthsAgo: 14,
        currentStatus: 'paid',
        partialMonthsAgo: 3,
      },
    },
    {
      n: 2,
      name: 'Etiler Park Daire',
      city: 'İstanbul',
      district: 'Beşiktaş',
      ageYears: 9,
      addressLine: 'Levent Mah. Nispetiye Cad. No: 18 D: 6',
      kind: 'apartment',
      status: 'vacant',
      monthlyRentMinor: 26_000_00,
      duesMinor: 1_900_00,
      depositMinor: 52_000_00,
      paymentDay: 1,
      notes: 'Boyası yeni bitti, ilan hazır.',
      unitNumber: 'Daire 6',
    },
    {
      n: 3,
      name: 'Kuzguncuk Bahçe Daire',
      city: 'İstanbul',
      district: 'Üsküdar',
      ageYears: 18,
      addressLine: 'Kuzguncuk Mah. İcadiye Cad. No: 27 D: 2',
      kind: 'apartment',
      status: 'rented',
      monthlyRentMinor: 21_000_00,
      duesMinor: 980_00,
      depositMinor: 42_000_00,
      paymentDay: 3,
      notes: '',
      unitNumber: 'Daire 2',
      lease: {
        fullName: 'Mehmet Kaya',
        phone: '+90 533 318 22 40',
        email: 'mehmet.kaya@ornek.local',
        startMonthsAgo: 11,
        currentStatus: 'pending',
        pendingMonthsAgo: [1],
      },
    },
    {
      n: 4,
      name: 'Nişantaşı Köşe Daire',
      city: 'İstanbul',
      district: 'Şişli',
      ageYears: 22,
      addressLine: 'Teşvikiye Mah. Valikonağı Cad. No: 41 D: 8',
      kind: 'apartment',
      status: 'rented',
      monthlyRentMinor: 32_000_00,
      duesMinor: 2_400_00,
      depositMinor: 64_000_00,
      paymentDay: 8,
      notes: '',
      unitNumber: 'Daire 8',
      lease: {
        fullName: 'Zeynep Aksoy',
        phone: '+90 534 427 33 15',
        email: 'zeynep.aksoy@ornek.local',
        startMonthsAgo: 16,
        currentStatus: 'partial',
        partialMonthsAgo: 5,
      },
    },
    {
      n: 5,
      name: 'Bahçelievler 7. Cadde Daire',
      city: 'Ankara',
      district: 'Çankaya',
      ageYears: 7,
      addressLine: 'Bahçelievler Mah. 7. Cad. No: 52 D: 11',
      kind: 'apartment',
      status: 'rented',
      monthlyRentMinor: 22_000_00,
      duesMinor: 1_100_00,
      depositMinor: 44_000_00,
      paymentDay: 10,
      notes: '',
      unitNumber: 'Daire 11',
      maintenanceNotes: [
        {
          id: 'note-seed-1',
          text: 'Kombi bakımı planlandı',
          done: false,
          createdAt: `${seedMonthDate(0, 12)}T09:00:00.000Z`,
        },
      ],
      lease: {
        fullName: 'Ahmet Çetin',
        phone: '+90 535 509 44 62',
        email: 'ahmet.cetin@ornek.local',
        startMonthsAgo: 18,
        endInDays: 14,
        currentStatus: 'pending',
        pendingMonthsAgo: [2],
      },
    },
    {
      n: 6,
      name: 'Batıkent Site Daire',
      city: 'Ankara',
      district: 'Yenimahalle',
      ageYears: 11,
      addressLine: 'Kentkoop Mah. 1868. Sok. No: 9 D: 4',
      kind: 'apartment',
      status: 'vacant',
      monthlyRentMinor: 14_500_00,
      duesMinor: 850_00,
      depositMinor: 29_000_00,
      paymentDay: 1,
      notes: 'Boş daire, ilan hazırlanacak.',
      unitNumber: 'Daire 4',
    },
    {
      n: 7,
      name: 'Bostanlı Sahil Daire',
      city: 'İzmir',
      district: 'Karşıyaka',
      ageYears: 8,
      addressLine: 'Bostanlı Mah. Cemal Gürsel Cad. No: 64 D: 5',
      kind: 'apartment',
      status: 'rented',
      monthlyRentMinor: 17_500_00,
      duesMinor: 920_00,
      depositMinor: 35_000_00,
      paymentDay: 6,
      notes: '',
      unitNumber: 'Daire 5',
      lease: {
        fullName: 'Fatma Şen',
        phone: '+90 536 611 55 73',
        email: 'fatma.sen@ornek.local',
        startMonthsAgo: 9,
        currentStatus: 'paid',
        pendingMonthsAgo: [4],
      },
    },
    {
      n: 8,
      name: 'Bornova Kampüs Daire',
      city: 'İzmir',
      district: 'Bornova',
      ageYears: 5,
      addressLine: 'Kazımdirik Mah. 372. Sok. No: 12 D: 9',
      kind: 'apartment',
      status: 'rented',
      monthlyRentMinor: 14_000_00,
      duesMinor: 700_00,
      depositMinor: 28_000_00,
      paymentDay: 2,
      notes: '',
      unitNumber: 'Daire 9',
      lease: {
        fullName: 'Mustafa Karaca',
        phone: '+90 537 722 66 18',
        email: 'mustafa.karaca@ornek.local',
        startMonthsAgo: 7,
        currentStatus: 'paid',
        partialMonthsAgo: 2,
      },
    },
    {
      n: 9,
      name: 'Alsancak Kıbrıs Şehitleri Daire',
      city: 'İzmir',
      district: 'Konak',
      ageYears: 28,
      addressLine: 'Alsancak Mah. Kıbrıs Şehitleri Cad. No: 88 D: 4',
      kind: 'apartment',
      status: 'renovation',
      monthlyRentMinor: 19_500_00,
      duesMinor: 1_050_00,
      depositMinor: 39_000_00,
      paymentDay: 1,
      notes: 'Banyo ve mutfak yenileniyor.',
      unitNumber: 'Daire 4',
      maintenanceNotes: [
        {
          id: 'note-seed-2',
          text: 'Mutfak dolabı değişimi',
          done: false,
          createdAt: `${seedMonthDate(1, 4)}T09:00:00.000Z`,
        },
      ],
    },
    {
      n: 10,
      name: 'Görükle Site Daire',
      city: 'Bursa',
      district: 'Nilüfer',
      ageYears: 6,
      addressLine: 'Dumlupınar Mah. Üniversite Cad. No: 31 D: 7',
      kind: 'apartment',
      status: 'rented',
      monthlyRentMinor: 16_000_00,
      duesMinor: 780_00,
      depositMinor: 32_000_00,
      paymentDay: 4,
      notes: '',
      unitNumber: 'Daire 7',
      lease: {
        fullName: 'Elif Güneş',
        phone: '+90 538 833 77 29',
        email: 'elif.gunes@ornek.local',
        startMonthsAgo: 12,
        currentStatus: 'partial',
        pendingMonthsAgo: [3],
      },
    },
    {
      n: 11,
      name: 'Lara Plaj Daire',
      city: 'Antalya',
      district: 'Muratpaşa',
      ageYears: 4,
      addressLine: 'Fener Mah. Bülent Ecevit Bul. No: 42 D: 10',
      kind: 'apartment',
      status: 'rented',
      monthlyRentMinor: 19_500_00,
      duesMinor: 860_00,
      depositMinor: 39_000_00,
      paymentDay: 7,
      notes: '',
      unitNumber: 'Daire 10',
      lease: {
        fullName: 'Emre Yıldız',
        phone: '+90 539 944 88 36',
        email: 'emre.yildiz@ornek.local',
        startMonthsAgo: 10,
        endInDays: 21,
        currentStatus: 'paid',
        partialMonthsAgo: 6,
      },
    },
    {
      n: 12,
      name: 'Liman Mahallesi Daire',
      city: 'Antalya',
      district: 'Konyaaltı',
      ageYears: 3,
      addressLine: 'Liman Mah. Akdeniz Bul. No: 19 D: 3',
      kind: 'apartment',
      status: 'vacant',
      monthlyRentMinor: 18_000_00,
      duesMinor: 740_00,
      depositMinor: 36_000_00,
      paymentDay: 1,
      notes: 'Eşyasız teslim, kiralama görüşmeleri sürüyor.',
      unitNumber: 'Daire 3',
    },
    {
      n: 13,
      name: 'Ataköy Sahil Daire',
      city: 'İstanbul',
      district: 'Bakırköy',
      ageYears: 15,
      addressLine: 'Ataköy 7-8-9-10. Kısım Mah. Çobançeşme Cad. No: 5 D: 14',
      kind: 'apartment',
      status: 'rented',
      monthlyRentMinor: 23_500_00,
      duesMinor: 1_650_00,
      depositMinor: 47_000_00,
      paymentDay: 9,
      notes: '',
      unitNumber: 'Daire 14',
      lease: {
        fullName: 'Merve Aslan',
        phone: '+90 541 155 19 47',
        email: 'merve.aslan@ornek.local',
        startMonthsAgo: 13,
        currentStatus: 'paid',
      },
    },
    {
      n: 14,
      name: 'Odunpazarı Taş Ev Daire',
      city: 'Eskişehir',
      district: 'Odunpazarı',
      ageYears: 40,
      addressLine: 'Paşa Mah. Kurşunlu Camii Sok. No: 16 D: 1',
      kind: 'apartment',
      status: 'rented',
      monthlyRentMinor: 13_500_00,
      duesMinor: 420_00,
      depositMinor: 27_000_00,
      paymentDay: 12,
      notes: '',
      unitNumber: 'Daire 1',
      lease: {
        fullName: 'Hasan Kurt',
        phone: '+90 542 266 20 58',
        email: 'hasan.kurt@ornek.local',
        startMonthsAgo: 8,
        currentStatus: 'pending',
        pendingMonthsAgo: [1, 5],
      },
    },
    {
      n: 15,
      name: 'Moda Çarşı Dükkan',
      city: 'İstanbul',
      district: 'Kadıköy',
      ageYears: 20,
      addressLine: 'Caferağa Mah. Şair Nefi Sok. No: 11',
      kind: 'shop',
      status: 'rented',
      monthlyRentMinor: 34_000_00,
      duesMinor: 0,
      depositMinor: 68_000_00,
      paymentDay: 5,
      notes: '',
      unitNumber: 'Dükkan',
      lease: {
        fullName: 'Selin Özkan',
        phone: '+90 543 377 31 69',
        email: 'selin.ozkan@ornek.local',
        startMonthsAgo: 15,
        endInDays: 9,
        currentStatus: 'paid',
        partialMonthsAgo: 4,
      },
    },
    {
      n: 16,
      name: 'Tunalı Hilmi Dükkan',
      city: 'Ankara',
      district: 'Çankaya',
      ageYears: 17,
      addressLine: 'Kavaklıdere Mah. Tunalı Hilmi Cad. No: 73',
      kind: 'shop',
      status: 'rented',
      monthlyRentMinor: 42_000_00,
      duesMinor: 0,
      depositMinor: 84_000_00,
      paymentDay: 1,
      notes: '',
      unitNumber: 'Dükkan',
      lease: {
        fullName: 'Burak Taş',
        phone: '+90 544 488 42 70',
        email: 'burak.tas@ornek.local',
        startMonthsAgo: 19,
        currentStatus: 'partial',
        pendingMonthsAgo: [2],
      },
    },
    {
      n: 17,
      name: 'Karşıyaka Çarşı Dükkan',
      city: 'İzmir',
      district: 'Karşıyaka',
      ageYears: 14,
      addressLine: 'Donanmacı Mah. 1717. Sok. No: 8',
      kind: 'shop',
      status: 'rented',
      monthlyRentMinor: 27_500_00,
      duesMinor: 0,
      depositMinor: 55_000_00,
      paymentDay: 3,
      notes: '',
      unitNumber: 'Dükkan',
      lease: {
        fullName: 'Derya Uçar',
        phone: '+90 545 599 53 81',
        email: 'derya.ucar@ornek.local',
        startMonthsAgo: 6,
        currentStatus: 'paid',
        pendingMonthsAgo: [3],
      },
    },
    {
      n: 18,
      name: 'Heykel Çarşı Dükkan',
      city: 'Bursa',
      district: 'Osmangazi',
      ageYears: 25,
      addressLine: 'Reyhan Mah. İnönü Cad. No: 46',
      kind: 'shop',
      status: 'rented',
      monthlyRentMinor: 24_000_00,
      duesMinor: 0,
      depositMinor: 48_000_00,
      paymentDay: 8,
      notes: '',
      unitNumber: 'Dükkan',
      lease: {
        fullName: 'Kerem Işık',
        phone: '+90 546 600 64 92',
        email: 'kerem.isik@ornek.local',
        startMonthsAgo: 10,
        currentStatus: 'paid',
        partialMonthsAgo: 1,
      },
    },
    {
      n: 19,
      name: 'Osmanbey Pasaj Dükkan',
      city: 'İstanbul',
      district: 'Şişli',
      ageYears: 30,
      addressLine: 'Halaskargazi Cad. No: 128 Pasaj İçi No: 6',
      kind: 'shop',
      status: 'vacant',
      monthlyRentMinor: 38_000_00,
      duesMinor: 1_200_00,
      depositMinor: 76_000_00,
      paymentDay: 1,
      notes: 'Vitrin bakımı sonrası kiraya verilecek.',
      unitNumber: 'Dükkan',
    },
    {
      n: 20,
      name: 'Nilüfer Sanayi Dükkan',
      city: 'Bursa',
      district: 'Nilüfer',
      ageYears: 9,
      addressLine: 'Üçevler Mah. İzmir Yolu Cad. No: 214',
      kind: 'shop',
      status: 'renovation',
      monthlyRentMinor: 26_500_00,
      duesMinor: 0,
      depositMinor: 53_000_00,
      paymentDay: 3,
      notes: 'Elektrik tesisatı ve zemin yenileniyor.',
      unitNumber: 'Dükkan',
      maintenanceNotes: [
        {
          id: 'note-seed-3',
          text: 'Pano ve aydınlatma yenilemesi',
          done: false,
          createdAt: `${seedMonthDate(0, 8)}T09:00:00.000Z`,
        },
      ],
    },
  ];

  const properties: PropertyRecord[] = [];
  const units: UnitRecord[] = [];
  const tenants: TenantRecord[] = [];
  const contracts: ContractRecord[] = [];
  const rentPeriods: RentPeriodRecord[] = [];

  for (const row of catalog) {
    const propertyId = seedRecordId('11', row.n);
    const unitId = seedRecordId('22', row.n);
    const lease = row.lease;
    const tenantId = lease ? seedRecordId('33', row.n) : null;
    const contractId = lease ? seedRecordId('44', row.n) : null;
    const startDate = lease ? seedMonthDate(lease.startMonthsAgo, 1) : null;
    const endDate = lease?.endInDays != null ? addDaysIso(today, lease.endInDays) : null;

    properties.push({
      id: propertyId,
      name: row.name,
      city: row.city,
      district: row.district,
      ageYears: row.ageYears,
      version: 1,
      addressLine: row.addressLine,
      kind: row.kind,
      status: row.status,
      monthlyRentMinor: row.monthlyRentMinor,
      duesMinor: row.duesMinor,
      depositMinor: row.depositMinor,
      paymentDay: row.paymentDay,
      notes: row.notes,
      tenantId,
      tenantName: lease?.fullName ?? null,
      maintenanceNotes: row.maintenanceNotes ?? [],
    });
    units.push({
      id: unitId,
      propertyId,
      unitNumber: row.unitNumber,
      occupancyStatus: lease ? 'occupied' : 'vacant',
      version: 1,
    });

    if (!lease || !tenantId || !contractId || !startDate) continue;

    tenants.push({
      id: tenantId,
      fullName: lease.fullName,
      phone: lease.phone,
      version: 1,
      email: lease.email,
      startDate,
      endDate,
      propertyId,
      propertyName: row.name,
      monthlyRentMinor: row.monthlyRentMinor,
    });
    contracts.push({
      id: contractId,
      unitId,
      tenancyId: tenantId,
      tenantId,
      startDate,
      endDate,
      monthlyRentMinor: row.monthlyRentMinor,
      currency: 'TRY',
      paymentDay: row.paymentDay,
      lifecycleStatus: 'active',
      version: 1,
      increaseMonth: parseYearMonth(startDate)?.month ?? 1,
      ...(row.n === 1 ? { lastIncreaseYearMonth: seedMonthDate(3, 1).slice(0, 7) } : {}),
    });
    rentPeriods.push(
      ...buildSeedHistory({
        contractId,
        startDate,
        paymentDay: row.paymentDay,
        amountMinor: row.monthlyRentMinor,
        currentStatus: lease.currentStatus,
        ...(lease.partialMonthsAgo != null ? { partialMonthsAgo: lease.partialMonthsAgo } : {}),
        ...(lease.pendingMonthsAgo ? { pendingMonthsAgo: lease.pendingMonthsAgo } : {}),
      }),
    );
  }

  const db: LocalDatabase = {
    version: 3,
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
    properties,
    units,
    tenants,
    contracts,
    rentPeriods,
    expenses: [
      {
        id: 'exp-seed-1',
        propertyId: seedRecordId('11', 1),
        category: 'Bakım',
        title: 'Kombi bakımı',
        amountMinor: 2_500_00,
        date: seedMonthDate(2, 15),
        note: 'Yıllık bakım',
      },
      {
        id: 'exp-seed-2',
        propertyId: seedRecordId('11', 9),
        category: 'Tadilat',
        title: 'Banyo seramik yenileme',
        amountMinor: 28_000_00,
        date: seedMonthDate(1, 10),
        note: 'Tadilat devam ediyor',
      },
      {
        id: 'exp-seed-3',
        propertyId: seedRecordId('11', 1),
        category: 'Sigorta',
        title: 'DASK poliçesi',
        amountMinor: 1_850_00,
        date: seedMonthDate(5, 8),
        note: 'Yıllık yenileme',
      },
      {
        id: 'exp-seed-4',
        propertyId: seedRecordId('11', 5),
        category: 'Vergi',
        title: 'Emlak vergisi 2. taksit',
        amountMinor: 3_200_00,
        date: seedMonthDate(4, 20),
        note: '',
      },
      {
        id: 'exp-seed-5',
        propertyId: seedRecordId('11', 11),
        category: 'Bakım',
        title: 'Klima bakımı',
        amountMinor: 1_400_00,
        date: seedMonthDate(3, 12),
        note: 'Sezon öncesi',
      },
      {
        id: 'exp-seed-6',
        propertyId: seedRecordId('11', 20),
        category: 'Tadilat',
        title: 'Zemin kaplama',
        amountMinor: 16_500_00,
        date: seedMonthDate(0, 6),
        note: 'Sanayi dükkanı',
      },
      {
        id: 'exp-seed-7',
        propertyId: seedRecordId('11', 2),
        category: 'Diğer',
        title: 'İlan fotoğraf çekimi',
        amountMinor: 1_200_00,
        date: seedMonthDate(0, 4),
        note: 'Boş daire',
      },
      {
        id: 'exp-seed-8',
        propertyId: seedRecordId('11', 5),
        category: 'Diğer',
        title: 'Site aidatı',
        amountMinor: 1_100_00,
        date: seedMonthDate(0, 8),
        note: 'Bu ay aidat',
      },
      {
        id: 'exp-seed-9',
        propertyId: seedRecordId('11', 1),
        category: 'Vergi',
        title: 'Emlak vergisi 1. taksit',
        amountMinor: 2_750_00,
        date: seedMonthDate(8, 16),
        note: '',
      },
      {
        id: 'exp-seed-10',
        propertyId: seedRecordId('11', 11),
        category: 'Sigorta',
        title: 'Konut sigortası',
        amountMinor: 1_650_00,
        date: seedMonthDate(7, 9),
        note: '',
      },
      {
        id: 'exp-seed-11',
        propertyId: seedRecordId('11', 4),
        category: 'Diğer',
        title: 'Apartman aidatı',
        amountMinor: 2_400_00,
        date: seedMonthDate(1, 5),
        note: 'İki aylık aidat',
      },
      {
        id: 'exp-seed-12',
        propertyId: seedRecordId('11', 9),
        category: 'Tadilat',
        title: 'Mutfak dolabı ve tezgâh',
        amountMinor: 22_400_00,
        date: seedMonthDate(0, 11),
        note: 'Tadilat',
      },
      {
        id: 'exp-seed-13',
        propertyId: seedRecordId('11', 15),
        category: 'Bakım',
        title: 'Kepenk motor bakımı',
        amountMinor: 1_850_00,
        date: seedMonthDate(2, 18),
        note: '',
      },
      {
        id: 'exp-seed-14',
        propertyId: seedRecordId('11', 13),
        category: 'Bakım',
        title: 'Su tesisatı kaçağı',
        amountMinor: 3_750_00,
        date: seedMonthDate(1, 21),
        note: 'Banyo hattı',
      },
      {
        id: 'exp-seed-15',
        propertyId: seedRecordId('11', 20),
        category: 'Tadilat',
        title: 'Elektrik panosu yenileme',
        amountMinor: 12_800_00,
        date: seedMonthDate(0, 9),
        note: 'Devam ediyor',
      },
      {
        id: 'exp-seed-16',
        propertyId: seedRecordId('11', 16),
        category: 'Diğer',
        title: 'Çarşı aidatı',
        amountMinor: 1_650_00,
        date: seedMonthDate(0, 3),
        note: 'Ortak gider',
      },
    ],
  };
  syncDerivedFields(db);
  return db;
}

function parseDb(raw: string): LocalDatabase | null {
  try {
    const parsed = JSON.parse(raw) as LocalDatabase;
    if (
      (parsed?.version !== 1 && parsed?.version !== 2 && parsed?.version !== 3) ||
      !parsed.profile
    ) {
      return null;
    }
    return {
      version: parsed.version,
      profile: parsed.profile,
      properties: Array.isArray(parsed.properties) ? parsed.properties : [],
      units: Array.isArray(parsed.units) ? parsed.units : [],
      tenants: Array.isArray(parsed.tenants) ? parsed.tenants : [],
      contracts: Array.isArray(parsed.contracts) ? parsed.contracts : [],
      rentPeriods: Array.isArray(parsed.rentPeriods) ? parsed.rentPeriods : [],
      expenses: Array.isArray(parsed.expenses)
        ? parsed.expenses
            .map((row) => normalizeExpense(row))
            .filter((row): row is ExpenseRecord => row !== null)
        : [],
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

function increaseMonthOf(contract: ContractRecord): number {
  if (Number.isFinite(contract.increaseMonth) && (contract.increaseMonth ?? 0) >= 1) {
    return Math.min(12, Math.max(1, Math.round(contract.increaseMonth as number)));
  }
  const start = parseYearMonth(contract.startDate);
  return start?.month ?? 1;
}

function amountForNewPeriod(
  db: LocalDatabase,
  contract: ContractRecord,
  year: number,
  month: number,
): number {
  const key = yearMonthKey(year, month);
  if (contract.rentEffectiveFrom && key < contract.rentEffectiveFrom) {
    const previous = db.rentPeriods
      .filter((period) => {
        if (period.contractId !== contract.id || period.paymentStatus === 'cancelled') return false;
        const parsed = parseYearMonth(period.dueDate);
        if (!parsed) return false;
        return yearMonthKey(parsed.year, parsed.month) < contract.rentEffectiveFrom!;
      })
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
    if (previous) return previous.amountMinor;
  }
  return contract.monthlyRentMinor;
}

function syncPendingPeriod(
  period: RentPeriodRecord,
  contract: ContractRecord,
  year: number,
  month: number,
): void {
  if (period.paymentStatus !== 'pending') return;
  period.dueDate = dueDateForMonth(year, month, contract.paymentDay);
  if (contract.rentEffectiveFrom && yearMonthKey(year, month) < contract.rentEffectiveFrom) {
    return;
  }
  period.amountMinor = contract.monthlyRentMinor;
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
    amountMinor: amountForNewPeriod(db, contract, year, month),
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
      contract.increaseMonth = increaseMonthOf(contract);
      if (tenant?.endDate && !contract.endDate) contract.endDate = tenant.endDate;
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
  db.expenses = Array.isArray(db.expenses)
    ? db.expenses
        .map((row) => normalizeExpense(row))
        .filter((row): row is ExpenseRecord => row !== null)
    : [];
  db.version = 3;
  syncDerivedFields(db);
  return db;
}

async function persistLocalOnly(db: LocalDatabase): Promise<void> {
  memoryCache = db;
  inFlightPromise = Promise.resolve(db);
  await setAppStorageItem(storageKey(), JSON.stringify(db));
}

function scheduleCloudPush(db: LocalDatabase): void {
  if (!cloudBridge) return;
  if (cloudPushTimer) clearTimeout(cloudPushTimer);
  const bridge = cloudBridge;
  const generation = cacheGeneration;
  cloudPushTimer = setTimeout(() => {
    cloudPushTimer = null;
    if (generation !== cacheGeneration || cloudBridge !== bridge) return;
    void bridge.push(memoryCache ?? db).catch(() => undefined);
  }, 350);
}

function rememberAndPersistSoon(db: LocalDatabase): void {
  memoryCache = db;
  inFlightPromise = Promise.resolve(db);
  const payload = JSON.stringify(db);
  const key = storageKey();
  void setAppStorageItem(key, payload);
  scheduleCloudPush(db);
}

async function persist(db: LocalDatabase, notify = true): Promise<void> {
  memoryCache = db;
  inFlightPromise = Promise.resolve(db);
  await setAppStorageItem(storageKey(), JSON.stringify(db));
  let cloudError: unknown = null;
  if (cloudBridge) {
    try {
      await cloudBridge.push(db);
    } catch (err) {
      cloudError = err;
    }
  }
  if (notify) notifyListeners();
  if (cloudError) {
    const message =
      cloudError instanceof Error && cloudError.message.trim()
        ? cloudError.message
        : 'Kayıtlar buluta yazılamadı. Bağlantınızı kontrol edip tekrar deneyin.';
    throw new Error(
      message.toLocaleLowerCase('tr-TR').includes('bulut') ||
        message.toLocaleLowerCase('tr-TR').includes('bağlantı')
        ? message
        : `Kayıtlar kaydedilemedi: ${message}`,
    );
  }
}

async function loadLocalSnapshot(key: string): Promise<LocalDatabase | null> {
  const raw = await getAppStorageItem(key);
  if (!raw) return null;
  const parsed = parseDb(raw);
  return parsed ? migrateDb(parsed) : null;
}

async function hydrateLocalDatabase(): Promise<LocalDatabase> {
  if (cloudBridge) {
    const userCache = await loadLocalSnapshot(storageKey());
    if (userCache) {
      memoryCache = userCache;
      return userCache;
    }
    const anonymous = await loadLocalSnapshot(DB_KEY);
    if (anonymous && databaseHasPortfolio(anonymous)) {
      memoryCache = anonymous;
      await persistLocalOnly(anonymous);
      return anonymous;
    }
    const empty = buildEmptyDb();
    memoryCache = empty;
    await setAppStorageItem(storageKey(), JSON.stringify(empty));
    return empty;
  }

  const local = await loadLocalSnapshot(DB_KEY);
  if (local) {
    memoryCache = local;
    await setAppStorageItem(DB_KEY, JSON.stringify(local));
    return local;
  }
  const empty = buildEmptyDb();
  memoryCache = empty;
  await setAppStorageItem(DB_KEY, JSON.stringify(empty));
  return empty;
}

function databaseContentEquals(left: LocalDatabase, right: LocalDatabase): boolean {
  return (
    portfolioFingerprint(left) === portfolioFingerprint(right) &&
    JSON.stringify(left.profile) === JSON.stringify(right.profile)
  );
}

async function reconcilePulledDatabase(
  local: LocalDatabase,
  remote: LocalDatabase | null,
): Promise<LocalDatabase | null> {
  if (!cloudBridge) return null;
  if (remote && databaseHasPortfolio(remote)) {
    const migratedRemote = migrateDb(remote);
    if (databaseHasPortfolio(local)) {
      const merged = mergeLocalAndCloud(local, migratedRemote);
      if (portfolioFingerprint(merged) !== portfolioFingerprint(migratedRemote)) {
        void cloudBridge.push(merged).catch(() => undefined);
      }
      return merged;
    }
    return migratedRemote;
  }
  if (remote) {
    if (databaseHasPortfolio(local)) {
      void cloudBridge.push(local).catch(() => undefined);
      return null;
    }
    const anonymous = await loadLocalSnapshot(DB_KEY);
    if (anonymous && databaseHasPortfolio(anonymous)) {
      rememberAndPersistSoon(anonymous);
      return anonymous;
    }
    return migrateDb(remote);
  }
  if (databaseHasPortfolio(local)) {
    void cloudBridge.push(local).catch(() => undefined);
  }
  return null;
}

function scheduleBackgroundCloudPull(): void {
  if (!cloudBridge || !memoryCache) return;
  if (cloudPullPromise) return;
  const now = Date.now();
  if (lastCloudPullAt > 0 && now - lastCloudPullAt < PULL_COOLDOWN_MS) return;
  const bridge = cloudBridge;
  const generation = cacheGeneration;
  lastCloudPullAt = now;
  cloudPullPromise = (async () => {
    try {
      const remote = await bridge.pull();
      if (generation !== cacheGeneration || cloudBridge !== bridge || !memoryCache) return;
      const next = await reconcilePulledDatabase(memoryCache, remote);
      if (!next || generation !== cacheGeneration || cloudBridge !== bridge) return;
      if (memoryCache && databaseContentEquals(memoryCache, next)) return;
      memoryCache = next;
      inFlightPromise = Promise.resolve(next);
      await setAppStorageItem(storageKey(), JSON.stringify(next));
      notifyListeners();
    } catch {
      /* Bellekteki yerel kayıt kullanılmaya devam eder. */
    } finally {
      cloudPullPromise = null;
    }
  })();
}

export async function ensureLocalDatabase(): Promise<LocalDatabase> {
  if (memoryCache) {
    scheduleBackgroundCloudPull();
    return memoryCache;
  }
  if (inFlightPromise) return inFlightPromise;
  const generation = cacheGeneration;
  inFlightPromise = (async () => {
    try {
      const db = await hydrateLocalDatabase();
      if (generation === cacheGeneration) scheduleBackgroundCloudPull();
      return memoryCache ?? db;
    } catch (err) {
      if (generation === cacheGeneration) inFlightPromise = null;
      throw err;
    }
  })();
  return inFlightPromise;
}

async function readStoredProfile(): Promise<AccountProfile | null> {
  if (memoryCache?.profile) return memoryCache.profile;
  const raw = await getAppStorageItem(storageKey());
  if (!raw) return null;
  const parsed = parseDb(raw);
  return parsed?.profile ?? null;
}

export async function resetLocalDatabase(): Promise<void> {
  const profile = await readStoredProfile();
  const empty = buildEmptyDb();
  if (profile) empty.profile = profile;
  memoryCache = empty;
  inFlightPromise = Promise.resolve(empty);
  lastCloudPullAt = 0;
  cloudPullPromise = null;
  bumpCacheGeneration();
  await persist(empty);
}

export async function loadLocalSampleData(): Promise<void> {
  const current = await ensureLocalDatabase();
  if (databaseHasPortfolio(current)) {
    throw new Error(
      cloudBridge
        ? 'Sunum portföyü yalnızca portföy boşken yüklenebilir. Oturum açıkken yükleme bulut kayıtlarını da değiştirir.'
        : 'Sunum portföyü yalnızca portföy boşken yüklenebilir.',
    );
  }
  const seeded = buildSeedDb();
  seeded.profile = current.profile;
  memoryCache = seeded;
  inFlightPromise = Promise.resolve(seeded);
  lastCloudPullAt = 0;
  cloudPullPromise = null;
  bumpCacheGeneration();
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
  for (const alert of collectLifecycleAlerts(db, today)) {
    priorityCards.push({
      kind: alert.kind,
      title: alert.title,
      subtitle: alert.subtitle,
      dueOrEventDate: alert.dueOrEventDate,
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
    priorityCards: priorityCards.slice(0, 20),
    disclaimer: cloudBridge
      ? 'Veriler hesabınıza bağlı olarak bulutta saklanır.'
      : 'Veriler yalnızca bu cihazda saklanır.',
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
      increaseMonth: parseYearMonth(start)?.month ?? 1,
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

export async function applyLocalAccountProfile(profile: AccountProfile): Promise<AccountProfile> {
  return withDb((db) => {
    db.profile = profile;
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
      if (input.monthlyRentMinor !== undefined) {
        contract.monthlyRentMinor = row.monthlyRentMinor;
        contract.rentEffectiveFrom = null;
      }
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
    db.expenses = db.expenses.filter((expense) => expense.propertyId !== id);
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

export async function listLocalExpenses(propertyId: string): Promise<ExpenseRecord[]> {
  const db = await ensureLocalDatabase();
  const property = db.properties.find((row) => row.id === propertyId && !row.archived);
  if (!property) throw new Error('Mülk bulunamadı.');
  return db.expenses
    .filter((row) => row.propertyId === propertyId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

export async function createLocalExpense(input: {
  propertyId: string;
  category: ExpenseCategory;
  title: string;
  amountMinor: number;
  date: string;
  note?: string;
}): Promise<ExpenseRecord> {
  return withDb((db) => {
    const property = db.properties.find((row) => row.id === input.propertyId && !row.archived);
    if (!property) throw new Error('Mülk bulunamadı.');
    const title = input.title.trim();
    if (!title) throw new Error('Gider başlığı boş olamaz.');
    if (!Number.isFinite(input.amountMinor) || input.amountMinor <= 0) {
      throw new Error('Gider tutarı geçersiz.');
    }
    const date = input.date.trim();
    if (!isValidCalendarDate(date)) throw new Error('Gider tarihi geçersiz. Örnek: 2026-03-15');
    const row: ExpenseRecord = {
      id: newId(),
      propertyId: property.id,
      category: asExpenseCategory(input.category),
      title,
      amountMinor: Math.round(input.amountMinor),
      date,
      note: input.note?.trim() ?? '',
    };
    db.expenses.push(row);
    return row;
  });
}

export async function deleteLocalExpense(expenseId: string): Promise<void> {
  await withDb((db) => {
    db.expenses = db.expenses.filter((row) => row.id !== expenseId);
  });
}

export async function getLocalPaymentReceipt(periodId: string): Promise<PaymentReceipt> {
  const db = await ensureLocalDatabase();
  syncDerivedFields(db);
  const period = db.rentPeriods.find((row) => row.id === periodId);
  if (!period) throw new Error('Kira dönemi bulunamadı.');
  if (period.paymentStatus !== 'paid' && period.paymentStatus !== 'partial') {
    throw new Error('Makbuz yalnızca ödenmiş veya kısmi ödenmiş dönemler için oluşturulur.');
  }
  const contract = db.contracts.find((row) => row.id === period.contractId);
  const unit = contract ? db.units.find((row) => row.id === contract.unitId) : undefined;
  const property = unit
    ? db.properties.find((row) => row.id === unit.propertyId)
    : undefined;
  const tenant = contract
    ? db.tenants.find((row) => row.id === contract.tenantId)
    : undefined;
  const paidAmountMinor = collectedAmountMinor(period);
  return {
    periodId: period.id,
    receiptNo: receiptNumber(period),
    date: period.paidAt ?? todayInTimeZone(TZ),
    propertyName: property?.name ?? 'Mülk',
    propertyAddress: property
      ? `${property.addressLine}, ${property.district} / ${property.city}`
      : '—',
    tenantName: tenant?.fullName ?? property?.tenantName ?? 'Kiracı',
    monthLabel: monthLabelFromDueDate(period.dueDate),
    paidAmountMinor,
    remainingAmountMinor: remainingAmountMinor(period),
    paymentStatus: period.paymentStatus,
    currency: period.currency,
  };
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
  rememberAndPersistSoon(db);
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
      period.paidAt = null;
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
      const contract = property ? activeContractForProperty(db, property.id) : undefined;
      if (contract && input.endDate !== undefined) {
        contract.endDate = row.endDate;
        contract.version += 1;
      }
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
      increaseMonth: parseYearMonth(input.startDate)?.month ?? 1,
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
    if (input.startDate !== undefined) {
      row.startDate = input.startDate;
      const parsedMonth = parseYearMonth(input.startDate)?.month;
      if (parsedMonth !== undefined) row.increaseMonth = parsedMonth;
    }
    if (input.endDate !== undefined) row.endDate = input.endDate;
    if (input.monthlyRentMinor !== undefined) {
      row.monthlyRentMinor = input.monthlyRentMinor;
      row.rentEffectiveFrom = null;
    }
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
  rememberAndPersistSoon(db);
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
  period.paidAt = todayInTimeZone(TZ);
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
    row.paidAt = null;
    row.version += 1;
    return row;
  });
}

function propertyForContract(db: LocalDatabase, contract: ContractRecord): PropertyRecord | undefined {
  const unit = db.units.find((row) => row.id === contract.unitId);
  return unit ? db.properties.find((row) => row.id === unit.propertyId && !row.archived) : undefined;
}

function contractEndDate(db: LocalDatabase, contract: ContractRecord): string | null {
  if (contract.endDate) return contract.endDate;
  const tenant = db.tenants.find((row) => row.id === contract.tenantId && !row.archived);
  return tenant?.endDate ?? null;
}

function nextIncreaseYearMonth(contract: ContractRecord, today: string): string | null {
  if (contract.lifecycleStatus !== 'active' || contract.archived) return null;
  const current = parseYearMonth(today);
  if (!current) return null;
  if (contract.lastIncreaseYearMonth) {
    const last = parseYearMonth(contract.lastIncreaseYearMonth);
    if (last) {
      const next = fromMonthIndex(monthIndex(last.year, last.month) + 12);
      return yearMonthKey(next.year, next.month);
    }
  }
  const increaseMonth = increaseMonthOf(contract);
  let year = current.year;
  if (yearMonthKey(current.year, current.month) > yearMonthKey(year, increaseMonth)) {
    year += 1;
  }
  return yearMonthKey(year, increaseMonth);
}

function collectLifecycleAlerts(db: LocalDatabase, today: string): LifecycleAlert[] {
  const alerts: LifecycleAlert[] = [];
  for (const contract of db.contracts) {
    if (contract.archived || contract.lifecycleStatus !== 'active') continue;
    const property = propertyForContract(db, contract);
    if (!property) continue;
    const tenant = db.tenants.find((row) => row.id === contract.tenantId && !row.archived);
    const tenantName = tenant?.fullName ?? property.tenantName ?? 'Kiracı';
    const endDate = contractEndDate(db, contract);
    if (endDate) {
      const remaining = daysUntil(today, endDate);
      if (Number.isFinite(remaining) && remaining >= 0 && remaining <= 30) {
        alerts.push({
          kind: 'contract_ending',
          propertyId: property.id,
          title: 'Sözleşme bitişi',
          subtitle: `${tenantName} · ${property.name}`,
          dueOrEventDate: endDate,
        });
      }
    }
    const nextIncrease = nextIncreaseYearMonth(contract, today);
    if (nextIncrease) {
      const firstDay = `${nextIncrease}-01`;
      const until = daysUntil(today, firstDay);
      const currentKey = today.slice(0, 7);
      const arrived = currentKey >= nextIncrease;
      const approaching = Number.isFinite(until) && until >= 0 && until <= 30;
      if (arrived || approaching) {
        alerts.push({
          kind: 'rent_increase',
          propertyId: property.id,
          title: 'Kira artışı',
          subtitle: `${tenantName} · ${property.name}`,
          dueOrEventDate: firstDay,
        });
      }
    }
  }
  return alerts;
}

function buildCalendarMonth(
  db: LocalDatabase,
  contract: ContractRecord,
  year: number,
  month: number,
  today: string,
): RentCalendarMonth {
  const start = parseYearMonth(contract.startDate);
  const current = parseYearMonth(today) ?? currentYearMonth();
  const key = yearMonthKey(year, month);
  const inRange =
    (!start || monthIndex(year, month) >= monthIndex(start.year, start.month)) &&
    monthIndex(year, month) <= monthIndex(current.year, current.month);
  if (!inRange) {
    return {
      year,
      month,
      key,
      periodId: null,
      version: 0,
      dueDate: null,
      amountMinor: 0,
      paidAmountMinor: 0,
      paidAt: null,
      paymentStatus: 'none',
      displayStatus: 'none',
    };
  }
  const period = ensurePeriodForMonth(db, contract, year, month);
  const paymentStatus =
    period.paymentStatus === 'paid' || period.paymentStatus === 'partial'
      ? period.paymentStatus
      : 'pending';
  return {
    year,
    month,
    key,
    periodId: period.id,
    version: period.version,
    dueDate: period.dueDate,
    amountMinor: period.amountMinor,
    paidAmountMinor: period.paidAmountMinor ?? 0,
    paidAt: period.paidAt ?? null,
    paymentStatus,
    displayStatus: calendarDisplayStatus(period, today),
  };
}

function buildContractCalendar(db: LocalDatabase, contract: ContractRecord): ContractRentCalendar {
  const today = todayInTimeZone(TZ);
  const current = parseYearMonth(today) ?? currentYearMonth();
  const months: RentCalendarMonth[] = [];
  const fromIndex = monthIndex(current.year, current.month) - 11;
  for (let index = fromIndex; index <= monthIndex(current.year, current.month); index += 1) {
    const { year, month } = fromMonthIndex(index);
    months.push(buildCalendarMonth(db, contract, year, month, today));
  }
  const property = propertyForContract(db, contract);
  return {
    contractId: contract.id,
    propertyId: property?.id ?? null,
    monthlyRentMinor: contract.monthlyRentMinor,
    currency: contract.currency,
    startDate: contract.startDate,
    endDate: contractEndDate(db, contract),
    increaseMonth: increaseMonthOf(contract),
    nextIncreaseYearMonth: nextIncreaseYearMonth(contract, today),
    months,
  };
}

function applyAbsoluteRentStatus(
  period: RentPeriodRecord,
  status: 'paid' | 'partial' | 'pending',
  paidAmountMinor?: number,
): void {
  if (period.paymentStatus === 'cancelled') {
    throw new Error('İptal edilen kira dönemi güncellenemez.');
  }
  if (status === 'pending') {
    period.paymentStatus = 'pending';
    period.paidAmountMinor = 0;
    period.paidAt = null;
    return;
  }
  if (status === 'paid') {
    period.paymentStatus = 'paid';
    period.paidAmountMinor = period.amountMinor;
    period.paidAt = todayInTimeZone(TZ);
    return;
  }
  const collected = paidAmountMinor ?? 0;
  if (!Number.isFinite(collected) || collected <= 0 || collected >= period.amountMinor) {
    throw new Error('Kısmi tutar, kira bedelinden küçük ve 0’dan büyük olmalıdır.');
  }
  period.paymentStatus = 'partial';
  period.paidAmountMinor = Math.round(collected);
  period.paidAt = todayInTimeZone(TZ);
}

export async function getLocalPanelSummary(): Promise<PanelSummary> {
  try {
    const db = await ensureLocalDatabase();
    syncDerivedFields(db);
    return computePanel(db);
  } catch {
    try {
      const fallback =
        memoryCache ??
        (await loadLocalSnapshot(storageKey())) ??
        (await loadLocalSnapshot(DB_KEY)) ??
        buildEmptyDb();
      memoryCache = fallback;
      syncDerivedFields(fallback);
      return computePanel(fallback);
    } catch {
      const empty = buildEmptyDb();
      memoryCache = empty;
      return computePanel(empty);
    }
  }
}

export async function listLocalLifecycleAlerts(): Promise<LifecycleAlert[]> {
  const db = await ensureLocalDatabase();
  syncDerivedFields(db);
  return collectLifecycleAlerts(db, todayInTimeZone(TZ));
}

export async function getLocalContractRentCalendar(contractId: string): Promise<ContractRentCalendar> {
  const db = await ensureLocalDatabase();
  const contract = db.contracts.find((row) => row.id === contractId && !row.archived);
  if (!contract) throw new Error('Sözleşme bulunamadı.');
  syncDerivedFields(db);
  const calendar = buildContractCalendar(db, contract);
  rememberAndPersistSoon(db);
  return calendar;
}

export async function getLocalPropertyRentCalendar(
  propertyId: string,
): Promise<ContractRentCalendar | null> {
  const db = await ensureLocalDatabase();
  const contract = activeContractForProperty(db, propertyId);
  if (!contract) return null;
  syncDerivedFields(db);
  const calendar = buildContractCalendar(db, contract);
  rememberAndPersistSoon(db);
  return calendar;
}

export async function setLocalContractRentMonthStatus(
  contractId: string,
  year: number,
  month: number,
  status: 'paid' | 'partial' | 'pending',
  paidAmountMinor?: number,
): Promise<ContractRentCalendar> {
  await withDb((db) => {
    const contract = db.contracts.find((row) => row.id === contractId && !row.archived);
    if (!contract) throw new Error('Sözleşme bulunamadı.');
    if (contract.lifecycleStatus !== 'active') throw new Error('Aktif sözleşme yok.');
    const start = parseYearMonth(contract.startDate);
    const current = currentYearMonth();
    if (start && monthIndex(year, month) < monthIndex(start.year, start.month)) {
      throw new Error('Sözleşme başlangıcından önceki ay güncellenemez.');
    }
    if (monthIndex(year, month) > monthIndex(current.year, current.month)) {
      throw new Error('Gelecek ayın kira durumu güncellenemez.');
    }
    const period = ensurePeriodForMonth(db, contract, year, month);
    applyAbsoluteRentStatus(period, status, paidAmountMinor);
    period.version += 1;
  });
  return getLocalContractRentCalendar(contractId);
}

export async function applyLocalRentIncrease(
  contractId: string,
  input: { ratePercent: number; effectiveYearMonth: string },
): Promise<ContractRentCalendar> {
  await withDb((db) => {
    const contract = db.contracts.find((row) => row.id === contractId && !row.archived);
    if (!contract) throw new Error('Sözleşme bulunamadı.');
    if (contract.lifecycleStatus !== 'active') throw new Error('Aktif sözleşme yok.');
    const rate = input.ratePercent;
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error('Artış oranı geçersiz.');
    }
    const effective = parseYearMonth(input.effectiveYearMonth);
    if (!effective) throw new Error('Yürürlük ayı geçersiz.');
    const effectiveKey = yearMonthKey(effective.year, effective.month);
    const newRent = Math.round(contract.monthlyRentMinor * (1 + rate / 100));
    if (newRent <= contract.monthlyRentMinor) {
      throw new Error('Yeni kira mevcut kiradan büyük olmalıdır.');
    }
    contract.monthlyRentMinor = newRent;
    contract.rentEffectiveFrom = effectiveKey;
    contract.lastIncreaseYearMonth = effectiveKey;
    contract.increaseMonth = effective.month;
    contract.version += 1;
    const property = propertyForContract(db, contract);
    if (property) {
      property.monthlyRentMinor = newRent;
      property.version += 1;
    }
    const tenant = db.tenants.find((row) => row.id === contract.tenantId && !row.archived);
    if (tenant) tenant.monthlyRentMinor = newRent;
    for (const period of db.rentPeriods) {
      if (period.contractId !== contract.id || period.paymentStatus !== 'pending') continue;
      const parsed = parseYearMonth(period.dueDate);
      if (!parsed) continue;
      if (yearMonthKey(parsed.year, parsed.month) >= effectiveKey) {
        period.amountMinor = newRent;
        period.version += 1;
      }
    }
    ensureCurrentPeriod(db, contract);
  });
  return getLocalContractRentCalendar(contractId);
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
    const expensesYtdMinor = expensesForYear(db, year, property.id).reduce(
      (sum, row) => sum + row.amountMinor,
      0,
    );
    rows.push({
      propertyId: property.id,
      propertyName: property.name,
      unitLabel: propertyStatusLabel(property.status),
      tenantName: property.tenantName,
      currentMonthlyRentMinor: property.monthlyRentMinor,
      currency: 'TRY',
      collectedYtdMinor,
      expensesYtdMinor,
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
    let expensesMinor = 0;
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
    for (const expense of expensesForYear(db, year)) {
      if (expense.date.startsWith(prefix)) expensesMinor += expense.amountMinor;
    }
    return { month, expectedMinor, recordedMinor, expensesMinor };
  });
  const totalRecordedMinor = months.reduce((sum, month) => sum + month.recordedMinor, 0);
  const totalExpensesMinor = expensesForYear(db, year).reduce((sum, row) => sum + row.amountMinor, 0);
  return {
    year,
    currency,
    months,
    totalExpectedMinor: months.reduce((sum, month) => sum + month.expectedMinor, 0),
    totalRecordedMinor,
    totalExpensesMinor,
    netProfitMinor: totalRecordedMinor - totalExpensesMinor,
    disclaimer: cloudBridge
      ? 'Hesap verilerinden üretilmiş özet.'
      : 'Yerel verilerden üretilmiş özet.',
  };
}

export async function exportLocalRentYield(format: 'csv' | 'json'): Promise<string> {
  const rows = await getLocalRentYieldReport();
  const yearly = await getLocalYearlySummary('TRY');
  const db = await ensureLocalDatabase();
  const expenses = expensesForYear(db, yearly.year).sort(
    (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'tr-TR'),
  );
  if (format === 'json') {
    return JSON.stringify(
      {
        items: rows,
        expenses,
        yearly: {
          year: yearly.year,
          grossRentMinor: yearly.totalRecordedMinor,
          totalExpensesMinor: yearly.totalExpensesMinor,
          netProfitMinor: yearly.netProfitMinor,
        },
      },
      null,
      2,
    );
  }
  const header = [
    'Mülk',
    'Durum',
    'Kiracı',
    'Aylık kira',
    'Yıllık tahsilat',
    'Yıllık gider',
    'Net',
  ]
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
        sanitizeCsvCell(formatMinorAsTlCsv(row.expensesYtdMinor)),
        sanitizeCsvCell(formatMinorAsTlCsv(row.collectedYtdMinor - row.expensesYtdMinor)),
      ].join(';'),
    )
    .join('\n');
  const totals = [
    sanitizeCsvCell('TOPLAM'),
    '',
    '',
    '',
    sanitizeCsvCell(formatMinorAsTlCsv(yearly.totalRecordedMinor)),
    sanitizeCsvCell(formatMinorAsTlCsv(yearly.totalExpensesMinor)),
    sanitizeCsvCell(formatMinorAsTlCsv(yearly.netProfitMinor)),
  ].join(';');
  const expenseHeader = ['Mülk', 'Kategori', 'Başlık', 'Tutar', 'Tarih', 'Not']
    .map((cell) => sanitizeCsvCell(cell))
    .join(';');
  const expenseBody = expenses
    .map((row) => {
      const property = db.properties.find((item) => item.id === row.propertyId);
      return [
        sanitizeCsvCell(property?.name ?? ''),
        sanitizeCsvCell(row.category),
        sanitizeCsvCell(row.title),
        sanitizeCsvCell(formatMinorAsTlCsv(row.amountMinor)),
        sanitizeCsvCell(row.date),
        sanitizeCsvCell(row.note),
      ].join(';');
    })
    .join('\n');
  return `\uFEFF${header}\n${body}\n${totals}\n\nGiderler\n${expenseHeader}\n${expenseBody}`;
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
      expenses: db.expenses,
    },
    null,
    2,
  );
}

function propertyNameForContract(db: LocalDatabase, contract: ContractRecord): string {
  return propertyForContract(db, contract)?.name ?? 'Mülk';
}

export async function listLocalActivity(limit = 12): Promise<ActivityEvent[]> {
  const db = await ensureLocalDatabase();
  syncDerivedFields(db);
  const events: ActivityEvent[] = [];

  for (const period of db.rentPeriods) {
    if (period.paymentStatus !== 'paid' && period.paymentStatus !== 'partial') continue;
    const contract = db.contracts.find((row) => row.id === period.contractId);
    if (!contract) continue;
    const property = propertyForContract(db, contract);
    const tenant = db.tenants.find((row) => row.id === contract.tenantId);
    const partial = period.paymentStatus === 'partial';
    events.push({
      id: `pay-${period.id}`,
      at: period.paidAt ?? period.dueDate,
      kind: partial ? 'partial' : 'payment',
      title: partial ? 'Kısmi tahsilat' : 'Kira tahsilatı',
      subtitle: `${tenant?.fullName ?? 'Kiracı'} · ${property?.name ?? propertyNameForContract(db, contract)} · ${monthLabelFromDueDate(period.dueDate)}`,
      propertyId: property?.id ?? null,
      amountMinor: collectedAmountMinor(period),
    });
  }

  for (const expense of db.expenses) {
    const property = db.properties.find((row) => row.id === expense.propertyId && !row.archived);
    if (!property) continue;
    events.push({
      id: `exp-${expense.id}`,
      at: expense.date,
      kind: 'expense',
      title: expense.title || 'Gider',
      subtitle: `${property.name} · ${expense.category}`,
      propertyId: property.id,
      amountMinor: expense.amountMinor,
    });
  }

  for (const property of activeProperties(db)) {
    for (const note of property.maintenanceNotes) {
      events.push({
        id: `mnt-${note.id}`,
        at: note.createdAt.slice(0, 10),
        kind: 'maintenance',
        title: note.done ? 'Bakım tamamlandı' : 'Bakım notu',
        subtitle: `${property.name} · ${note.text}`,
        propertyId: property.id,
        amountMinor: null,
      });
    }
  }

  for (const contract of db.contracts) {
    if (contract.archived) continue;
    const property = propertyForContract(db, contract);
    const tenant = db.tenants.find((row) => row.id === contract.tenantId);
    events.push({
      id: `ctr-${contract.id}`,
      at: contract.startDate,
      kind: 'contract',
      title: 'Sözleşme başladı',
      subtitle: `${tenant?.fullName ?? 'Kiracı'} · ${property?.name ?? 'Mülk'}`,
      propertyId: property?.id ?? null,
      amountMinor: contract.monthlyRentMinor,
    });
    if (contract.lastIncreaseYearMonth) {
      events.push({
        id: `inc-${contract.id}-${contract.lastIncreaseYearMonth}`,
        at: `${contract.lastIncreaseYearMonth}-01`,
        kind: 'increase',
        title: 'Kira artışı',
        subtitle: `${tenant?.fullName ?? 'Kiracı'} · ${property?.name ?? 'Mülk'}`,
        propertyId: property?.id ?? null,
        amountMinor: contract.monthlyRentMinor,
      });
    }
  }

  return events
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
    .slice(0, Math.max(1, limit));
}

export async function getLocalDataHealth(): Promise<LocalDataHealth> {
  const db = await ensureLocalDatabase();
  syncDerivedFields(db);
  return {
    propertyCount: activeProperties(db).length,
    tenantCount: activeTenants(db).filter((tenant) => tenant.propertyId).length,
    periodCount: db.rentPeriods.filter((period) => period.paymentStatus !== 'cancelled').length,
    expenseCount: db.expenses.length,
  };
}
