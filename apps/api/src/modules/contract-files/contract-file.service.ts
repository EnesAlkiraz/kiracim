import {
  CAMERA_DOCUMENT_SCAN_ENABLED,
  CONTRACT_FILE_ACTIONS,
  CONTRACT_FILE_MAX_BYTES,
  ERROR_CODES,
  type ContractFileAction,
  type ContractFileCaptureSource,
  type ContractFileDocumentKind,
  type CreateContractFileUploadInput,
} from '@kiracim/shared';
import type { AppConfig } from '../../config/env.js';
import { AppError } from '../../lib/app-error.js';
import { ContractFileVersionConflictError, type ContractFileRepository } from './contract-file.repository.js';
import {
  toContractFileAuditDto,
  toContractFileDto,
  type ContractFileActor,
  type ContractFileAuditDto,
  type ContractFileDto,
  type ContractFileRecord,
  type ContractFileRevisionDto,
} from './contract-file.types.js';
import type { ObjectStorage } from './object-storage.js';
import {
  hasActivePdfContent,
  hasPdfSignature,
  neutralizePdfCopy,
  sha256Hex,
  signatureMalwareScanner,
  withinSizeLimit,
  type MalwareScanner,
} from './pdf-guard.js';

const MSG = {
  notFound: 'Dosya bulunamadı.',
  missing: 'Yükleme tamamlanmadı veya dosya depoda yok.',
  size: 'Dosya boyutu 20 MB sınırını aşıyor veya bildirilen boyutla eşleşmiyor.',
  signature: 'Dosya PDF imzası taşımıyor.',
  malware: 'Zararlı yazılım taraması dosyayı reddetti.',
  pending: 'Dosya tarama bitene kadar beklemede.',
  rejected: 'Dosya doğrulamadan geçmedi.',
  expired: 'Yükleme bağlantısının süresi doldu.',
  tamper: 'Özet, depodaki orijinal dosyayla eşleşmiyor.',
  neutralize: 'PDF içindeki aktif içerik etkisizleştirilemedi.',
  camera: 'Kamera ile tarama kapalı.',
  parent: 'Zeyilname ve ek protokol yalnızca bir sözleşmeye bağlanır.',
  revisionKind: 'Revizyon aynı belge türünde olmalıdır.',
  notLatest: 'Yalnızca güncel sürümün üzerine revizyon eklenebilir.',
  versionRace: 'Bu sürüm grubuna eşzamanlı bir revizyon yazıldı.',
  deleteBlocked: 'Üzerine yeni sürüm eklenmiş belge silinemez.',
  parentMismatch: 'Revizyon bağlı olduğu sözleşmeyi değiştiremez.',
} as const;

export interface UploadIntentDto {
  fileId: string;
  status: 'pending_upload';
  upload: { url: string; expiresAt: string; method: 'PUT'; headers: { 'content-type': 'application/pdf' } };
}

export interface FileAccessDto {
  url: string;
  expiresAt: string;
  actions: typeof CONTRACT_FILE_ACTIONS;
}

export interface ContractFileRevisionListDto {
  fileId: string;
  versionGroupId: string;
  documentKind: ContractFileDocumentKind;
  versions: ContractFileRevisionDto[];
}

export interface DeletedContractFileDto {
  id: string;
  deleted: true;
}

interface Placement {
  documentKind: ContractFileDocumentKind;
  captureSource: ContractFileCaptureSource;
  versionGroupId: string | null;
  versionNumber: number;
  supersedesFileId: string | null;
  parentFileId: string | null;
}

function auditedAccess(action: ContractFileAction): 'view' | 'download' {
  return action === 'download' ? 'download' : 'view';
}

export class ContractFileService {
  constructor(
    private readonly repo: ContractFileRepository,
    private readonly storage: ObjectStorage,
    private readonly config: AppConfig,
    private readonly scanner: MalwareScanner = signatureMalwareScanner,
  ) {}

