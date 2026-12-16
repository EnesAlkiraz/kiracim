import { z } from 'zod';
import { TR_VALIDATION_MESSAGES } from '../locales/tr.js';
import { CURRENCIES, isValidCalendarDate } from '../money.js';
import { queryFlagSchema } from './query-flag.js';

export const TENANCY_STATUSES = ['active', 'ended', 'cancelled'] as const;
export type TenancyStatus = (typeof TENANCY_STATUSES)[number];

export const TENANCY_PARTICIPANT_ROLES = ['co_tenant', 'guarantor'] as const;
export type TenancyParticipantRole = (typeof TENANCY_PARTICIPANT_ROLES)[number];

const calendarDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, { message: TR_VALIDATION_MESSAGES.INVALID_CALENDAR_DATE });

const optionalTrimmedText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max).nullable().optional(),
  );

const optionalPhoneSchema = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z
    .string()
    .trim()
    .regex(/^\+?[0-9\s()-]{10,20}$/)
    .nullable()
    .optional(),
);

const optionalEmailSchema = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().email().max(254).toLowerCase().nullable().optional(),
);

export const tenancyParticipantInputSchema = z
  .object({
    tenantId: z.string().uuid().nullable().optional(),
    role: z.enum(TENANCY_PARTICIPANT_ROLES),
    fullName: z.string().trim().min(2).max(140),
    phone: optionalPhoneSchema,
    email: optionalEmailSchema,
    notes: optionalTrimmedText(500),
  })
  .strict();

export const createTenancySchema = z
  .object({
    unitId: z.string().uuid(),
    primaryTenantId: z.string().uuid(),
    startDate: calendarDateSchema,
    endDate: calendarDateSchema.nullable().optional(),
    monthlyRentMinor: z.number().int().min(0).max(1_000_000_000_000).default(0),
    depositMinor: z.number().int().min(0).max(1_000_000_000_000).default(0),
    currency: z.enum(CURRENCIES).default('TRY'),
    notes: optionalTrimmedText(1000),
    participants: z.array(tenancyParticipantInputSchema).max(10).optional().default([]),
  })
  .strict()
  .refine((data) => !data.endDate || data.endDate >= data.startDate, {
    message: TR_VALIDATION_MESSAGES.END_DATE_BEFORE_START,
    path: ['endDate'],
  });

export const updateTenancySchema = z
  .object({
    version: z.number().int().min(1),
    startDate: calendarDateSchema.optional(),
    endDate: calendarDateSchema.nullable().optional(),
    monthlyRentMinor: z.number().int().min(0).max(1_000_000_000_000).optional(),
    depositMinor: z.number().int().min(0).max(1_000_000_000_000).optional(),
    currency: z.enum(CURRENCIES).optional(),
    notes: optionalTrimmedText(1000),
    participants: z.array(tenancyParticipantInputSchema).max(10).optional(),
  })
  .strict()
  .refine((data) => !data.startDate || !data.endDate || data.endDate >= data.startDate, {
    message: TR_VALIDATION_MESSAGES.END_DATE_BEFORE_START,
    path: ['endDate'],
  });

export const endTenancySchema = z
  .object({
    version: z.number().int().min(1),
    endDate: calendarDateSchema,
    status: z.enum(['ended', 'cancelled']).default('ended'),
    notes: optionalTrimmedText(1000),
  })
  .strict();

export const tenancyIdParamsSchema = z
  .object({
    tenancyId: z.string().uuid(),
  })
  .strict();

export const listTenanciesQuerySchema = z
  .object({
    unitId: z.string().uuid().optional(),
    tenantId: z.string().uuid().optional(),
    propertyId: z.string().uuid().optional(),
    status: z.enum(TENANCY_STATUSES).optional(),
    includeArchived: queryFlagSchema,
    cursor: z.string().trim().max(512).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  })
  .strict();

export const csvImportSchema = z
  .object({
    sourceName: z.string().trim().min(1).max(120).default('portfoy-sablon.csv'),
    csvContent: z.string().min(1).max(524_288),
  })
  .strict();

export const importBatchIdParamsSchema = z
  .object({
    batchId: z.string().uuid(),
  })
  .strict();

export type TenancyParticipantInput = z.infer<typeof tenancyParticipantInputSchema>;
export type CreateTenancyInput = z.infer<typeof createTenancySchema>;
export type UpdateTenancyInput = z.infer<typeof updateTenancySchema>;
export type EndTenancyInput = z.infer<typeof endTenancySchema>;
export type ListTenanciesQuery = z.infer<typeof listTenanciesQuerySchema>;
export type CsvImportInput = z.infer<typeof csvImportSchema>;
