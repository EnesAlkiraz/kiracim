import { z } from 'zod';
import { isValidCalendarDate } from '../money.js';
import { TR_VALIDATION_MESSAGES } from '../locales/tr.js';
import { queryFlagSchema } from './query-flag.js';

export const PROPERTY_TYPES = ['residential', 'commercial', 'mixed'] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const UNIT_OCCUPANCY_STATUSES = ['vacant', 'occupied'] as const;
export type UnitOccupancyStatus = (typeof UNIT_OCCUPANCY_STATUSES)[number];

export const PROPERTY_DOCUMENT_TYPES = ['deed', 'dask', 'dues', 'other'] as const;
export type PropertyDocumentType = (typeof PROPERTY_DOCUMENT_TYPES)[number];

export const ALLOWED_PROPERTY_DOC_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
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

export const createPropertySchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    addressLine: z.string().trim().min(5).max(300),
    city: z.string().trim().min(2).max(80),
    district: z.string().trim().min(2).max(80),
    propertyType: z.enum(PROPERTY_TYPES),
    builtYear: z.number().int().min(1850).max(2100).nullable().optional(),
    grossAreaSqm: z.number().positive().max(1_000_000).nullable().optional(),
    netAreaSqm: z.number().positive().max(1_000_000).nullable().optional(),
    description: optionalTrimmedText(1000),
  })
  .strict()
  .refine(
    (data) =>
      data.netAreaSqm === undefined ||
      data.netAreaSqm === null ||
      data.grossAreaSqm === undefined ||
      data.grossAreaSqm === null ||
      data.netAreaSqm <= data.grossAreaSqm,
    {
      message: TR_VALIDATION_MESSAGES.NET_EXCEEDS_GROSS,
      path: ['netAreaSqm'],
    },
  );

export const updatePropertySchema = z
  .object({
    version: z.number().int().min(1),
    name: z.string().trim().min(2).max(120).optional(),
    addressLine: z.string().trim().min(5).max(300).optional(),
    city: z.string().trim().min(2).max(80).optional(),
    district: z.string().trim().min(2).max(80).optional(),
    propertyType: z.enum(PROPERTY_TYPES).optional(),
    builtYear: z.number().int().min(1850).max(2100).nullable().optional(),
    grossAreaSqm: z.number().positive().max(1_000_000).nullable().optional(),
    netAreaSqm: z.number().positive().max(1_000_000).nullable().optional(),
    description: optionalTrimmedText(1000),
  })
  .strict()
  .refine(
    (data) =>
      data.netAreaSqm === undefined ||
      data.netAreaSqm === null ||
      data.grossAreaSqm === undefined ||
      data.grossAreaSqm === null ||
      data.netAreaSqm <= data.grossAreaSqm,
    {
      message: TR_VALIDATION_MESSAGES.NET_EXCEEDS_GROSS,
      path: ['netAreaSqm'],
    },
  );

export const versionedActionSchema = z
  .object({
    version: z.number().int().min(1),
  })
  .strict();

export const propertyIdParamsSchema = z
  .object({
    propertyId: z.string().uuid(),
  })
  .strict();

export const unitIdParamsSchema = z
  .object({
    unitId: z.string().uuid(),
  })
  .strict();

export const propertyDocumentParamsSchema = z
  .object({
    propertyId: z.string().uuid(),
    documentId: z.string().uuid(),
  })
  .strict();

export const listPropertiesQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    city: z.string().trim().max(80).optional(),
    propertyType: z.enum(PROPERTY_TYPES).optional(),
    includeArchived: queryFlagSchema,
    sortBy: z.enum(['createdAt', 'name', 'city']).optional().default('createdAt'),
    sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
    cursor: z.string().trim().max(512).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  })
  .strict();

export const createUnitSchema = z
  .object({
    unitNumber: z.string().trim().min(1).max(40),
    floor: optionalTrimmedText(40),
    roomLayout: optionalTrimmedText(40),
    areaSqm: z.number().positive().max(1_000_000).nullable().optional(),
    occupancyStatus: z.enum(UNIT_OCCUPANCY_STATUSES).optional().default('vacant'),
    notes: optionalTrimmedText(1000),
  })
  .strict();

export const updateUnitSchema = z
  .object({
    version: z.number().int().min(1),
    unitNumber: z.string().trim().min(1).max(40).optional(),
    floor: optionalTrimmedText(40),
    roomLayout: optionalTrimmedText(40),
    areaSqm: z.number().positive().max(1_000_000).nullable().optional(),
    occupancyStatus: z.enum(UNIT_OCCUPANCY_STATUSES).optional(),
    notes: optionalTrimmedText(1000),
  })
  .strict();

export const listUnitsQuerySchema = z
  .object({
    propertyId: z.string().uuid().optional(),
    occupancyStatus: z.enum(UNIT_OCCUPANCY_STATUSES).optional(),
    q: z.string().trim().max(120).optional(),
    includeArchived: queryFlagSchema,
    sortBy: z.enum(['createdAt', 'unitNumber']).optional().default('createdAt'),
    sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
    cursor: z.string().trim().max(512).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  })
  .strict();

export const createPropertyDocumentSchema = z
  .object({
    unitId: z.string().uuid().nullable().optional(),
    docType: z.enum(PROPERTY_DOCUMENT_TYPES),
    title: z.string().trim().min(2).max(160),
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .refine((v) => !v.includes('/') && !v.includes('\\') && !v.includes('..'), {
        message: TR_VALIDATION_MESSAGES.INVALID_FILE_NAME,
      }),
    mimeType: z.enum(ALLOWED_PROPERTY_DOC_MIME_TYPES),
    fileSizeBytes: z
      .number()
      .int()
      .min(1)
      .max(25 * 1024 * 1024),
    sha256: z
      .string()
      .trim()
      .regex(/^[a-fA-F0-9]{64}$/)
      .nullable()
      .optional(),
    expiresOn: calendarDateSchema.nullable().optional(),
    notes: optionalTrimmedText(1000),
  })
  .strict();

export type CreatePropertyInput = z.infer<typeof createPropertySchema>;
export type UpdatePropertyInput = z.infer<typeof updatePropertySchema>;
export type ListPropertiesQuery = z.infer<typeof listPropertiesQuerySchema>;
export type CreateUnitInput = z.infer<typeof createUnitSchema>;
export type UpdateUnitInput = z.infer<typeof updateUnitSchema>;
export type ListUnitsQuery = z.infer<typeof listUnitsQuerySchema>;
export type CreatePropertyDocumentInput = z.infer<typeof createPropertyDocumentSchema>;