  async createUpload(actor: ContractFileActor, input: CreateContractFileUploadInput): Promise<UploadIntentDto> {
    if (input.declaredSizeBytes > CONTRACT_FILE_MAX_BYTES) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, MSG.size);
    }
    if (input.captureSource === 'camera_scan' && !CAMERA_DOCUMENT_SCAN_ENABLED) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, MSG.camera);
    }
    const placement = await this.resolvePlacement(actor, input);
    const objectKey = this.storage.createOpaqueKey();
    const upload = this.storage.createSignedUrl('PUT', objectKey, this.config.OBJECT_STORAGE_UPLOAD_TTL_SECONDS);
    let row: ContractFileRecord;
    try {
      row = await this.repo.insert(actor, {
        objectKey,
        declaredSizeBytes: input.declaredSizeBytes,
        uploadExpiresAt: upload.expiresAt,
        ...placement,
      });
    } catch (err) {
      if (err instanceof ContractFileVersionConflictError) {
        throw new AppError(ERROR_CODES.CONFLICT, 409, MSG.versionRace);
      }
      throw err;
    }
    if (placement.supersedesFileId) {
      await this.repo.recordAudit(actor, placement.supersedesFileId, 'update');
      await this.repo.recordAudit(actor, row.id, 'update');
    }
    return {
      fileId: row.id,
      status: 'pending_upload',
      upload: {
        url: upload.url,
        expiresAt: upload.expiresAt,
        method: 'PUT',
        headers: { 'content-type': 'application/pdf' },
      },
    };
  }

  async completeUpload(actor: ContractFileActor, fileId: string): Promise<ContractFileDto> {
    const row = await this.require(actor, fileId);
    if (row.status === 'ready') return toContractFileDto(row);
    if (row.status === 'rejected') throw new AppError(ERROR_CODES.CONFLICT, 409, MSG.rejected);
    if (row.status === 'pending_scan') return this.finishScan(actor, row);
    if (new Date(row.uploadExpiresAt).getTime() < Date.now()) {
      await this.repo.markRejected(actor, row.id, 'upload_expired');
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, MSG.expired);
    }

    const bytes = await this.storage.read(row.objectKey);
    if (!bytes) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, MSG.missing);
    if (!withinSizeLimit(bytes) || bytes.length !== row.declaredSizeBytes) {
      await this.repo.markRejected(actor, row.id, 'size');
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, MSG.size);
    }
    if (!hasPdfSignature(bytes)) {
      await this.repo.markRejected(actor, row.id, 'signature');
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, MSG.signature);
    }

    const digest = sha256Hex(bytes);
    let sanitizedObjectKey: string | null = null;
    const active = hasActivePdfContent(bytes);
    if (active) {
      const copy = neutralizePdfCopy(bytes);
      if (hasActivePdfContent(copy) || sha256Hex(copy) === digest) {
        await this.repo.markRejected(actor, row.id, 'active_content');
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, MSG.neutralize);
      }
      sanitizedObjectKey = this.storage.createOpaqueKey();
      await this.storage.writeNew(sanitizedObjectKey, copy);
      const original = await this.storage.read(row.objectKey);
      if (!original || sha256Hex(original) !== digest) {
        throw new AppError(ERROR_CODES.INTERNAL_ERROR, 500, MSG.tamper);
      }
    }

    const pending = await this.repo.markPendingScan(actor, row.id, {
      originalSha256: digest,
      storedSizeBytes: bytes.length,
      sanitizedObjectKey,
      activeContentNeutralized: active,
    });
    if (!pending) {
      const again = await this.require(actor, fileId);
      if (again.status === 'ready') return toContractFileDto(again);
      if (again.status === 'pending_scan') return this.finishScan(actor, again);
      throw new AppError(ERROR_CODES.CONFLICT, 409, MSG.rejected);
    }
    return this.finishScan(actor, pending);
  }

  async createAccess(
    actor: ContractFileActor,
    fileId: string,
    action: ContractFileAction = 'preview',
  ): Promise<FileAccessDto> {
    const row = await this.require(actor, fileId);
    if (row.status === 'pending_upload' || row.status === 'pending_scan') {
      throw new AppError(ERROR_CODES.CONFLICT, 409, MSG.pending);
    }
    if (row.status !== 'ready') throw new AppError(ERROR_CODES.CONFLICT, 409, MSG.rejected);
    const objectKey = row.activeContentNeutralized ? row.sanitizedObjectKey : row.objectKey;
    if (!objectKey) throw new AppError(ERROR_CODES.INTERNAL_ERROR, 500, MSG.notFound);
    await this.repo.recordAudit(actor, row.id, auditedAccess(action));
    const signed = this.storage.createSignedUrl(
      'GET',
      objectKey,
      this.config.OBJECT_STORAGE_DOWNLOAD_TTL_SECONDS,
    );
    return { url: signed.url, expiresAt: signed.expiresAt, actions: CONTRACT_FILE_ACTIONS };
  }

  async listRevisions(actor: ContractFileActor, fileId: string): Promise<ContractFileRevisionListDto> {
    const row = await this.require(actor, fileId);
    const versions = await this.repo.listVersions(actor, row.versionGroupId);
    return {
      fileId: row.id,
      versionGroupId: row.versionGroupId,
      documentKind: row.documentKind,
      versions: versions.map((version) => ({
        ...toContractFileDto(version),
        uploadedAt: version.createdAt,
      })),
    };
  }

  async listAudit(actor: ContractFileActor, fileId: string): Promise<ContractFileAuditDto[]> {
    const row = await this.repo.find(actor, fileId);
    const events = await this.repo.listAudit(actor, fileId);
    if (!row && events.length === 0) throw new AppError(ERROR_CODES.NOT_FOUND, 404, MSG.notFound);
    return events.map(toContractFileAuditDto);
  }

  async deleteFile(actor: ContractFileActor, fileId: string): Promise<DeletedContractFileDto> {
    const row = await this.require(actor, fileId);
    const latest = await this.repo.findLatest(actor, row.versionGroupId);
    if (!latest || latest.id !== row.id) {
      throw new AppError(ERROR_CODES.CONFLICT, 409, MSG.deleteBlocked);
    }
    await this.repo.recordAudit(actor, row.id, 'delete');
    const removed = await this.repo.deleteFile(actor, row.id, 'file_deleted');
    if (!removed) throw new AppError(ERROR_CODES.NOT_FOUND, 404, MSG.notFound);
    await this.purgeStored(removed);
    await this.repo.markFileObjectsPurged(actor.accountId, removed.id);
    return { id: removed.id, deleted: true };
  }

  /** Hesap silinmeden önce çağrılır: canlı nesneleri siler, yedek imhasını kuyruğa yazar. */
  async purgeAccountFiles(actor: ContractFileActor): Promise<{ deletedFiles: number }> {
    const removed = await this.repo.deleteAccountFiles(actor);
    for (const row of removed) {
      await this.purgeStored(row);
      await this.repo.markFileObjectsPurged(actor.accountId, row.id);
    }
    return { deletedFiles: removed.length };
  }

  /** Yedek döngüsü dolan kayıtları imha edilmiş sayar; canlıda kalmış nesneleri siler. */
  async enforceRetention(): Promise<{ processed: number }> {
    const due = await this.repo.listDueDestructions();
    for (const item of due) {
      if (!item.livePurgedAt) {
        await this.storage.delete(item.objectKey);
        if (item.sanitizedObjectKey) await this.storage.delete(item.sanitizedObjectKey);
        await this.repo.markLivePurged(item.id);
      }
      if (!item.backupPurgedAt && Date.parse(item.backupPurgeAfter) <= Date.now()) {
        await this.repo.markBackupPurged(item.id);
      }
    }
    return { processed: due.length };
  }

  private async resolvePlacement(actor: ContractFileActor, input: CreateContractFileUploadInput): Promise<Placement> {
    let parentFileId = input.parentFileId ?? null;
    if (input.documentKind === 'contract' && parentFileId) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, MSG.parent);
    }
    if (parentFileId) {
      const parent = await this.require(actor, parentFileId);
      if (parent.documentKind !== 'contract' || parent.status === 'rejected') {
        throw new AppError(ERROR_CODES.CONFLICT, 409, MSG.parent);
      }
    }

    if (!input.supersedesFileId) {
      return {
        documentKind: input.documentKind,
        captureSource: input.captureSource,
        versionGroupId: null,
        versionNumber: 1,
        supersedesFileId: null,
        parentFileId,
      };
    }

    const previous = await this.require(actor, input.supersedesFileId);
    if (previous.status === 'rejected' || previous.documentKind !== input.documentKind) {
      throw new AppError(ERROR_CODES.CONFLICT, 409, MSG.revisionKind);
    }
    if (input.versionGroupId && input.versionGroupId !== previous.versionGroupId) {
      throw new AppError(ERROR_CODES.CONFLICT, 409, MSG.versionRace);
    }
    if (input.parentFileId === undefined) {
      parentFileId = previous.parentFileId;
    } else if ((previous.parentFileId ?? null) !== input.parentFileId) {
      throw new AppError(ERROR_CODES.CONFLICT, 409, MSG.parentMismatch);
    }
    const latest = await this.repo.findLatest(actor, previous.versionGroupId);
    if (!latest || latest.id !== previous.id) {
      throw new AppError(ERROR_CODES.CONFLICT, 409, MSG.notLatest);
    }
    return {
      documentKind: input.documentKind,
      captureSource: input.captureSource,
      versionGroupId: previous.versionGroupId,
      versionNumber: previous.versionNumber + 1,
      supersedesFileId: previous.id,
      parentFileId,
    };
  }

  private async purgeStored(row: ContractFileRecord): Promise<void> {
    await this.storage.delete(row.objectKey);
    if (row.sanitizedObjectKey) await this.storage.delete(row.sanitizedObjectKey);
  }

  private async finishScan(actor: ContractFileActor, row: ContractFileRecord): Promise<ContractFileDto> {
    const bytes = await this.storage.read(row.objectKey);
    if (!bytes || !row.originalSha256 || sha256Hex(bytes) !== row.originalSha256) {
      await this.repo.markRejected(actor, row.id, 'tamper');
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, MSG.tamper);
    }
    const verdict = await this.scanner.scan(bytes);
    if (verdict === 'infected') {
      await this.repo.markRejected(actor, row.id, 'malware');
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, MSG.malware);
    }
    const ready = await this.repo.markReady(actor, row.id);
    return toContractFileDto(ready ?? (await this.require(actor, row.id)));
  }

  private async require(actor: ContractFileActor, fileId: string): Promise<ContractFileRecord> {
    const row = await this.repo.find(actor, fileId);
    if (!row) throw new AppError(ERROR_CODES.NOT_FOUND, 404, MSG.notFound);
    return row;
  }
}
