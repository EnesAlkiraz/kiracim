import type { ContractFileAuditAction, ContractFileCaptureSource, ContractFileDocumentKind, ContractFileStatus } from '@kiracim/shared';
import type { Pool } from 'pg';
import { withAccountContext } from '../../db/pool.js';
import { ContractFileVersionConflictError, type ContractFileRepository } from './contract-file.repository.js';
import type {
  ContractFileActor,
  ContractFileAuditEvent,
  ContractFileDeleteReason,
  ContractFileDestruction,
  ContractFileRecord,
  NewContractFile,
  PendingScanPatch,
} from './contract-file.types.js';

interface ContractFileRow {
  id: string;
  object_key: string;
  sanitized_object_key: string | null;
  original_sha256: string | null;
  declared_size_bytes: number;
  stored_size_bytes: number | null;
  status: ContractFileStatus;
  rejection_code: string | null;
  active_content_neutralized: boolean;
  upload_expires_at: Date | string;
  scan_completed_at: Date | string | null;
  created_at: Date | string;
  created_by_user_id: string | null;
  document_kind: ContractFileDocumentKind;
  capture_source: ContractFileCaptureSource;
  version_group_id: string;
  version_number: number;
  supersedes_file_id: string | null;
  parent_file_id: string | null;
}

interface AuditRow {
  id: string;
  file_id: string;
  actor_user_id: string | null;
  action: ContractFileAuditAction;
  created_at: Date | string;
}

interface DestructionRow {
  id: string;
  account_id: string;
  file_id: string;
  object_key: string;
  sanitized_object_key: string | null;
  reason: ContractFileDeleteReason;
  live_purged_at: Date | string | null;
  backup_purge_after: Date | string;
  backup_purged_at: Date | string | null;
  created_at: Date | string;
}

const SELECT_LIST = `id::text, object_key, sanitized_object_key, original_sha256,
  declared_size_bytes, stored_size_bytes, status, rejection_code, active_content_neutralized,
  upload_expires_at, scan_completed_at, created_at, created_by_user_id::text,
  document_kind, capture_source, version_group_id::text, version_number,
  supersedes_file_id::text, parent_file_id::text`;

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === '23505';
}

function mapRow(accountId: string, row: ContractFileRow): ContractFileRecord {
  return {
    id: row.id,
    accountId,
    objectKey: row.object_key,
    sanitizedObjectKey: row.sanitized_object_key,
    originalSha256: row.original_sha256,
    declaredSizeBytes: Number(row.declared_size_bytes),
    storedSizeBytes: row.stored_size_bytes === null ? null : Number(row.stored_size_bytes),
    status: row.status,
    rejectionCode: row.rejection_code,
    activeContentNeutralized: row.active_content_neutralized,
    uploadExpiresAt: iso(row.upload_expires_at),
    scanCompletedAt: row.scan_completed_at ? iso(row.scan_completed_at) : null,
    createdAt: iso(row.created_at),
    createdByUserId: row.created_by_user_id,
    documentKind: row.document_kind,
    captureSource: row.capture_source,
    versionGroupId: row.version_group_id,
    versionNumber: Number(row.version_number),
    supersedesFileId: row.supersedes_file_id,
    parentFileId: row.parent_file_id,
  };
}

function mapAudit(accountId: string, row: AuditRow): ContractFileAuditEvent {
  return {
    id: row.id,
    accountId,
    fileId: row.file_id,
    actorUserId: row.actor_user_id,
    action: row.action,
    createdAt: iso(row.created_at),
  };
}

function mapDestruction(row: DestructionRow): ContractFileDestruction {
  return {
    id: row.id,
    accountId: row.account_id,
    fileId: row.file_id,
    objectKey: row.object_key,
    sanitizedObjectKey: row.sanitized_object_key,
    reason: row.reason,
    livePurgedAt: row.live_purged_at ? iso(row.live_purged_at) : null,
    backupPurgeAfter: iso(row.backup_purge_after),
    backupPurgedAt: row.backup_purged_at ? iso(row.backup_purged_at) : null,
    createdAt: iso(row.created_at),
  };
}

export class PgContractFileRepository implements ContractFileRepository {
  constructor(private readonly pool: Pool) {}

