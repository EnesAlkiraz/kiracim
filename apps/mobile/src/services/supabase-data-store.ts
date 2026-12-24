import type { User } from '@supabase/supabase-js';
import type { AccountProfile, ExpenseCategory, ExpenseRecord, MaintenanceNote } from './domain-types';
import { getSupabaseClient } from '../lib/supabase';
import type {
  ContractRecord,
  LocalDatabase,
  PropertyRecord,
  RentPeriodRecord,
  TenantRecord,
  UnitRecord,
} from './local-data-store';

const UPSERT_CHUNK = 200;

type Row = Record<string, unknown>;

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = asNumber(value, Number.NaN);
  return Number.isFinite(parsed) ? parsed : null;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function dateOnly(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  return value.slice(0, 10);
}

function chunk<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

async function upsertRows(table: string, rows: Row[]): Promise<void> {
  const client = getSupabaseClient();
  if (!client || rows.length === 0) return;
  for (const part of chunk(rows, UPSERT_CHUNK)) {
    const { error } = await client.from(table).upsert(part, { onConflict: 'user_id,id' });
    if (error) throw new Error(error.message);
  }
}

async function deleteMissing(table: string, userId: string, keepIds: string[]): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { data, error } = await client.from(table).select('id').eq('user_id', userId);
  if (error) throw new Error(error.message);
  const keep = new Set(keepIds);
  const extra = (data ?? [])
    .map((row) => asString((row as Row).id))
    .filter((id) => id && !keep.has(id));
  for (const part of chunk(extra, UPSERT_CHUNK)) {
    const { error: deleteError } = await client
      .from(table)
      .delete()
      .eq('user_id', userId)
      .in('id', part);
    if (deleteError) throw new Error(deleteError.message);
  }
}

async function selectAll(table: string, userId: string): Promise<Row[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client.from(table).select('*').eq('user_id', userId);
  if (error) throw new Error(error.message);
  return (data ?? []) as Row[];
}

function mapProperty(row: Row, notes: MaintenanceNote[]): PropertyRecord {
  return {
    id: asString(row.id),
    name: asString(row.name),
    city: asString(row.city),
    district: asString(row.district),
    ageYears: asNullableNumber(row.age_years),
    version: Math.max(1, Math.round(asNumber(row.version, 1))),
    kind: row.kind === 'house' || row.kind === 'shop' ? row.kind : 'apartment',
    status: row.status === 'rented' || row.status === 'renovation' ? row.status : 'vacant',
    monthlyRentMinor: Math.max(0, Math.round(asNumber(row.monthly_rent_minor))),
    duesMinor: Math.max(0, Math.round(asNumber(row.dues_minor))),
    depositMinor: Math.max(0, Math.round(asNumber(row.deposit_minor))),
    paymentDay: Math.min(28, Math.max(1, Math.round(asNumber(row.payment_day, 1)))),
    notes: asString(row.notes),
    tenantId: asNullableString(row.tenant_id),
    tenantName: asNullableString(row.tenant_name),
    maintenanceNotes: notes,
    addressLine: asString(row.address_line),
    archived: asBoolean(row.archived),
  };
}

function mapUnit(row: Row): UnitRecord {
  return {
    id: asString(row.id),
    propertyId: asString(row.property_id),
    unitNumber: asString(row.unit_number),
    occupancyStatus: row.occupancy_status === 'occupied' ? 'occupied' : 'vacant',
    version: Math.max(1, Math.round(asNumber(row.version, 1))),
    archived: asBoolean(row.archived),
  };
}

function mapTenant(row: Row): TenantRecord {
  return {
    id: asString(row.id),
    fullName: asString(row.full_name),
    phone: asNullableString(row.phone),
    version: Math.max(1, Math.round(asNumber(row.version, 1))),
    email: asNullableString(row.email),
    startDate: dateOnly(row.start_date),
    endDate: dateOnly(row.end_date),
    propertyId: asNullableString(row.property_id),
    propertyName: asNullableString(row.property_name),
    monthlyRentMinor: asNullableNumber(row.monthly_rent_minor),
    archived: asBoolean(row.archived),
  };
}

