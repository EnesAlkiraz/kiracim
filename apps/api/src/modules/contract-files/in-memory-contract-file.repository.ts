/* eslint-disable @typescript-eslint/require-await -- bellek içi depo arayüzü sözü gereği async, G/Ç beklemez. */
import { randomUUID } from 'node:crypto';
import type { ContractFileAuditAction } from '@kiracim/shared';
import { ContractFileVersionConflictError, type ContractFileRepository } from './contract-file.repository.js';
import {
  contractFileBackupPurgeAfter,
  type ContractFileActor,
  type ContractFileAuditEvent,
  type ContractFileDeleteReason,
  type ContractFileDestruction,
  type ContractFileRecord,
  type NewContractFile,
  type PendingScanPatch,
} from './contract-file.types.js';

export class InMemoryContractFileRepository implements ContractFileRepository {
  private readonly rows: ContractFileRecord[] = [];
  private readonly audits: ContractFileAuditEvent[] = [];
  private readonly destructions: ContractFileDestruction[] = [];

  async insert(actor: ContractFileActor, input: NewContractFile): Promise<ContractFileRecord> {
    const id = randomUUID();
    const versionGroupId = input.versionGroupId ?? id;
    if (this.rows.some((row) => row.versionGroupId === versionGroupId && row.versionNumber === input.versionNumber)) {
      throw new ContractFileVersionConflictError();
    }
    const row: ContractFileRecord = {
      id,
      accountId: actor.accountId,
      objectKey: input.objectKey,
      sanitizedObjectKey: null,
      originalSha256: null,
      declaredSizeBytes: input.declaredSizeBytes,
      storedSizeBytes: null,
      status: 'pending_upload',
      rejectionCode: null,
      activeContentNeutralized: false,
      uploadExpiresAt: input.uploadExpiresAt,
      scanCompletedAt: null,
      createdAt: new Date().toISOString(),
      createdByUserId: actor.userId,
      documentKind: input.documentKind,
      captureSource: input.captureSource,
      versionGroupId,
      versionNumber: input.versionNumber,
      supersedesFileId: input.supersedesFileId,
      parentFileId: input.parentFileId,
    };
    this.rows.push(row);
    return row;
  }

  async find(actor: ContractFileActor, fileId: string): Promise<ContractFileRecord | null> {
    return this.rows.find((row) => row.id === fileId && row.accountId === actor.accountId) ?? null;
  }

  async findLatest(actor: ContractFileActor, versionGroupId: string): Promise<ContractFileRecord | null> {
    const versions = this.rows.filter(
      (row) => row.accountId === actor.accountId && row.versionGroupId === versionGroupId,
    );
    return versions.sort((a, b) => b.versionNumber - a.versionNumber)[0] ?? null;
  }

  async listVersions(actor: ContractFileActor, versionGroupId: string): Promise<ContractFileRecord[]> {
    return this.rows
      .filter((row) => row.accountId === actor.accountId && row.versionGroupId === versionGroupId)
      .sort((a, b) => a.versionNumber - b.versionNumber || a.createdAt.localeCompare(b.createdAt));
  }

  async markPendingScan(
    actor: ContractFileActor,
    fileId: string,
    patch: PendingScanPatch,
  ): Promise<ContractFileRecord | null> {
    const row = await this.find(actor, fileId);
    if (!row || row.status !== 'pending_upload' || row.originalSha256) return null;
    row.originalSha256 = patch.originalSha256;
    row.storedSizeBytes = patch.storedSizeBytes;
    row.sanitizedObjectKey = patch.sanitizedObjectKey;
    row.activeContentNeutralized = patch.activeContentNeutralized;
    row.status = 'pending_scan';
    return row;
  }

  async markReady(actor: ContractFileActor, fileId: string): Promise<ContractFileRecord | null> {
    const row = await this.find(actor, fileId);
    if (!row || row.status !== 'pending_scan') return null;
    row.status = 'ready';
    row.scanCompletedAt = new Date().toISOString();
    row.rejectionCode = null;
    return row;
  }

  async markRejected(
    actor: ContractFileActor,
    fileId: string,
    rejectionCode: string,
  ): Promise<ContractFileRecord | null> {
    const row = await this.find(actor, fileId);
    if (!row || (row.status !== 'pending_upload' && row.status !== 'pending_scan')) return null;
    row.status = 'rejected';
    row.rejectionCode = rejectionCode;
    row.scanCompletedAt = new Date().toISOString();
    return row;
  }

  async recordAudit(actor: ContractFileActor, fileId: string, action: ContractFileAuditAction): Promise<void> {
    this.audits.push({
      id: randomUUID(),
      accountId: actor.accountId,
      fileId,
      actorUserId: actor.userId,
      action,
      createdAt: new Date().toISOString(),
    });
  }

  async listAudit(actor: ContractFileActor, fileId: string): Promise<ContractFileAuditEvent[]> {
    return this.audits
      .filter((event) => event.accountId === actor.accountId && event.fileId === fileId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }

  async deleteFile(
    actor: ContractFileActor,
    fileId: string,
    reason: ContractFileDeleteReason,
  ): Promise<ContractFileRecord | null> {
    const index = this.rows.findIndex((row) => row.id === fileId && row.accountId === actor.accountId);
    if (index < 0) return null;
    const row = this.rows[index];
    if (!row) return null;
    this.rows.splice(index, 1);
    this.enqueue(row, reason);
    return { ...row };
  }

  async deleteAccountFiles(actor: ContractFileActor): Promise<ContractFileRecord[]> {
    const removed: ContractFileRecord[] = [];
    for (let index = this.rows.length - 1; index >= 0; index -= 1) {
      const row = this.rows[index];
      if (!row || row.accountId !== actor.accountId) continue;
      await this.recordAudit(actor, row.id, 'delete');
      this.rows.splice(index, 1);
      this.enqueue(row, 'account_deleted');
      removed.push({ ...row });
    }
    return removed;
  }

  async markFileObjectsPurged(accountId: string, fileId: string): Promise<void> {
    const now = new Date().toISOString();
    for (const item of this.destructions) {
      if (item.accountId === accountId && item.fileId === fileId && !item.livePurgedAt) {
        item.livePurgedAt = now;
      }
    }
  }

  async listDueDestructions(): Promise<ContractFileDestruction[]> {
    const now = Date.now();
    return this.destructions
      .filter(
        (item) =>
          !item.livePurgedAt || (!item.backupPurgedAt && Date.parse(item.backupPurgeAfter) <= now),
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(0, 100)
      .map((item) => ({ ...item }));
  }

  async markLivePurged(destructionId: string): Promise<void> {
    const item = this.destructions.find((row) => row.id === destructionId);
    if (item && !item.livePurgedAt) item.livePurgedAt = new Date().toISOString();
  }

  async markBackupPurged(destructionId: string): Promise<void> {
    const item = this.destructions.find((row) => row.id === destructionId);
    if (!item || item.backupPurgedAt) return;
    if (Date.parse(item.backupPurgeAfter) > Date.now()) return;
    item.backupPurgedAt = new Date().toISOString();
  }

  private enqueue(row: ContractFileRecord, reason: ContractFileDeleteReason): void {
    this.destructions.push({
      id: randomUUID(),
      accountId: row.accountId,
      fileId: row.id,
      objectKey: row.objectKey,
      sanitizedObjectKey: row.sanitizedObjectKey,
      reason,
      livePurgedAt: null,
      backupPurgeAfter: contractFileBackupPurgeAfter(),
      backupPurgedAt: null,
      createdAt: new Date().toISOString(),
    });
  }
}
