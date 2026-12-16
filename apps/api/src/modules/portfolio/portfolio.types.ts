import type {
  CurrencyCode,
  PropertyDocumentType,
  PropertyType,
  TenancyParticipantRole,
  TenancyStatus,
  UnitOccupancyStatus,
} from '@kiracim/shared';
import { computePropertyAge } from '@kiracim/shared';

export interface Actor {
  accountId: string;
  userId: string;
  correlationId: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface PropertyRecord {
  id: string;
  accountId: string;
  importBatchId: string | null;
  name: string;
  addressLine: string;
  city: string;
  district: string;
  propertyType: PropertyType;
  builtYear: number | null;
  grossAreaSqm: number | null;
  netAreaSqm: number | null;
  description: string | null;
  searchNormalized: string;
  sortName: string;
  sortCity: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface UnitRecord {
  id: string;
  accountId: string;
  propertyId: string;
  importBatchId: string | null;
  unitNumber: string;
  floor: string | null;
  roomLayout: string | null;
  areaSqm: number | null;
  occupancyStatus: UnitOccupancyStatus;
  notes: string | null;
  searchNormalized: string;
  sortLabel: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface TenantRecord {
  id: string;
  accountId: string;
  importBatchId: string | null;
  fullName: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  searchNormalized: string;
  sortName: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface ParticipantRecord {
  id: string;
  accountId: string;
  tenancyId: string;
  tenantId: string | null;
  role: TenancyParticipantRole;
  fullName: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface TenancyRecord {
  id: string;
  accountId: string;
  importBatchId: string | null;
  unitId: string;
  primaryTenantId: string;
  startDate: string;
  endDate: string | null;
  status: TenancyStatus;
  monthlyRentMinor: number;
  depositMinor: number;
  currency: CurrencyCode;
  notes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface DocumentRecord {
  id: string;
  accountId: string;
  propertyId: string;
  unitId: string | null;
  docType: PropertyDocumentType;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string | null;
  storageStatus: 'pending_storage' | 'stored';
  expiresOn: string | null;
  notes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface ImportBatchRecord {
  id: string;
  accountId: string;
  createdByUserId: string;
  sourceName: string;
  totalRows: number;
  importedProperties: number;
  importedUnits: number;
  importedTenants: number;
  status: 'committed' | 'rolled_back';
  rolledBackAt: string | null;
  createdAt: string;
}

export type PropertyDto = Omit<
  PropertyRecord,
  'searchNormalized' | 'sortName' | 'sortCity' | 'accountId'
> & { ageYears: number | null };

export type UnitDto = Omit<UnitRecord, 'searchNormalized' | 'sortLabel' | 'accountId'>;
export type TenantDto = Omit<TenantRecord, 'searchNormalized' | 'sortName' | 'accountId'>;

export interface ParticipantDto {
  id: string;
  tenantId: string | null;
  role: TenancyParticipantRole;
  fullName: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
}

export type TenancyDto = Omit<TenancyRecord, 'accountId'> & { participants: ParticipantDto[] };
export type DocumentDto = Omit<DocumentRecord, 'accountId'>;

export interface ImportCommitDto {
  batchId: string;
  sourceName: string;
  totalRows: number;
  importedProperties: number;
  importedUnits: number;
  importedTenants: number;
  status: 'committed' | 'rolled_back';
}

export function toPropertyDto(row: PropertyRecord): PropertyDto {
  return {
    id: row.id,
    importBatchId: row.importBatchId,
    name: row.name,
    addressLine: row.addressLine,
    city: row.city,
    district: row.district,
    propertyType: row.propertyType,
    builtYear: row.builtYear,
    ageYears: computePropertyAge(row.builtYear),
    grossAreaSqm: row.grossAreaSqm,
    netAreaSqm: row.netAreaSqm,
    description: row.description,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
  };
}

export function toUnitDto(row: UnitRecord): UnitDto {
  return {
    id: row.id,
    propertyId: row.propertyId,
    importBatchId: row.importBatchId,
    unitNumber: row.unitNumber,
    floor: row.floor,
    roomLayout: row.roomLayout,
    areaSqm: row.areaSqm,
    occupancyStatus: row.occupancyStatus,
    notes: row.notes,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
  };
}

export function toTenantDto(row: TenantRecord): TenantDto {
  return {
    id: row.id,
    importBatchId: row.importBatchId,
    fullName: row.fullName,
    phone: row.phone,
    email: row.email,
    notes: row.notes,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
  };
}

export function toParticipantDto(row: ParticipantRecord): ParticipantDto {
  return {
    id: row.id,
    tenantId: row.tenantId,
    role: row.role,
    fullName: row.fullName,
    phone: row.phone,
    email: row.email,
    notes: row.notes,
  };
}

export function toTenancyDto(row: TenancyRecord, participants: ParticipantRecord[]): TenancyDto {
  return {
    id: row.id,
    importBatchId: row.importBatchId,
    unitId: row.unitId,
    primaryTenantId: row.primaryTenantId,
    startDate: row.startDate,
    endDate: row.endDate,
    status: row.status,
    monthlyRentMinor: row.monthlyRentMinor,
    depositMinor: row.depositMinor,
    currency: row.currency,
    notes: row.notes,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
    participants: participants
      .filter((item) => item.tenancyId === row.id && item.archivedAt === null)
      .map(toParticipantDto),
  };
}

export function toDocumentDto(row: DocumentRecord): DocumentDto {
  return {
    id: row.id,
    propertyId: row.propertyId,
    unitId: row.unitId,
    docType: row.docType,
    title: row.title,
    fileName: row.fileName,
    mimeType: row.mimeType,
    fileSizeBytes: row.fileSizeBytes,
    sha256: row.sha256,
    storageStatus: row.storageStatus,
    expiresOn: row.expiresOn,
    notes: row.notes,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
  };
}