function mapContract(row: Row): ContractRecord {
  const lifecycle =
    row.lifecycle_status === 'completed' ||
    row.lifecycle_status === 'renewed' ||
    row.lifecycle_status === 'early_terminated'
      ? row.lifecycle_status
      : 'active';
  return {
    id: asString(row.id),
    unitId: asString(row.unit_id),
    tenancyId: asString(row.tenancy_id),
    tenantId: asString(row.tenant_id),
    startDate: dateOnly(row.start_date) ?? '',
    endDate: dateOnly(row.end_date),
    monthlyRentMinor: Math.max(0, Math.round(asNumber(row.monthly_rent_minor))),
    currency: asString(row.currency, 'TRY'),
    paymentDay: Math.min(28, Math.max(1, Math.round(asNumber(row.payment_day, 1)))),
    lifecycleStatus: lifecycle,
    version: Math.max(1, Math.round(asNumber(row.version, 1))),
    archived: asBoolean(row.archived),
    ...(asNullableNumber(row.increase_month) !== null
      ? { increaseMonth: Math.round(asNumber(row.increase_month)) }
      : {}),
    rentEffectiveFrom: asNullableString(row.rent_effective_from),
    lastIncreaseYearMonth: asNullableString(row.last_increase_year_month),
  };
}

function mapPeriod(row: Row): RentPeriodRecord {
  const status =
    row.payment_status === 'paid' ||
    row.payment_status === 'partial' ||
    row.payment_status === 'cancelled'
      ? row.payment_status
      : 'pending';
  const paidAmount = asNullableNumber(row.paid_amount_minor);
  const paidAt = dateOnly(row.paid_at);
  return {
    id: asString(row.id),
    contractId: asString(row.contract_id),
    dueDate: dateOnly(row.due_date) ?? '',
    amountMinor: Math.max(0, Math.round(asNumber(row.amount_minor))),
    currency: asString(row.currency, 'TRY'),
    paymentStatus: status,
    version: Math.max(1, Math.round(asNumber(row.version, 1))),
    ...(paidAmount !== null ? { paidAmountMinor: Math.max(0, Math.round(paidAmount)) } : {}),
    ...(paidAt ? { paidAt } : {}),
  };
}

function mapExpense(row: Row): ExpenseRecord {
  const category = row.category;
  const allowed: ExpenseCategory[] = ['Tadilat', 'Bakım', 'Vergi', 'Sigorta', 'Diğer'];
  return {
    id: asString(row.id),
    propertyId: asString(row.property_id),
    category: allowed.includes(category as ExpenseCategory) ? (category as ExpenseCategory) : 'Diğer',
    title: asString(row.title),
    amountMinor: Math.max(0, Math.round(asNumber(row.amount_minor))),
    date: dateOnly(row.date) ?? '',
    note: asString(row.note),
  };
}

function mapNote(row: Row): MaintenanceNote & { propertyId: string } {
  return {
    id: asString(row.id),
    propertyId: asString(row.property_id),
    text: asString(row.text),
    done: asBoolean(row.done),
    createdAt: asString(row.created_at, new Date().toISOString()),
  };
}

export function profileFromAuthUser(user: User, existing?: AccountProfile | null): AccountProfile {
  const metadata = user.user_metadata as Record<string, unknown>;
  const metaName = typeof metadata.full_name === 'string' ? metadata.full_name : '';
  return {
    userId: user.id,
    accountId: user.id,
    email: user.email ?? existing?.email ?? '',
    fullName: existing?.fullName || metaName || 'Kullanıcı',
    phone: existing?.phone ?? null,
    role: 'owner',
    emailVerified: Boolean(user.email_confirmed_at),
    totpEnabled: false,
    accountStatus: 'active',
  };
}

