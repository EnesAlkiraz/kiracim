import {
  CONTRACT_FILE_BACKUP_RETENTION_DAYS,
  type ContractFileAuditAction,
  type ContractFileCaptureSource,
  type ContractFileDocumentKind,
  type ContractFileStatus,
} from '@kiracim/shared';

export interface ContractFileActor {
  accountId: string;
  userId: string;
}

export type ContractFileDeleteReason = 'file_deleted' | 'account_deleted';

export interface ContractFileRecord {
  id: string;
  accountId: string;
  objectKey: string;
  sanitizedObjectKey: string | null;
  originalSha256: string | null;
  declaredSizeBytes: number;
  storedSizeBytes: number | null;
  status: ContractFileStatus;
  rejectionCode: string | null;
  activeContentNeutralized: boolean;
  uploadExpiresAt: string;
  scanCompletedAt: string | null;
  createdAt: string;
  createdByUserId: string | null;
  documentKind: ContractFileDocumentKind;
  captureSource: ContractFileCaptureSource;
  versionGroupId: string;
  versionNumber: number;
  supersedesFileId: string | null;
  parentFileId: string | null;
}

export interface ContractFileDto {
  id: string;
  status: ContractFileStatus;
  declaredSizeBytes: number;
  storedSizeBytes: number | null;
  originalSha256: string | null;
  activeContentNeutralized: boolean;
  rejectionCode: string | null;
  createdAt: string;
  documentKind: ContractFileDocumentKind;
  captureSource: ContractFileCaptureSource;
  versionGroupId: string;
  versionNumber: number;
  supersedesFileId: string | null;
  parentFileId: string | null;
  uploadedByUserId: string | null;
}

export interface ContractFileRevisionDto extends ContractFileDto {
  uploadedAt: string;
}

export interface ContractFileAuditEvent {
  id: string;
  accountId: string;
  fileId: string;
  actorUserId: string | null;
  action: ContractFileAuditAction;
  createdAt: string;
}

export interface ContractFileAuditDto {
  id: string;
  fileId: string;
  actorUserId: string | null;
  action: ContractFileAuditAction;
  createdAt: string;
}

export interface ContractFileDestruction {
  id: string;
  accountId: string;
  fileId: string;
  objectKey: string;
  sanitizedObjectKey: string | null;
  reason: ContractFileDeleteReason;
  livePurgedAt: string | null;
  backupPurgeAfter: string;
  backupPurgedAt: string | null;
  createdAt: string;
}

export interface NewContractFile {
  objectKey: string;
  declaredSizeBytes: number;
  uploadExpiresAt: string;
  documentKind: ContractFileDocumentKind;
  captureSource: ContractFileCaptureSource;
  versionGroupId: string | null;
  versionNumber: number;
  supersedesFileId: string | null;
  parentFileId: string | null;
}

export interface PendingScanPatch {
  originalSha256: string;
  storedSizeBytes: number;
  sanitizedObjectKey: string | null;
  activeContentNeutralized: boolean;
}

export function contractFileBackupPurgeAfter(from: Date = new Date()): string {
  const next = new Date(from.getTime());
  next.setUTCDate(next.getUTCDate() + CONTRACT_FILE_BACKUP_RETENTION_DAYS);
  return next.toISOString();
}

export function toContractFileDto(row: ContractFileRecord): ContractFileDto {
  return {
    id: row.id,
    status: row.status,
    declaredSizeBytes: row.declaredSizeBytes,
    storedSizeBytes: row.storedSizeBytes,
    originalSha256: row.originalSha256,
    activeContentNeutralized: row.activeContentNeutralized,
    rejectionCode: row.rejectionCode,
    createdAt: row.createdAt,
    documentKind: row.documentKind,
    captureSource: row.captureSource,
    versionGroupId: row.versionGroupId,
    versionNumber: row.versionNumber,
    supersedesFileId: row.supersedesFileId,
    parentFileId: row.parentFileId,
    uploadedByUserId: row.createdByUserId,
  };
}

export function toContractFileAuditDto(event: ContractFileAuditEvent): ContractFileAuditDto {
  return {
    id: event.id,
    fileId: event.fileId,
    actorUserId: event.actorUserId,
    action: event.action,
    createdAt: event.createdAt,
  };
}
