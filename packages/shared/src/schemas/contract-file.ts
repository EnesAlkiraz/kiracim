import { z } from 'zod';

/** Karar: sözleşme PDF'i en fazla 20 MB. */
export const CONTRACT_FILE_MAX_BYTES = 20 * 1024 * 1024;

export const CONTRACT_FILE_CONTENT_TYPE = 'application/pdf' as const;

export const CONTRACT_FILE_STATUSES = [
  'pending_upload',
  'pending_scan',
  'ready',
  'rejected',
] as const;
export type ContractFileStatus = (typeof CONTRACT_FILE_STATUSES)[number];

export const CONTRACT_FILE_ACTIONS = ['download', 'share', 'preview'] as const;
export type ContractFileAction = (typeof CONTRACT_FILE_ACTIONS)[number];

/** Sözleşme, zeyilname ve ek protokol ayrı belge türleridir. */
export const CONTRACT_FILE_DOCUMENT_KINDS = ['contract', 'amendment', 'supplementary_protocol'] as const;
export type ContractFileDocumentKind = (typeof CONTRACT_FILE_DOCUMENT_KINDS)[number];

export const CONTRACT_FILE_CAPTURE_SOURCES = ['direct_upload', 'camera_scan'] as const;
export type ContractFileCaptureSource = (typeof CONTRACT_FILE_CAPTURE_SOURCES)[number];

/**
 * ADR-006 — Kamera ile belge tarama (isteğe bağlı).
 * Karar: özellik açıktır. Ham kamera karesi API'ye alınmaz; istemci taramayı PDF üretir
 * ve mevcut imzalı yükleme hattını `captureSource: "camera_scan"` ile kullanır.
 * Doğrulama doğrudan yükleme ile aynıdır. Kapatmak için bu sabit false yapılır.
 */
export const CAMERA_DOCUMENT_SCAN_ENABLED = true;

/** Denetim kaydı eylemleri: görüntüleme, indirme, değiştirme, silme. */
export const CONTRACT_FILE_AUDIT_ACTIONS = ['view', 'download', 'update', 'delete'] as const;
export type ContractFileAuditAction = (typeof CONTRACT_FILE_AUDIT_ACTIONS)[number];

/**
 * Saklama ve imha.
 * Canlı nesneler dosya veya hesap silinince silinir.
 * Yedek kopyalar bu gün dolunca imha edilir; metadata hesapla birlikte düşer.
 */
export const CONTRACT_FILE_BACKUP_RETENTION_DAYS = 30;

export const CONTRACT_FILE_RETENTION_POLICY = {
  liveObjects: 'delete_on_file_or_account_deletion',
  backupCycleDays: CONTRACT_FILE_BACKUP_RETENTION_DAYS,
  accountDeletion: 'cascade_metadata_and_queue_object_destruction',
} as const;

export const createContractFileUploadSchema = z
  .object({
    declaredSizeBytes: z.number().int().min(1).max(CONTRACT_FILE_MAX_BYTES),
    contentType: z.literal(CONTRACT_FILE_CONTENT_TYPE),
    documentKind: z.enum(CONTRACT_FILE_DOCUMENT_KINDS).default('contract'),
    captureSource: z.enum(CONTRACT_FILE_CAPTURE_SOURCES).default('direct_upload'),
    versionGroupId: z.string().uuid().optional(),
    supersedesFileId: z.string().uuid().optional(),
    parentFileId: z.string().uuid().optional(),
  })
  .strict()
  .refine((value) => value.captureSource !== 'camera_scan' || CAMERA_DOCUMENT_SCAN_ENABLED, {
    message: 'Kamera ile tarama kapalı.',
    path: ['captureSource'],
  })
  .refine((value) => value.documentKind !== 'contract' || !value.parentFileId, {
    message: 'Sözleşme başka bir belgeye bağlanamaz.',
    path: ['parentFileId'],
  })
  .refine((value) => !value.versionGroupId || Boolean(value.supersedesFileId), {
    message: 'Sürüm grubu yalnızca revizyon ile gönderilir.',
    path: ['versionGroupId'],
  });

export const contractFileIdParamsSchema = z
  .object({
    fileId: z.string().uuid(),
  })
  .strict();

export const contractFileAccessQuerySchema = z
  .object({
    action: z.enum(CONTRACT_FILE_ACTIONS).default('preview'),
  })
  .strict();

export type CreateContractFileUploadInput = z.infer<typeof createContractFileUploadSchema>;
export type ContractFileAccessQuery = z.infer<typeof contractFileAccessQuerySchema>;