export async function fetchCloudProfile(user: User): Promise<AccountProfile> {
  const fallback = profileFromAuthUser(user);
  const client = getSupabaseClient();
  if (!client) return fallback;
  const result = await client.from('profiles').select('*').eq('user_id', user.id).maybeSingle();
  if (result.error || !result.data) return fallback;
  const row = result.data as Row;
  return {
    userId: user.id,
    accountId: user.id,
    email: asString(row.email, fallback.email),
    fullName: asString(row.full_name, fallback.fullName) || fallback.fullName,
    phone: asNullableString(row.phone),
    role: 'owner',
    emailVerified: asBoolean(row.email_verified, fallback.emailVerified),
    totpEnabled: asBoolean(row.totp_enabled),
    accountStatus: asString(row.account_status, 'active'),
  };
}

export async function upsertCloudProfile(profile: AccountProfile): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('profiles').upsert(
    {
      user_id: profile.userId,
      email: profile.email,
      full_name: profile.fullName,
      phone: profile.phone,
      role: profile.role,
      email_verified: profile.emailVerified,
      totp_enabled: profile.totpEnabled,
      account_status: profile.accountStatus,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) throw new Error(error.message);
}

export async function pullLocalDatabase(
  userId: string,
  profile: AccountProfile,
): Promise<LocalDatabase | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const [properties, units, tenants, contracts, rentPeriods, expenses, notes] = await Promise.all([
    selectAll('properties', userId),
    selectAll('units', userId),
    selectAll('tenants', userId),
    selectAll('contracts', userId),
    selectAll('rent_periods', userId),
    selectAll('expenses', userId),
    selectAll('maintenance_notes', userId),
  ]);

  const notesByProperty = new Map<string, MaintenanceNote[]>();
  for (const row of notes) {
    const mapped = mapNote(row);
    const list = notesByProperty.get(mapped.propertyId) ?? [];
    list.push({
      id: mapped.id,
      text: mapped.text,
      done: mapped.done,
      createdAt: mapped.createdAt,
    });
    notesByProperty.set(mapped.propertyId, list);
  }

  const db: LocalDatabase = {
    version: 3,
    profile,
    properties: properties.map((row) => mapProperty(row, notesByProperty.get(asString(row.id)) ?? [])),
    units: units.map(mapUnit),
    tenants: tenants.map(mapTenant),
    contracts: contracts.map(mapContract),
    rentPeriods: rentPeriods.map(mapPeriod),
    expenses: expenses.map(mapExpense),
  };

  return db;
}

