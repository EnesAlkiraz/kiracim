import { z } from 'zod';
import { TR_VALIDATION_MESSAGES } from '../locales/tr.js';
import { CURRENCIES, isValidCalendarDate } from '../money.js';
import { queryFlagSchema } from './query-flag.js';

export const DEPOSIT_REFUND_STATUSES = [
  'held',
  'partially_refunded',
  'refunded',
  'forfeited',
] as const;
export type DepositRefundStatus = (typeof DEPOSIT_REFUND_STATUSES)[number];

export const LEASE_ATTACHMENT_KINDS = ['handover_protocol', 'photo', 'checklist'] as const;
export type LeaseAttachmentKind = (typeof LEASE_ATTACHMENT_KINDS)[number];

/** Her şart alanının kaydı: kullanıcı, sözleşme maddesi veya doğrulanmamış çıkarım. */
export const LEASE_FIELD_SOURCES = ['user_entered', 'contract_clause', 'extracted_unverified'] as const;
export type LeaseFieldSource = (typeof LEASE_FIELD_SOURCES)[number];

export const LEASE_SOURCED_FIELDS = [
  'startDate',
  'endDate',
  'monthlyRentMinor',
  'currency',
  'paymentDay',
  'depositMinor',
  'depositRefundStatus',
  'noticePeriodDays',
  'rentIncreaseSummary',
  'specialTerms',
] as const;
export type LeaseSourcedField = (typeof LEASE_SOURCED_FIELDS)[number];
export type LeaseFieldSources = Record<LeaseSourcedField, LeaseFieldSource>;

export const LEASE_LIFECYCLE_STATUSES = ['active', 'completed', 'renewed', 'early_terminated'] as const;
export type LeaseLifecycleStatus = (typeof LEASE_LIFECYCLE_STATUSES)[number];

/**
 * Sözleşme metninden şart önerisi kapalıdır.
 * Ayrı bir ADR kabul edilmeden ve KVKK onayı olmadan çıkarım yapılmaz.
 * Kapı açıldığında istek yine açık `kvkkConsent` gerektirir.
 */
export const LEASE_TERM_EXTRACTION_ENABLED = false;
export const LEASE_EXTRACTION_MONTHLY_QUOTA = 20;
export const LEASE_EXTRACTION_MAX_PAGES = 8;
export const LEASE_EXTRACTION_KVKK_POLICY_VERSION = 'kvkk-lease-extraction-v1';
export const LEASE_SUGGESTION_UNVERIFIED_LABEL = 'doğrulanmadı' as const;

export const LEASE_ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
] as const;

const calendarDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, { message: TR_VALIDATION_MESSAGES.INVALID_CALENDAR_DATE });

const optionalTrimmedText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max).nullable().optional(),
  );

const moneyMinor = z.number().int().min(0).max(1_000_000_000_000);
const paymentDay = z.number().int().min(1).max(31);
const noticePeriodDays = z.number().int().min(0).max(3650);

const fileNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((v) => !v.includes('/') && !v.includes('\\') && !v.includes('..'), {
    message: TR_VALIDATION_MESSAGES.INVALID_FILE_NAME,
  });

const fieldSourceSchema = z.enum(LEASE_FIELD_SOURCES);

export const leaseFieldSourcesSchema = z
  .object({
    startDate: fieldSourceSchema.optional(),
    endDate: fieldSourceSchema.optional(),
    monthlyRentMinor: fieldSourceSchema.optional(),
    currency: fieldSourceSchema.optional(),
    paymentDay: fieldSourceSchema.optional(),
    depositMinor: fieldSourceSchema.optional(),
    depositRefundStatus: fieldSourceSchema.optional(),
    noticePeriodDays: fieldSourceSchema.optional(),
    rentIncreaseSummary: fieldSourceSchema.optional(),
    specialTerms: fieldSourceSchema.optional(),
  })
  .strict();

export const createLeaseContractSchema = z
  .object({
    unitId: z.string().uuid(),
    tenancyId: z.string().uuid(),
    startDate: calendarDateSchema,
    endDate: calendarDateSchema.nullable().optional(),
    monthlyRentMinor: moneyMinor,
    currency: z.enum(CURRENCIES).default('TRY'),
    paymentDay,
    depositMinor: moneyMinor.default(0),
    depositRefundStatus: z.enum(DEPOSIT_REFUND_STATUSES).default('held'),
    noticePeriodDays,
    rentIncreaseSummary: optionalTrimmedText(2000),
    specialTerms: optionalTrimmedText(4000),
    fieldSources: leaseFieldSourcesSchema.optional(),
  })
  .strict()
  .refine((data) => !data.endDate || data.endDate >= data.startDate, {
    message: TR_VALIDATION_MESSAGES.END_DATE_BEFORE_START,
    path: ['endDate'],
  });

export const updateLeaseContractSchema = z
  .object({
    version: z.number().int().min(1),
    startDate: calendarDateSchema.optional(),
    endDate: calendarDateSchema.nullable().optional(),
    monthlyRentMinor: moneyMinor.optional(),
    currency: z.enum(CURRENCIES).optional(),
    paymentDay: paymentDay.optional(),
    depositMinor: moneyMinor.optional(),
    depositRefundStatus: z.enum(DEPOSIT_REFUND_STATUSES).optional(),
    noticePeriodDays: noticePeriodDays.optional(),
    rentIncreaseSummary: optionalTrimmedText(2000),
    specialTerms: optionalTrimmedText(4000),
    fieldSources: leaseFieldSourcesSchema.optional(),
  })
  .strict()
  .refine((data) => !data.startDate || data.endDate === undefined || !data.endDate || data.endDate >= data.startDate, {
    message: TR_VALIDATION_MESSAGES.END_DATE_BEFORE_START,
    path: ['endDate'],
  });