  async insert(actor: ContractFileActor, input: NewContractFile): Promise<ContractFileRecord> {
    try {
      return await withAccountContext(this.pool, actor.accountId, async (client) => {
        const result = await client.query<ContractFileRow>(
          `INSERT INTO contract_files (
             account_id, created_by_user_id, object_key, declared_size_bytes, content_type,
             upload_expires_at, document_kind, capture_source, version_group_id, version_number,
             supersedes_file_id, parent_file_id
           ) VALUES ($1, $2, $3, $4, 'application/pdf', $5, $6, $7, $8, $9, $10, $11)
           RETURNING ${SELECT_LIST}`,
          [
            actor.accountId,
            actor.userId,
            input.objectKey,
            input.declaredSizeBytes,
            input.uploadExpiresAt,
            input.documentKind,
            input.captureSource,
            input.versionGroupId,
            input.versionNumber,
            input.supersedesFileId,
            input.parentFileId,
          ],
        );
        const row = result.rows[0];
        if (!row) throw new Error('Sözleşme dosyası kaydı yazılamadı.');
        return mapRow(actor.accountId, row);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ContractFileVersionConflictError();
      throw err;
    }
  }

  async find(actor: ContractFileActor, fileId: string): Promise<ContractFileRecord | null> {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const result = await client.query<ContractFileRow>(
        `SELECT ${SELECT_LIST} FROM contract_files WHERE id = $1 AND account_id = $2`,
        [fileId, actor.accountId],
      );
      const row = result.rows[0];
      return row ? mapRow(actor.accountId, row) : null;
    });
  }