export async function pushLocalDatabase(userId: string, db: LocalDatabase): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  await upsertCloudProfile({ ...db.profile, userId, accountId: userId });

  const propertyIds = new Set(db.properties.map((row) => row.id));
  const unitIds = new Set(db.units.filter((row) => propertyIds.has(row.propertyId)).map((row) => row.id));
  const tenantIds = new Set(db.tenants.map((row) => row.id));
  const contractIds = new Set(
    db.contracts.filter((row) => unitIds.has(row.unitId)).map((row) => row.id),
  );

  await upsertRows(
    'properties',
    db.properties.map((row) => ({
      user_id: userId,
      id: row.id,
      name: row.name,
      city: row.city,
      district: row.district,
      address_line: row.addressLine,
      age_years: row.ageYears,
      version: row.version,
      kind: row.kind,
      status: row.status,
      monthly_rent_minor: row.monthlyRentMinor,
      dues_minor: row.duesMinor,
      deposit_minor: row.depositMinor,
      payment_day: row.paymentDay,
      notes: row.notes,
      tenant_id: row.tenantId,
      tenant_name: row.tenantName,
      archived: Boolean(row.archived),
      updated_at: new Date().toISOString(),
    })),
  );

  await upsertRows(
    'units',
    db.units
      .filter((row) => propertyIds.has(row.propertyId))
      .map((row) => ({
        user_id: userId,
        id: row.id,
        property_id: row.propertyId,
        unit_number: row.unitNumber,
        occupancy_status: row.occupancyStatus,
        version: row.version,
        archived: Boolean(row.archived),
        updated_at: new Date().toISOString(),
      })),
  );

  await upsertRows(
    'tenants',
    db.tenants.map((row) => ({
      user_id: userId,
      id: row.id,
      full_name: row.fullName,
      phone: row.phone,
      email: row.email,
      start_date: row.startDate,
      end_date: row.endDate,
      property_id: row.propertyId,
      property_name: row.propertyName,
      monthly_rent_minor: row.monthlyRentMinor,
      version: row.version,
      archived: Boolean(row.archived),
      updated_at: new Date().toISOString(),
    })),
  );

  await upsertRows(
    'contracts',
    db.contracts
      .filter((row) => unitIds.has(row.unitId))
      .map((row) => ({
        user_id: userId,
        id: row.id,
        unit_id: row.unitId,
        tenancy_id: row.tenancyId,
        tenant_id: row.tenantId,
        start_date: row.startDate,
        end_date: row.endDate,
        monthly_rent_minor: row.monthlyRentMinor,
        currency: row.currency,
        payment_day: row.paymentDay,
        lifecycle_status: row.lifecycleStatus,
        version: row.version,
        increase_month: row.increaseMonth ?? null,
        rent_effective_from: row.rentEffectiveFrom ?? null,
        last_increase_year_month: row.lastIncreaseYearMonth ?? null,
        archived: Boolean(row.archived),
        updated_at: new Date().toISOString(),
      })),
  );

  await upsertRows(
    'rent_periods',
    db.rentPeriods
      .filter((row) => contractIds.has(row.contractId))
      .map((row) => ({
        user_id: userId,
        id: row.id,
        contract_id: row.contractId,
        due_date: row.dueDate,
        amount_minor: row.amountMinor,
        currency: row.currency,
        payment_status: row.paymentStatus,
        paid_amount_minor: row.paidAmountMinor ?? null,
        paid_at: row.paidAt ?? null,
        version: row.version,
        updated_at: new Date().toISOString(),
      })),
  );

  await upsertRows(
    'expenses',
    db.expenses
      .filter((row) => propertyIds.has(row.propertyId))
      .map((row) => ({
        user_id: userId,
        id: row.id,
        property_id: row.propertyId,
        category: row.category,
        title: row.title,
        amount_minor: row.amountMinor,
        date: row.date,
        note: row.note,
        updated_at: new Date().toISOString(),
      })),
  );

  const noteRows: Row[] = [];
  for (const property of db.properties) {
    for (const note of property.maintenanceNotes) {
      noteRows.push({
        user_id: userId,
        id: note.id,
        property_id: property.id,
        text: note.text,
        done: note.done,
        created_at: note.createdAt,
      });
    }
  }
  await upsertRows('maintenance_notes', noteRows);

  await deleteMissing(
    'maintenance_notes',
    userId,
    noteRows.map((row) => asString(row.id)),
  );
  await deleteMissing(
    'expenses',
    userId,
    db.expenses.filter((row) => propertyIds.has(row.propertyId)).map((row) => row.id),
  );
  await deleteMissing(
    'rent_periods',
    userId,
    db.rentPeriods.filter((row) => contractIds.has(row.contractId)).map((row) => row.id),
  );
  await deleteMissing(
    'contracts',
    userId,
    db.contracts.filter((row) => unitIds.has(row.unitId)).map((row) => row.id),
  );
  await deleteMissing('tenants', userId, [...tenantIds]);
  await deleteMissing(
    'units',
    userId,
    db.units.filter((row) => propertyIds.has(row.propertyId)).map((row) => row.id),
  );
  await deleteMissing('properties', userId, [...propertyIds]);
}

export function mapAuthErrorMessage(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login')) return 'E-posta veya parola hatalı.';
  if (lower.includes('already registered') || lower.includes('already been registered')) {
    return 'Bu e-posta ile kayıtlı bir hesap var. Giriş yapın.';
  }
  if (lower.includes('email not confirmed')) {
    return 'E-posta adresiniz henüz doğrulanmadı. Gelen kutunuzu kontrol edin.';
  }
  if (lower.includes('password')) return 'Parola gereksinimleri karşılanmıyor.';
  if (lower.includes('rate limit')) return 'Çok fazla deneme yapıldı. Lütfen biraz sonra tekrar deneyin.';
  return message || 'İşlem tamamlanamadı.';
}