export const leaseContractIdParamsSchema = z
  .object({
    contractId: z.string().uuid(),
  })
  .strict();

export const leaseAttachmentParamsSchema = z
  .object({
    contractId: z.string().uuid(),
    attachmentId: z.string().uuid(),
  })
  .strict();

export const listLeaseContractsQuerySchema = z
  .object({
    unitId: z.string().uuid().optional(),
    tenancyId: z.string().uuid().optional(),
    includeArchived: queryFlagSchema,
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  })
  .strict();

export const createLeaseAttachmentSchema = z
  .object({
    kind: z.enum(LEASE_ATTACHMENT_KINDS),
    title: z.string().trim().min(2).max(160),
    fileName: fileNameSchema,
    mimeType: z.enum(LEASE_ATTACHMENT_MIME_TYPES),
    fileSizeBytes: z
      .number()
      .int()
      .min(1)
      .max(20 * 1024 * 1024),
    notes: optionalTrimmedText(1000),
  })
  .strict()
  .superRefine((value, ctx) => {
    const isImage = value.mimeType.startsWith('image/');
    if (value.kind === 'photo' && !isImage) {
      ctx.addIssue({
        code: 'custom',
        path: ['mimeType'],
        message: 'Fotoğraf eki görüntü dosyası olmalıdır.',
      });
    }
    if (value.kind === 'checklist' && value.mimeType !== 'text/plain' && value.mimeType !== 'application/pdf') {
      ctx.addIssue({
        code: 'custom',
        path: ['mimeType'],
        message: 'Kontrol listesi PDF veya düz metin olmalıdır.',
      });
    }
  });

export const completeLeaseContractSchema = z
  .object({
    version: z.number().int().min(1),
    completedOn: calendarDateSchema,
  })
  .strict();

export const renewLeaseContractSchema = z
  .object({
    version: z.number().int().min(1),
    startDate: calendarDateSchema,
    endDate: calendarDateSchema.nullable().optional(),
    monthlyRentMinor: moneyMinor.optional(),
    currency: z.enum(CURRENCIES).optional(),
    paymentDay: paymentDay.optional(),
    depositMinor: moneyMinor.optional(),
    depositRefundStatus: z.enum(DEPOSIT_REFUND_STATUSES).optional(),
    noticePeriodDays: noticePeriodDays.optional(),
    rentIncreaseSummary: optionalTrimmedText(2000),
    specialTerms: optionalTrimmedText(4000),
    fieldSources: leaseFieldSourcesSchema.optional(),
  })
  .strict()
  .refine((data) => !data.endDate || data.endDate >= data.startDate, {
    message: TR_VALIDATION_MESSAGES.END_DATE_BEFORE_START,
    path: ['endDate'],
  });

export const earlyTerminateLeaseContractSchema = z
  .object({
    version: z.number().int().min(1),
    terminatedOn: calendarDateSchema,
    reason: optionalTrimmedText(1000),
  })
  .strict();

const pageNumbersSchema = z
  .array(z.number().int().min(1).max(2000))
  .min(1)
  .max(LEASE_EXTRACTION_MAX_PAGES)
  .refine((pages) => new Set(pages).size === pages.length, {
    message: 'Sayfa numaraları tekrar edemez.',
  });

export const requestLeaseTermSuggestionsSchema = z
  .object({
    fileId: z.string().uuid(),
    kvkkConsent: z.literal(true),
    pageNumbers: pageNumbersSchema,
  })
  .strict();

export const acceptLeaseTermSuggestionsSchema = z
  .object({
    version: z.number().int().min(1),
    fields: z
      .array(z.enum(LEASE_SOURCED_FIELDS))
      .min(1)
      .max(LEASE_SOURCED_FIELDS.length)
      .refine((fields) => new Set(fields).size === fields.length, {
        message: 'Aynı alan bir kez onaylanır.',
      }),
  })
  .strict();

export const leaseTermSuggestionParamsSchema = z
  .object({
    contractId: z.string().uuid(),
    suggestionId: z.string().uuid(),
  })
  .strict();

export type CreateLeaseContractInput = z.infer<typeof createLeaseContractSchema>;
export type UpdateLeaseContractInput = z.infer<typeof updateLeaseContractSchema>;
export type ListLeaseContractsQuery = z.infer<typeof listLeaseContractsQuerySchema>;
export type CreateLeaseAttachmentInput = z.infer<typeof createLeaseAttachmentSchema>;
export type CompleteLeaseContractInput = z.infer<typeof completeLeaseContractSchema>;
export type RenewLeaseContractInput = z.infer<typeof renewLeaseContractSchema>;
export type EarlyTerminateLeaseContractInput = z.infer<typeof earlyTerminateLeaseContractSchema>;
export type RequestLeaseTermSuggestionsInput = z.infer<typeof requestLeaseTermSuggestionsSchema>;
export type AcceptLeaseTermSuggestionsInput = z.infer<typeof acceptLeaseTermSuggestionsSchema>;
