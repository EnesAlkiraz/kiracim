import { z } from 'zod';
import { queryFlagSchema } from './query-flag.js';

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

export const createTenantSchema = z
  .object({
    fullName: z.string().trim().min(2).max(140),
    phone: optionalPhoneSchema,
    email: optionalEmailSchema,
    notes: optionalTrimmedText(1000),
  })
  .strict();

export const updateTenantSchema = z
  .object({
    version: z.number().int().min(1),
    fullName: z.string().trim().min(2).max(140).optional(),
    phone: optionalPhoneSchema,
    email: optionalEmailSchema,
    notes: optionalTrimmedText(1000),
  })
  .strict();

export const tenantIdParamsSchema = z
  .object({
    tenantId: z.string().uuid(),
  })
  .strict();

export const listTenantsQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    includeArchived: queryFlagSchema,
    sortBy: z.enum(['createdAt', 'fullName']).optional().default('createdAt'),
    sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
    cursor: z.string().trim().max(512).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  })
  .strict();

export type CreateTenantInput = z.infer<typeof createTenantSchema>;
export type UpdateTenantInput = z.infer<typeof updateTenantSchema>;
export type ListTenantsQuery = z.infer<typeof listTenantsQuerySchema>;
