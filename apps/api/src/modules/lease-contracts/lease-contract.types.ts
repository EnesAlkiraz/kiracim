import type {
  CurrencyCode,
  DepositRefundStatus,
  LeaseAttachmentKind,
  LeaseFieldSources,
  LeaseLifecycleStatus,
  LeaseSourcedField,
} from '@kiracim/shared';
import { LEASE_SUGGESTION_UNVERIFIED_LABEL } from '@kiracim/shared';

export interface Actor {
  accountId: string;
  userId: string;
  correlationId: string;
}

export interface LeaseContractRecord {
  id: string;
  accountId: string;
  unitId: string;
  tenancyId: string;
  startDate: string;
  endDate: string | null;
  monthlyRentMinor: number;
  currency: CurrencyCode;
  paymentDay: number;
  depositMinor: number;
  depositRefundStatus: DepositRefundStatus;
  noticePeriodDays: number;
  rentIncreaseSummary: string | null;
  specialTerms: string | null;
  fieldSources: LeaseFieldSources;
  lifecycleStatus: LeaseLifecycleStatus;
  predecessorContractId: string | null;
  successorContractId: string | null;
  completedOn: string | null;
  terminatedOn: string | null;
  terminationReason: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface LeaseAttachmentRecord {
  id: string;
  accountId: string;
  contractId: string;
  kind: LeaseAttachmentKind;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  notes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export type LeaseContractDto = Omit<LeaseContractRecord, 'accountId'>;
export type LeaseAttachmentDto = Omit<LeaseAttachmentRecord, 'accountId'>;

export function toLeaseContractDto(row: LeaseContractRecord): LeaseContractDto {
  return {
    id: row.id,
    unitId: row.unitId,
    tenancyId: row.tenancyId,
    startDate: row.startDate,
    endDate: row.endDate,
    monthlyRentMinor: row.monthlyRentMinor,
    currency: row.currency,
    paymentDay: row.paymentDay,
    depositMinor: row.depositMinor,
    depositRefundStatus: row.depositRefundStatus,
    noticePeriodDays: row.noticePeriodDays,
    rentIncreaseSummary: row.rentIncreaseSummary,
    specialTerms: row.specialTerms,
    fieldSources: row.fieldSources,
    lifecycleStatus: row.lifecycleStatus,
    predecessorContractId: row.predecessorContractId,
    successorContractId: row.successorContractId,
    completedOn: row.completedOn,
    terminatedOn: row.terminatedOn,
    terminationReason: row.terminationReason,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
  };
}

export interface LeaseTermSuggestionItem {
  field: LeaseSourcedField;
  value: string | number | null;
  source: 'extracted_unverified';
  verified: false;
  verificationLabel: typeof LEASE_SUGGESTION_UNVERIFIED_LABEL;
}

export interface LeaseTermSuggestionBatchDto {
  id: string;
  contractId: string;
  fileId: string;
  fileSha256: string;
  pageNumbers: number[];
  cached: boolean;
  items: LeaseTermSuggestionItem[];
}

export function toLeaseAttachmentDto(row: LeaseAttachmentRecord): LeaseAttachmentDto {
  return {
    id: row.id,
    contractId: row.contractId,
    kind: row.kind,
    title: row.title,
    fileName: row.fileName,
    mimeType: row.mimeType,
    fileSizeBytes: row.fileSizeBytes,
    notes: row.notes,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
  };
}