  async findLatest(actor: ContractFileActor, versionGroupId: string): Promise<ContractFileRecord | null> {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const result = await client.query<ContractFileRow>(
        `SELECT ${SELECT_LIST}
         FROM contract_files
         WHERE account_id = $1 AND version_group_id = $2
         ORDER BY version_number DESC
         LIMIT 1`,
        [actor.accountId, versionGroupId],
      );
      const row = result.rows[0];
      return row ? mapRow(actor.accountId, row) : null;
    });
  }

  async listVersions(actor: ContractFileActor, versionGroupId: string): Promise<ContractFileRecord[]> {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const result = await client.query<ContractFileRow>(
        `SELECT ${SELECT_LIST}
         FROM contract_files
         WHERE account_id = $1 AND version_group_id = $2
         ORDER BY version_number ASC, created_at ASC`,
        [actor.accountId, versionGroupId],
      );
      return result.rows.map((row) => mapRow(actor.accountId, row));
    });
  }

  async markPendingScan(
    actor: ContractFileActor,
    fileId: string,
    patch: PendingScanPatch,
  ): Promise<ContractFileRecord | null> {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const result = await client.query<ContractFileRow>(
        `UPDATE contract_files
         SET original_sha256 = $3,
             stored_size_bytes = $4,
             sanitized_object_key = $5,
             active_content_neutralized = $6,
             status = 'pending_scan',
             updated_at = now()
         WHERE id = $1 AND account_id = $2 AND status = 'pending_upload' AND original_sha256 IS NULL
         RETURNING ${SELECT_LIST}`,
        [
          fileId,
          actor.accountId,
          patch.originalSha256,
          patch.storedSizeBytes,
          patch.sanitizedObjectKey,
          patch.activeContentNeutralized,
        ],
      );
      const row = result.rows[0];
      return row ? mapRow(actor.accountId, row) : null;
    });
  }

  async markReady(actor: ContractFileActor, fileId: string): Promise<ContractFileRecord | null> {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const result = await client.query<ContractFileRow>(
        `UPDATE contract_files
         SET status = 'ready', rejection_code = NULL, scan_completed_at = now(), updated_at = now()
         WHERE id = $1 AND account_id = $2 AND status = 'pending_scan'
         RETURNING ${SELECT_LIST}`,
        [fileId, actor.accountId],
      );
      const row = result.rows[0];
      return row ? mapRow(actor.accountId, row) : null;
    });
  }

  async markRejected(
    actor: ContractFileActor,
    fileId: string,
    rejectionCode: string,
  ): Promise<ContractFileRecord | null> {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const result = await client.query<ContractFileRow>(
        `UPDATE contract_files
         SET status = 'rejected', rejection_code = $3, scan_completed_at = now(), updated_at = now()
         WHERE id = $1 AND account_id = $2 AND status IN ('pending_upload', 'pending_scan')
         RETURNING ${SELECT_LIST}`,
        [fileId, actor.accountId, rejectionCode],
      );
      const row = result.rows[0];
      return row ? mapRow(actor.accountId, row) : null;
    });
  }

  async recordAudit(actor: ContractFileActor, fileId: string, action: ContractFileAuditAction): Promise<void> {
    await withAccountContext(this.pool, actor.accountId, async (client) => {
      await client.query(
        `INSERT INTO contract_file_audit_events (account_id, file_id, actor_user_id, action)
         VALUES ($1, $2, $3, $4)`,
        [actor.accountId, fileId, actor.userId, action],
      );
    });
  }

  async listAudit(actor: ContractFileActor, fileId: string): Promise<ContractFileAuditEvent[]> {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const result = await client.query<AuditRow>(
        `SELECT id::text, file_id::text, actor_user_id::text, action, created_at
         FROM contract_file_audit_events
         WHERE account_id = $1 AND file_id = $2
         ORDER BY created_at ASC, id ASC`,
        [actor.accountId, fileId],
      );
      return result.rows.map((row) => mapAudit(actor.accountId, row));
    });
  }

  async deleteFile(
    actor: ContractFileActor,
    fileId: string,
    reason: ContractFileDeleteReason,
  ): Promise<ContractFileRecord | null> {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      await client.query(`SELECT set_config('app.contract_file_delete_reason', $1, true)`, [reason]);
      const result = await client.query<ContractFileRow>(
        `DELETE FROM contract_files WHERE id = $1 AND account_id = $2 RETURNING ${SELECT_LIST}`,
        [fileId, actor.accountId],
      );
      const row = result.rows[0];
      return row ? mapRow(actor.accountId, row) : null;
    });
  }

  async deleteAccountFiles(actor: ContractFileActor): Promise<ContractFileRecord[]> {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      await client.query(
        `INSERT INTO contract_file_audit_events (account_id, file_id, actor_user_id, action)
         SELECT account_id, id, $2, 'delete'
         FROM contract_files
         WHERE account_id = $1`,
        [actor.accountId, actor.userId],
      );
      await client.query(`SELECT set_config('app.contract_file_delete_reason', 'account_deleted', true)`);
      const result = await client.query<ContractFileRow>(
        `DELETE FROM contract_files WHERE account_id = $1 RETURNING ${SELECT_LIST}`,
        [actor.accountId],
      );
      return result.rows.map((row) => mapRow(actor.accountId, row));
    });
  }

  async markFileObjectsPurged(accountId: string, fileId: string): Promise<void> {
    await this.pool.query(
      `UPDATE contract_file_destructions
       SET live_purged_at = now()
       WHERE account_id = $1 AND file_id = $2 AND live_purged_at IS NULL`,
      [accountId, fileId],
    );
  }

  async listDueDestructions(): Promise<ContractFileDestruction[]> {
    const result = await this.pool.query<DestructionRow>(
      `SELECT id::text, account_id::text, file_id::text, object_key, sanitized_object_key, reason,
              live_purged_at, backup_purge_after, backup_purged_at, created_at
       FROM contract_file_destructions
       WHERE live_purged_at IS NULL
          OR (backup_purge_after <= now() AND backup_purged_at IS NULL)
       ORDER BY created_at ASC
       LIMIT 100`,
    );
    return result.rows.map(mapDestruction);
  }

  async markLivePurged(destructionId: string): Promise<void> {
    await this.pool.query(
      `UPDATE contract_file_destructions
       SET live_purged_at = now()
       WHERE id = $1 AND live_purged_at IS NULL`,
      [destructionId],
    );
  }

  async markBackupPurged(destructionId: string): Promise<void> {
    await this.pool.query(
      `UPDATE contract_file_destructions
       SET backup_purged_at = now()
       WHERE id = $1 AND backup_purged_at IS NULL AND backup_purge_after <= now()`,
      [destructionId],
    );
  }
}
