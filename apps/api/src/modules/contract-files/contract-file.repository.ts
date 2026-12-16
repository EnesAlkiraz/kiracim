import type { ContractFileAuditAction } from '@kiracim/shared';
import type {
  ContractFileActor,
  ContractFileAuditEvent,
  ContractFileDeleteReason,
  ContractFileDestruction,
  ContractFileRecord,
  NewContractFile,
  PendingScanPatch,
} from './contract-file.types.js';

export class ContractFileVersionConflictError extends Error {
  constructor() {
    super('version_conflict');
    this.name = 'ContractFileVersionConflictError';
  }
}

export interface ContractFileRepository {
  insert(actor: ContractFileActor, input: NewContractFile): Promise<ContractFileRecord>;
  find(actor: ContractFileActor, fileId: string): Promise<ContractFileRecord | null>;
  findLatest(actor: ContractFileActor, versionGroupId: string): Promise<ContractFileRecord | null>;
  listVersions(actor: ContractFileActor, versionGroupId: string): Promise<ContractFileRecord[]>;
  markPendingScan(
    actor: ContractFileActor,
    fileId: string,
    patch: PendingScanPatch,
  ): Promise<ContractFileRecord | null>;
  markReady(actor: ContractFileActor, fileId: string): Promise<ContractFileRecord | null>;
  markRejected(
    actor: ContractFileActor,
    fileId: string,
    rejectionCode: string,
  ): Promise<ContractFileRecord | null>;
  recordAudit(
    actor: ContractFileActor,
    fileId: string,
    action: ContractFileAuditAction,
  ): Promise<void>;
  listAudit(actor: ContractFileActor, fileId: string): Promise<ContractFileAuditEvent[]>;
  deleteFile(
    actor: ContractFileActor,
    fileId: string,
    reason: ContractFileDeleteReason,
  ): Promise<ContractFileRecord | null>;
  deleteAccountFiles(actor: ContractFileActor): Promise<ContractFileRecord[]>;
  markFileObjectsPurged(accountId: string, fileId: string): Promise<void>;
  listDueDestructions(): Promise<ContractFileDestruction[]>;
  markLivePurged(destructionId: string): Promise<void>;
  markBackupPurged(destructionId: string): Promise<void>;
}
